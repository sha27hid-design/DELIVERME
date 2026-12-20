import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getSessionUser, hasRole } from "@/lib/auth";

export async function GET(req: Request) {
  const user = await getSessionUser();
  const isOps = hasRole(user, ["DISPATCHER", "ADMIN", "SUPER_ADMIN"]);
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("mode"); // "demo" | "live" | "all"

  const deliveryWhere: Record<string, unknown> = {
    status: { in: ["PENDING", "ASSIGNED", "ARRIVED_PICKUP", "PICKED_UP", "IN_TRANSIT", "DELAYED"] },
  };
  const courierWhere: Record<string, unknown> = {
    isOnline: true,
    currentLat: { not: null },
    currentLng: { not: null },
  };

  // Unauthenticated or non-ops callers ONLY see clearly-flagged DEMO showcase telemetry
  if (!isOps || mode === "demo") {
    deliveryWhere.isDemo = true;
    courierWhere.isDemo = true;
  } else if (mode === "live") {
    deliveryWhere.isDemo = false;
    courierWhere.isDemo = false;
  }

  const [couriers, deliveries, zones, branches] = await Promise.all([
    prisma.courierProfile.findMany({
      where: courierWhere,
      include: {
        user: { select: { fullName: true } },
        branch: { select: { code: true, name: true } },
        deliveries: {
          where: { status: { in: ["ASSIGNED", "ARRIVED_PICKUP", "PICKED_UP", "IN_TRANSIT"] } },
          select: { id: true, trackingCode: true, status: true, estimatedMins: true },
        },
      },
    }),
    prisma.delivery.findMany({
      where: deliveryWhere,
      orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
      take: 50,
      include: {
        courier: { include: { user: { select: { fullName: true } } } },
        branch: { select: { code: true, name: true } },
      },
    }),
    prisma.deliveryZone.findMany({ where: { isActive: true } }),
    prisma.branch.findMany({ where: { isActive: true } }),
  ]);

  const now = Date.now();
  const simState = (globalThis as unknown as { __delivermeSimState?: unknown }).__delivermeSimState ?? {
    running: true,
    speedMultiplier: 1,
    tickCount: 0,
  };

  return NextResponse.json({
    scope: isOps && mode !== "demo" ? "OPERATIONAL" : "DEMO_SHOWCASE",
    simState,
    couriers: couriers.map((c) => ({
      id: c.id,
      name: c.user.fullName,
      vehicleType: c.vehicleType,
      vehicleNumber: c.vehicleNumber,
      vehicleModel: c.vehicleModel,
      status: c.availabilityStatus,
      rating: c.rating,
      completedCount: c.completedCount,
      lat: c.currentLat,
      lng: c.currentLng,
      heading: c.currentHeading ?? 0,
      speedKmh: c.currentSpeedKmh ?? 0,
      accuracyM: c.locationAccuracyM,
      lastLocationAt: c.lastLocationAt,
      isStale: c.lastLocationAt ? now - c.lastLocationAt.getTime() > 45_000 : true,
      branch: c.branch,
      activeJobs: c.deliveries,
      isDemo: c.isDemo,
    })),
    deliveries: deliveries.map((d) => {
      let route = null;
      if (d.routeGeoJson) {
        try {
          route = JSON.parse(d.routeGeoJson);
        } catch {
          route = null;
        }
      }
      return {
        id: d.id,
        trackingCode: d.trackingCode,
        status: d.status,
        priority: d.priority,
        serviceType: d.serviceType,
        vehicleRequired: d.vehicleRequired,
        parcelTitle: d.parcelTitle,
        pickupAddress: d.pickupAddress,
        pickupLat: d.pickupLat,
        pickupLng: d.pickupLng,
        dropoffAddress: d.dropoffAddress,
        dropoffLat: d.dropoffLat,
        dropoffLng: d.dropoffLng,
        distanceKm: d.distanceKm,
        estimatedMins: d.estimatedMins,
        routeProgress: d.routeProgress,
        route,
        totalPrice: d.totalPrice,
        slaDueAt: d.slaDueAt,
        isDemo: d.isDemo,
        courierId: d.courierId,
        courierName: d.courier?.user.fullName ?? null,
        branch: d.branch,
      };
    }),
    zones: zones.map((z) => ({
      id: z.id,
      code: z.code,
      name: z.name,
      color: z.color,
      surgeMultiplier: z.surgeMultiplier,
      baseSlaMinutes: z.baseSlaMinutes,
      polygon: (() => {
        try {
          return JSON.parse(z.polygonJson);
        } catch {
          return [];
        }
      })(),
    })),
    branches: branches.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      city: b.city,
      lat: b.lat,
      lng: b.lng,
    })),
  });
}
