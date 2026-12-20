import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { fetchRoute } from "@/lib/routing";
import { calculatePricing } from "@/lib/pricing";
import { pointInPolygon } from "@/lib/geo";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { pickupLat, pickupLng, dropoffLat, dropoffLng, weightKg = 1, serviceType = "EXPRESS", vehicleType = "BIKE" } = body;

    if (
      !Number.isFinite(Number(pickupLat)) ||
      !Number.isFinite(Number(pickupLng)) ||
      !Number.isFinite(Number(dropoffLat)) ||
      !Number.isFinite(Number(dropoffLng))
    ) {
      return NextResponse.json({ error: "Valid pickup and dropoff coordinates required" }, { status: 400 });
    }

    const route = await fetchRoute(
      { lat: Number(pickupLat), lng: Number(pickupLng) },
      { lat: Number(dropoffLat), lng: Number(dropoffLng) }
    );

    const rule = await prisma.pricingRule.findFirst({
      where: { serviceType, isActive: true },
    });

    const zones = await prisma.deliveryZone.findMany({ where: { isActive: true } });
    let zoneSurge = 1.0;
    let matchedZoneName: string | null = null;
    for (const z of zones) {
      try {
        const parsed = JSON.parse(z.polygonJson);
        const ring = parsed[0] as [number, number][];
        if (ring && pointInPolygon({ lat: Number(pickupLat), lng: Number(pickupLng) }, ring)) {
          zoneSurge = Math.max(zoneSurge, z.surgeMultiplier);
          matchedZoneName = z.name;
        }
      } catch {
        // skip malformed polygon
      }
    }

    const pricing = calculatePricing({
      distanceKm: route.distanceKm,
      weightKg: Number(weightKg) || 1,
      serviceType,
      vehicleType,
      zoneSurgeMultiplier: zoneSurge,
      rule,
    });

    return NextResponse.json({
      route,
      pricing,
      zone: matchedZoneName ? { name: matchedZoneName, surgeMultiplier: zoneSurge } : null,
    });
  } catch (err) {
    console.error("Estimate error:", err);
    return NextResponse.json({ error: "Unable to calculate estimate" }, { status: 500 });
  }
}
