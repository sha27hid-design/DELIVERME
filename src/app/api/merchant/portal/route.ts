import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { generateOtp, generateTrackingCode, requireApiRole } from "@/lib/auth";
import { BENGALURU_LANDMARKS } from "@/lib/geo";
import { fetchRoute } from "@/lib/routing";
import { calculatePricing } from "@/lib/pricing";
import { writeAuditLog } from "@/lib/audit";

export async function GET() {
  const { user, error } = await requireApiRole(["MERCHANT", "ADMIN", "SUPER_ADMIN"]);
  if (error) return error;

  const merchantId = user.merchantProfileId;
  if (!merchantId && user.role === "MERCHANT") {
    return NextResponse.json({ error: "Merchant profile not found" }, { status: 404 });
  }

  const profile = merchantId
    ? await prisma.merchantProfile.findUnique({
        where: { id: merchantId },
        include: {
          invoices: { orderBy: { issuedAt: "desc" } },
          team: { orderBy: { createdAt: "desc" } },
          apiKeys: { select: { id: true, name: true, keyPrefix: true, scopes: true, isActive: true, lastUsedAt: true, createdAt: true } },
          webhooks: { select: { id: true, url: true, events: true, isActive: true, createdAt: true } },
        },
      })
    : null;

  const deliveries = await prisma.delivery.findMany({
    where: merchantId ? { merchantId } : {},
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { courier: { include: { user: { select: { fullName: true } } } } },
  });

  return NextResponse.json({ profile, deliveries });
}

export async function POST(req: Request) {
  const { user, error } = await requireApiRole(["MERCHANT", "ADMIN", "SUPER_ADMIN"]);
  if (error) return error;
  if (!user.merchantProfileId) {
    return NextResponse.json({ error: "Merchant profile required" }, { status: 403 });
  }

  const body = await req.json();

  if (body.action === "CREATE_API_KEY") {
    const rawKey = `dlm_live_${crypto.randomBytes(18).toString("hex")}`;
    const apiKey = await prisma.apiKey.create({
      data: {
        merchantId: user.merchantProfileId,
        name: String(body.name || "Integration Key").slice(0, 60),
        keyPrefix: rawKey.slice(0, 14),
        keyHash: crypto.createHash("sha256").update(rawKey).digest("hex"),
        scopes: body.scopes || "deliveries:read,deliveries:write",
      },
    });
    await writeAuditLog({ actor: user, action: "API_KEY_CREATED", entity: "ApiKey", entityId: apiKey.id });
    // Secret key shown once upon creation only
    return NextResponse.json({ apiKey: { ...apiKey, keyHash: undefined }, secretOnce: rawKey }, { status: 201 });
  }

  if (body.action === "CREATE_WEBHOOK") {
    const url = String(body.url || "");
    if (!url.startsWith("https://") && !url.startsWith("http://localhost")) {
      return NextResponse.json({ error: "Webhook URL must use https://" }, { status: 400 });
    }
    const secret = crypto.randomBytes(16).toString("hex");
    const wh = await prisma.webhookEndpoint.create({
      data: {
        merchantId: user.merchantProfileId,
        url,
        events: body.events || "delivery.created,delivery.in_transit,delivery.delivered",
        secretHash: crypto.createHash("sha256").update(secret).digest("hex"),
      },
    });
    return NextResponse.json({ webhook: { ...wh, secretHash: undefined }, signingSecretOnce: secret }, { status: 201 });
  }

  if (body.action === "ADD_TEAM_MEMBER") {
    const member = await prisma.merchantTeamMember.create({
      data: {
        merchantId: user.merchantProfileId,
        fullName: String(body.fullName || "").slice(0, 80),
        email: String(body.email || "").toLowerCase(),
        role: body.role || "OPS_MANAGER",
      },
    });
    return NextResponse.json({ member }, { status: 201 });
  }

  // Bulk shipment creation from parsed CSV rows
  if (body.action === "BULK_CREATE" && Array.isArray(body.rows)) {
    const rows = body.rows.slice(0, 25);
    const branch = await prisma.branch.findFirst({ where: { isActive: true } });
    const created = [];

    for (const row of rows) {
      const from = BENGALURU_LANDMARKS.find((l) => l.name.toLowerCase().includes(String(row.pickup || "").toLowerCase())) ?? BENGALURU_LANDMARKS[0];
      const to = BENGALURU_LANDMARKS.find((l) => l.name.toLowerCase().includes(String(row.dropoff || "").toLowerCase())) ?? BENGALURU_LANDMARKS[1];
      const route = await fetchRoute({ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng });
      const pricing = calculatePricing({
        distanceKm: route.distanceKm,
        weightKg: Number(row.weightKg) || 1.5,
        serviceType: row.serviceType || "EXPRESS",
        vehicleType: row.vehicleType || "BIKE",
      });
      const d = await prisma.delivery.create({
        data: {
          trackingCode: generateTrackingCode(),
          merchantId: user.merchantProfileId,
          branchId: branch?.id ?? null,
          status: "PENDING",
          serviceType: row.serviceType || "EXPRESS",
          priority: row.priority || "NORMAL",
          vehicleRequired: row.vehicleType || "BIKE",
          pickupAddress: row.pickup || from.address,
          pickupContactName: row.pickupContact || "Merchant Warehouse",
          pickupPhone: row.pickupPhone || "+91 80 4120 1001",
          pickupLat: Number(row.pickupLat) || from.lat,
          pickupLng: Number(row.pickupLng) || from.lng,
          dropoffAddress: row.dropoff || to.address,
          dropoffContactName: row.dropoffContact || "Customer",
          dropoffPhone: row.dropoffPhone || "+91 98450 11111",
          dropoffLat: Number(row.dropoffLat) || to.lat,
          dropoffLng: Number(row.dropoffLng) || to.lng,
          parcelTitle: String(row.title || "Bulk Parcel").slice(0, 100),
          weightKg: Number(row.weightKg) || 1.5,
          distanceKm: route.distanceKm,
          estimatedMins: pricing.estimatedMins,
          routeGeoJson: JSON.stringify({ type: "LineString", coordinates: route.coordinates }),
          basePrice: pricing.basePrice,
          distanceCharge: pricing.distanceCharge,
          surgeCharge: pricing.surgeCharge,
          platformFee: pricing.platformFee,
          totalPrice: pricing.totalPrice,
          courierPayout: pricing.courierPayout,
          pickupOtp: generateOtp(),
          deliveryOtp: generateOtp(),
          slaDueAt: new Date(Date.now() + pricing.estimatedMins * 60_000),
          isDemo: user.isDemo,
        },
      });
      created.push(d);
    }

    await writeAuditLog({ actor: user, action: "BULK_SHIPMENTS_CREATED", entity: "Delivery", details: { count: created.length } });
    return NextResponse.json({ createdCount: created.length, deliveries: created }, { status: 201 });
  }

  return NextResponse.json({ error: "Unsupported merchant action" }, { status: 400 });
}
