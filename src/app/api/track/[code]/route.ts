import { NextResponse } from "next/server";
import prisma from "@/lib/db";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;
  const trackingCode = code.trim().toUpperCase();

  const delivery = await prisma.delivery.findUnique({
    where: { trackingCode },
    include: {
      courier: {
        include: {
          user: { select: { fullName: true } },
        },
      },
      branch: { select: { name: true, city: true, code: true } },
      events: { orderBy: { createdAt: "asc" } },
      review: { select: { rating: true, comment: true } },
    },
  });

  if (!delivery) {
    return NextResponse.json({ error: `No shipment found for code ${trackingCode}` }, { status: 404 });
  }

  let route = null;
  if (delivery.routeGeoJson) {
    try {
      route = JSON.parse(delivery.routeGeoJson);
    } catch {
      route = null;
    }
  }

  const lastLocAt = delivery.courier?.lastLocationAt;
  const isStale = lastLocAt ? Date.now() - lastLocAt.getTime() > 45_000 : true;

  // Publicly sanitized payload — never exposes customer/courier emails or passwords
  return NextResponse.json({
    id: delivery.id,
    trackingCode: delivery.trackingCode,
    status: delivery.status,
    serviceType: delivery.serviceType,
    priority: delivery.priority,
    vehicleRequired: delivery.vehicleRequired,
    parcelTitle: delivery.parcelTitle,
    parcelCategory: delivery.parcelCategory,
    weightKg: delivery.weightKg,
    pickupAddress: delivery.pickupAddress,
    pickupLat: delivery.pickupLat,
    pickupLng: delivery.pickupLng,
    dropoffAddress: delivery.dropoffAddress,
    dropoffLat: delivery.dropoffLat,
    dropoffLng: delivery.dropoffLng,
    distanceKm: delivery.distanceKm,
    estimatedMins: delivery.estimatedMins,
    routeProgress: delivery.routeProgress,
    route,
    totalPrice: delivery.totalPrice,
    currency: delivery.currency,
    slaDueAt: delivery.slaDueAt,
    deliveredAt: delivery.deliveredAt,
    isDemo: delivery.isDemo,
    branch: delivery.branch,
    courier: delivery.courier
      ? {
          id: delivery.courier.id,
          name: delivery.courier.user.fullName,
          vehicleType: delivery.courier.vehicleType,
          vehicleModel: delivery.courier.vehicleModel,
          vehicleNumber: delivery.courier.vehicleNumber,
          rating: delivery.courier.rating,
          lat: delivery.courier.currentLat,
          lng: delivery.courier.currentLng,
          heading: delivery.courier.currentHeading,
          speedKmh: delivery.courier.currentSpeedKmh,
          lastLocationAt: delivery.courier.lastLocationAt,
          isStale,
        }
      : null,
    events: delivery.events.map((e) => ({
      id: e.id,
      status: e.status,
      title: e.title,
      message: e.message,
      createdAt: e.createdAt,
    })),
    review: delivery.review,
  });
}
