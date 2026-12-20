import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { requireApiRole } from "@/lib/auth";
import { rankCouriersForDelivery } from "@/lib/dispatch";
import { emitSocket } from "@/lib/http";
import { notifyUser, writeAuditLog } from "@/lib/audit";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireApiRole(["DISPATCHER", "ADMIN", "SUPER_ADMIN"]);
  if (error) return error;

  const { id } = await params;
  const delivery = await prisma.delivery.findUnique({ where: { id } });
  if (!delivery) return NextResponse.json({ error: "Delivery not found" }, { status: 404 });

  const couriers = await prisma.courierProfile.findMany({
    include: {
      user: { select: { fullName: true } },
      deliveries: {
        where: { status: { in: ["ASSIGNED", "ARRIVED_PICKUP", "PICKED_UP", "IN_TRANSIT"] } },
        select: { id: true },
      },
    },
  });

  const ranked = rankCouriersForDelivery(
    {
      pickupLat: delivery.pickupLat,
      pickupLng: delivery.pickupLng,
      vehicleRequired: delivery.vehicleRequired,
      priority: delivery.priority,
      isDemo: delivery.isDemo,
    },
    couriers.map((c) => ({
      id: c.id,
      fullName: c.user.fullName,
      vehicleType: c.vehicleType,
      isOnline: c.isOnline,
      availabilityStatus: c.availabilityStatus,
      verificationStatus: c.verificationStatus,
      rating: c.rating,
      onTimeRate: c.onTimeRate,
      activeJobCount: c.deliveries.length,
      currentLat: c.currentLat,
      currentLng: c.currentLng,
      lastLocationAt: c.lastLocationAt,
      isDemo: c.isDemo,
    }))
  );

  return NextResponse.json({ ranked });
}

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiRole(["DISPATCHER", "ADMIN", "SUPER_ADMIN"]);
  if (error) return error;

  const { id } = await params;
  const delivery = await prisma.delivery.findUnique({ where: { id } });
  if (!delivery) return NextResponse.json({ error: "Delivery not found" }, { status: 404 });

  const couriers = await prisma.courierProfile.findMany({
    include: {
      user: { select: { id: true, fullName: true } },
      deliveries: {
        where: { status: { in: ["ASSIGNED", "ARRIVED_PICKUP", "PICKED_UP", "IN_TRANSIT"] } },
        select: { id: true },
      },
    },
  });

  const ranked = rankCouriersForDelivery(
    {
      pickupLat: delivery.pickupLat,
      pickupLng: delivery.pickupLng,
      vehicleRequired: delivery.vehicleRequired,
      priority: delivery.priority,
      isDemo: delivery.isDemo,
    },
    couriers.map((c) => ({
      id: c.id,
      fullName: c.user.fullName,
      vehicleType: c.vehicleType,
      isOnline: c.isOnline,
      availabilityStatus: c.availabilityStatus,
      verificationStatus: c.verificationStatus,
      rating: c.rating,
      onTimeRate: c.onTimeRate,
      activeJobCount: c.deliveries.length,
      currentLat: c.currentLat,
      currentLng: c.currentLng,
      lastLocationAt: c.lastLocationAt,
      isDemo: c.isDemo,
    }))
  );

  if (ranked.length === 0) {
    return NextResponse.json({ error: "No eligible online verified couriers available right now." }, { status: 409 });
  }

  const best = ranked[0];
  const targetCourier = couriers.find((c) => c.id === best.courierId)!;

  const updated = await prisma.$transaction(async (tx) => {
    const d = await tx.delivery.update({
      where: { id },
      data: {
        courierId: best.courierId,
        status: delivery.status === "PENDING" || delivery.status === "DELAYED" ? "ASSIGNED" : delivery.status,
        assignedAt: new Date(),
      },
    });
    await tx.courierProfile.update({
      where: { id: best.courierId },
      data: { availabilityStatus: "BUSY" },
    });
    await tx.deliveryEvent.create({
      data: {
        deliveryId: id,
        status: "ASSIGNED",
        title: "Auto-dispatched to best match",
        message: `${best.fullName} selected (score ${best.score}/100, ${best.distanceKm} km away).`,
        actorId: user.id,
        actorRole: user.role,
      },
    });
    return d;
  });

  await notifyUser({
    userId: targetCourier.user.id,
    title: `Auto-dispatch · ${delivery.trackingCode}`,
    body: `${best.distanceKm} km to pickup (${best.etaToPickupMins} min ETA)`,
    type: "DISPATCH",
    link: "/courier",
  });
  await writeAuditLog({
    actor: user,
    action: "AUTO_DISPATCH",
    entity: "Delivery",
    entityId: id,
    details: { courierId: best.courierId, score: best.score, reasons: best.reasons },
  });
  emitSocket("fleet:all", "delivery:updated", updated);

  return NextResponse.json({ delivery: updated, selected: best, alternatives: ranked.slice(1, 5) });
}
