import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { generateOtp, generateTrackingCode, hasRole, requireApiRole } from "@/lib/auth";
import { createDeliverySchema } from "@/lib/validation";
import { fetchRoute } from "@/lib/routing";
import { calculatePricing } from "@/lib/pricing";
import { emitSocket, zodErrorResponse } from "@/lib/http";
import { notifyUser, writeAuditLog } from "@/lib/audit";

export async function GET(req: Request) {
  const { user, error } = await requireApiRole();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get("status");
  const where: Record<string, unknown> = {};

  if (user.role === "CUSTOMER") {
    where.customerId = user.customerProfileId ?? "__none__";
  } else if (user.role === "MERCHANT") {
    where.merchantId = user.merchantProfileId ?? "__none__";
  } else if (user.role === "COURIER") {
    where.OR = [
      { courierId: user.courierProfileId ?? "__none__" },
      { status: "PENDING", courierId: null, isDemo: user.isDemo },
    ];
  }

  if (statusFilter && statusFilter !== "ALL") {
    where.status = statusFilter;
  }

  const deliveries = await prisma.delivery.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      courier: { include: { user: { select: { fullName: true, phone: true } } } },
      customer: { include: { user: { select: { fullName: true, phone: true } } } },
      merchant: { select: { businessName: true } },
      branch: { select: { name: true, code: true } },
      review: true,
      payment: true,
    },
  });

  return NextResponse.json({
    deliveries: deliveries.map((d) => ({
      ...d,
      pickupOtp:
        user.role === "CUSTOMER" || user.role === "MERCHANT" || hasRole(user, ["DISPATCHER", "ADMIN", "SUPER_ADMIN"])
          ? d.pickupOtp
          : undefined,
      deliveryOtp:
        user.role === "CUSTOMER" || user.role === "MERCHANT" || hasRole(user, ["DISPATCHER", "ADMIN", "SUPER_ADMIN"])
          ? d.deliveryOtp
          : undefined,
    })),
  });
}

export async function POST(req: Request) {
  const { user, error } = await requireApiRole(["CUSTOMER", "MERCHANT", "DISPATCHER", "ADMIN", "SUPER_ADMIN"]);
  if (error) return error;

  try {
    const body = await req.json();
    const parsed = createDeliverySchema.safeParse(body);
    if (!parsed.success) return zodErrorResponse(parsed.error);
    const data = parsed.data;

    const route = await fetchRoute(
      { lat: data.pickupLat, lng: data.pickupLng },
      { lat: data.dropoffLat, lng: data.dropoffLng }
    );

    const rule = await prisma.pricingRule.findFirst({
      where: { serviceType: data.serviceType, isActive: true },
    });
    const pricing = calculatePricing({
      distanceKm: route.distanceKm,
      weightKg: data.weightKg,
      serviceType: data.serviceType,
      vehicleType: data.vehicleRequired,
      rule,
    });

    const firstBranch = await prisma.branch.findFirst({ where: { isActive: true } });
    const trackingCode = generateTrackingCode();
    const pickupOtp = generateOtp();
    const deliveryOtp = generateOtp();
    const isDemo = Boolean(data.isDemo ?? user.isDemo);

    const delivery = await prisma.$transaction(async (tx) => {
      if (data.paymentMethod === "WALLET" && user.customerProfileId) {
        const cp = await tx.customerProfile.findUnique({ where: { id: user.customerProfileId } });
        if (!cp || cp.walletBalance < pricing.totalPrice) {
          throw new Error("INSUFFICIENT_WALLET");
        }
        const newBal = Number((cp.walletBalance - pricing.totalPrice).toFixed(2));
        await tx.customerProfile.update({
          where: { id: cp.id },
          data: { walletBalance: newBal, loyaltyPoints: { increment: 15 } },
        });
        await tx.walletTransaction.create({
          data: {
            userId: user.id,
            type: "DEBIT",
            amount: -pricing.totalPrice,
            balanceAfter: newBal,
            description: `Delivery booking ${trackingCode}`,
            reference: trackingCode,
          },
        });
      }

      const created = await tx.delivery.create({
        data: {
          trackingCode,
          customerId: user.role === "CUSTOMER" ? user.customerProfileId : null,
          merchantId: user.role === "MERCHANT" ? user.merchantProfileId : null,
          branchId: firstBranch?.id ?? null,
          status: "PENDING",
          serviceType: data.serviceType,
          priority: data.priority,
          vehicleRequired: data.vehicleRequired,
          pickupAddress: data.pickupAddress,
          pickupContactName: data.pickupContactName,
          pickupPhone: data.pickupPhone,
          pickupLat: data.pickupLat,
          pickupLng: data.pickupLng,
          dropoffAddress: data.dropoffAddress,
          dropoffContactName: data.dropoffContactName,
          dropoffPhone: data.dropoffPhone,
          dropoffLat: data.dropoffLat,
          dropoffLng: data.dropoffLng,
          parcelTitle: data.parcelTitle,
          parcelCategory: data.parcelCategory,
          weightKg: data.weightKg,
          dimensionsCm: data.dimensionsCm ?? null,
          declaredValue: data.declaredValue,
          instructions: data.instructions ?? null,
          distanceKm: route.distanceKm,
          estimatedMins: pricing.estimatedMins,
          routeGeoJson: JSON.stringify({ type: "LineString", coordinates: route.coordinates }),
          basePrice: pricing.basePrice,
          distanceCharge: pricing.distanceCharge,
          surgeCharge: pricing.surgeCharge,
          platformFee: pricing.platformFee,
          totalPrice: pricing.totalPrice,
          courierPayout: pricing.courierPayout,
          pickupOtp,
          deliveryOtp,
          scheduledFor: data.scheduledFor ? new Date(data.scheduledFor) : null,
          slaDueAt: new Date(Date.now() + pricing.estimatedMins * 60_000),
          isDemo,
        },
      });

      await tx.deliveryEvent.create({
        data: {
          deliveryId: created.id,
          status: "PENDING",
          title: "Delivery booked",
          message: `${data.parcelTitle} (${route.distanceKm} km, ${route.source.toUpperCase()} route)`,
          actorId: user.id,
          actorRole: user.role,
          lat: data.pickupLat,
          lng: data.pickupLng,
        },
      });

      await tx.payment.create({
        data: {
          deliveryId: created.id,
          userId: user.id,
          amount: pricing.totalPrice,
          method: data.paymentMethod,
          status: data.paymentMethod === "COD" ? "PENDING" : "PAID",
          reference: `PAY-${trackingCode}-${crypto.randomInt(1000, 9999)}`,
        },
      });

      return created;
    });

    await notifyUser({
      userId: user.id,
      title: `Booking confirmed · ${delivery.trackingCode}`,
      body: `Delivery OTP: ${delivery.deliveryOtp}. Share only upon handoff.`,
      type: "DELIVERY",
      link: `/track/${delivery.trackingCode}`,
    });

    await writeAuditLog({
      actor: user,
      action: "DELIVERY_CREATED",
      entity: "Delivery",
      entityId: delivery.id,
      details: { trackingCode: delivery.trackingCode, totalPrice: delivery.totalPrice, isDemo },
    });

    emitSocket("fleet:all", "delivery:created", {
      id: delivery.id,
      trackingCode: delivery.trackingCode,
      status: delivery.status,
      priority: delivery.priority,
      pickupLat: delivery.pickupLat,
      pickupLng: delivery.pickupLng,
      dropoffLat: delivery.dropoffLat,
      dropoffLng: delivery.dropoffLng,
      isDemo,
    });

    return NextResponse.json({ delivery, pricing, routeSource: route.source }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "INSUFFICIENT_WALLET") {
      return NextResponse.json({ error: "Insufficient wallet balance. Choose UPI/Card or top up wallet." }, { status: 400 });
    }
    console.error("Create delivery error:", err);
    return NextResponse.json({ error: "Failed to create delivery" }, { status: 500 });
  }
}
