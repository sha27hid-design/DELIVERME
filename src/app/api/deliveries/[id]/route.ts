import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { hasRole, requireApiRole } from "@/lib/auth";
import { emitSocket } from "@/lib/http";
import { notifyUser, writeAuditLog } from "@/lib/audit";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiRole();
  if (error) return error;

  const { id } = await params;
  const delivery = await prisma.delivery.findUnique({
    where: { id },
    include: {
      courier: { include: { user: { select: { fullName: true, phone: true } } } },
      customer: { include: { user: { select: { fullName: true, phone: true } } } },
      merchant: { select: { businessName: true } },
      events: { orderBy: { createdAt: "asc" } },
      payment: true,
      review: true,
    },
  });

  if (!delivery) return NextResponse.json({ error: "Delivery not found" }, { status: 404 });

  const isOwner =
    delivery.customerId === user.customerProfileId ||
    delivery.merchantId === user.merchantProfileId ||
    delivery.courierId === user.courierProfileId ||
    (user.role === "COURIER" && delivery.status === "PENDING");

  if (!isOwner && !hasRole(user, ["DISPATCHER", "ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ delivery });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiRole();
  if (error) return error;

  const { id } = await params;
  const body = await req.json();
  const { action, courierId, otp, podPhotoUrl, podSignatureName, priority, reason, rating, comment } = body;

  const delivery = await prisma.delivery.findUnique({
    where: { id },
    include: {
      customer: { select: { userId: true } },
      merchant: { select: { userId: true } },
      courier: { select: { userId: true } },
    },
  });
  if (!delivery) return NextResponse.json({ error: "Delivery not found" }, { status: 404 });

  const isOps = hasRole(user, ["DISPATCHER", "ADMIN", "SUPER_ADMIN"]);
  const isAssignedCourier = user.role === "COURIER" && delivery.courierId === user.courierProfileId;

  // 1. Accept job (Courier)
  if (action === "ACCEPT") {
    if (user.role !== "COURIER" || !user.courierProfileId) {
      return NextResponse.json({ error: "Only couriers can accept jobs" }, { status: 403 });
    }
    if (delivery.status !== "PENDING" || delivery.courierId) {
      return NextResponse.json({ error: "This delivery is already assigned" }, { status: 409 });
    }
    const updated = await prisma.$transaction(async (tx) => {
      const d = await tx.delivery.update({
        where: { id },
        data: { courierId: user.courierProfileId, status: "ASSIGNED", assignedAt: new Date() },
      });
      await tx.courierProfile.update({
        where: { id: user.courierProfileId! },
        data: { availabilityStatus: "BUSY" },
      });
      await tx.deliveryEvent.create({
        data: { deliveryId: id, status: "ASSIGNED", title: "Courier accepted job", message: `${user.fullName} is heading to pickup.`, actorId: user.id, actorRole: user.role },
      });
      return d;
    });
    emitSocket("fleet:all", "delivery:updated", updated);
    emitSocket(`track:${delivery.trackingCode}`, "delivery:updated", updated);
    return NextResponse.json({ delivery: updated });
  }

  // 2. Manual assign / reassign (Ops)
  if (action === "ASSIGN" || action === "REASSIGN") {
    if (!isOps) return NextResponse.json({ error: "Dispatcher or Admin permission required" }, { status: 403 });
    if (!courierId) return NextResponse.json({ error: "courierId required" }, { status: 400 });

    const targetCourier = await prisma.courierProfile.findUnique({
      where: { id: courierId },
      include: { user: { select: { id: true, fullName: true } } },
    });
    if (!targetCourier) return NextResponse.json({ error: "Courier not found" }, { status: 404 });

    const updated = await prisma.$transaction(async (tx) => {
      const d = await tx.delivery.update({
        where: { id },
        data: { courierId, status: delivery.status === "PENDING" || delivery.status === "DELAYED" ? "ASSIGNED" : delivery.status, assignedAt: new Date() },
      });
      await tx.courierProfile.update({ where: { id: courierId }, data: { availabilityStatus: "BUSY" } });
      await tx.deliveryEvent.create({
        data: { deliveryId: id, status: "ASSIGNED", title: action === "REASSIGN" ? "Courier reassigned" : "Courier assigned", message: `Assigned to ${targetCourier.user.fullName}.`, actorId: user.id, actorRole: user.role },
      });
      return d;
    });
    await notifyUser({
      userId: targetCourier.user.id,
      title: `New job assigned · ${delivery.trackingCode}`,
      body: `Pickup: ${delivery.pickupAddress}`,
      type: "DISPATCH",
      link: "/courier",
    });
    await writeAuditLog({ actor: user, action: `DELIVERY_${action}`, entity: "Delivery", entityId: id, details: { courierId } });
    emitSocket("fleet:all", "delivery:updated", updated);
    return NextResponse.json({ delivery: updated });
  }

  // 3. Pickup / In Transit
  if (action === "PICKUP") {
    if (!isAssignedCourier && !isOps) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (otp && otp !== delivery.pickupOtp && !isOps) {
      return NextResponse.json({ error: "Invalid pickup OTP" }, { status: 400 });
    }
    const updated = await prisma.delivery.update({
      where: { id },
      data: { status: "IN_TRANSIT", pickupVerifiedAt: new Date(), pickedUpAt: new Date(), routeProgress: Math.max(delivery.routeProgress, 0.08) },
    });
    await prisma.deliveryEvent.create({
      data: { deliveryId: id, status: "IN_TRANSIT", title: "Parcel picked up & in transit", message: `Pickup verified by ${user.fullName}.`, actorId: user.id, actorRole: user.role },
    });
    emitSocket("fleet:all", "delivery:updated", updated);
    emitSocket(`track:${delivery.trackingCode}`, "delivery:updated", updated);
    return NextResponse.json({ delivery: updated });
  }

  // 4. Complete delivery with OTP verification & courier payout credit
  if (action === "COMPLETE") {
    if (!isAssignedCourier && !isOps) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (!isOps && (!otp || otp.trim() !== delivery.deliveryOtp)) {
      return NextResponse.json({ error: "Invalid delivery OTP. Ask recipient for the 4-digit code." }, { status: 400 });
    }
    const updated = await prisma.$transaction(async (tx) => {
      const d = await tx.delivery.update({
        where: { id },
        data: {
          status: "DELIVERED",
          routeProgress: 1,
          deliveredAt: new Date(),
          podPhotoUrl: podPhotoUrl || null,
          podSignatureName: podSignatureName || null,
        },
      });
      if (delivery.courierId && delivery.courier?.userId) {
        const cp = await tx.courierProfile.update({
          where: { id: delivery.courierId },
          data: {
            completedCount: { increment: 1 },
            walletBalance: { increment: delivery.courierPayout },
            availabilityStatus: "AVAILABLE",
          },
        });
        await tx.walletTransaction.create({
          data: {
            userId: delivery.courier.userId,
            type: "PAYOUT",
            amount: delivery.courierPayout,
            balanceAfter: cp.walletBalance,
            description: `Payout for ${delivery.trackingCode}`,
            reference: delivery.trackingCode,
          },
        });
      }
      await tx.deliveryEvent.create({
        data: { deliveryId: id, status: "DELIVERED", title: "Delivered & OTP verified", message: podSignatureName ? `Signed by ${podSignatureName}` : "Recipient OTP matched.", actorId: user.id, actorRole: user.role },
      });
      return d;
    });
    if (delivery.customer?.userId) {
      await notifyUser({
        userId: delivery.customer.userId,
        title: `Delivered · ${delivery.trackingCode}`,
        body: "Your shipment has arrived. Rate your courier experience.",
        type: "DELIVERY",
        link: `/track/${delivery.trackingCode}`,
      });
    }
    emitSocket("fleet:all", "delivery:updated", updated);
    emitSocket(`track:${delivery.trackingCode}`, "delivery:updated", updated);
    return NextResponse.json({ delivery: updated });
  }

  // 5. Cancel delivery
  if (action === "CANCEL") {
    const canCancel =
      isOps ||
      ((delivery.customerId === user.customerProfileId || delivery.merchantId === user.merchantProfileId) &&
        ["PENDING", "ASSIGNED"].includes(delivery.status));
    if (!canCancel) {
      return NextResponse.json({ error: "Cannot cancel after parcel pickup. Contact support." }, { status: 400 });
    }
    const updated = await prisma.delivery.update({
      where: { id },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason || "Cancelled by requester" },
    });
    await prisma.deliveryEvent.create({
      data: { deliveryId: id, status: "CANCELLED", title: "Delivery cancelled", message: reason || "Cancelled", actorId: user.id, actorRole: user.role },
    });
    await writeAuditLog({ actor: user, action: "DELIVERY_CANCELLED", entity: "Delivery", entityId: id, details: { reason } });
    emitSocket("fleet:all", "delivery:updated", updated);
    return NextResponse.json({ delivery: updated });
  }

  // 6. Priority escalation / Mark Failed (Ops)
  if (action === "PRIORITY" && isOps) {
    const updated = await prisma.delivery.update({ where: { id }, data: { priority } });
    await writeAuditLog({ actor: user, action: "PRIORITY_CHANGED", entity: "Delivery", entityId: id, details: { priority } });
    return NextResponse.json({ delivery: updated });
  }

  if (action === "FAIL" && (isOps || isAssignedCourier)) {
    const updated = await prisma.delivery.update({
      where: { id },
      data: { status: "FAILED", failureReason: reason || "Recipient unreachable" },
    });
    await prisma.deliveryEvent.create({
      data: { deliveryId: id, status: "FAILED", title: "Delivery attempt failed", message: reason || "Recipient unreachable", actorId: user.id, actorRole: user.role },
    });
    return NextResponse.json({ delivery: updated });
  }

  // 7. Submit Review (Customer)
  if (action === "REVIEW") {
    if (delivery.customerId !== user.customerProfileId) {
      return NextResponse.json({ error: "Only the booking customer can review" }, { status: 403 });
    }
    const r = Math.min(5, Math.max(1, Number(rating) || 5));
    const review = await prisma.review.upsert({
      where: { deliveryId: id },
      update: { rating: r, comment: comment || null },
      create: { deliveryId: id, authorId: user.id, courierId: delivery.courierId, rating: r, comment: comment || null },
    });
    return NextResponse.json({ review });
  }

  return NextResponse.json({ error: "Unsupported delivery action" }, { status: 400 });
}
