import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { requireApiRole } from "@/lib/auth";
import { locationUpdateSchema } from "@/lib/validation";
import { emitSocket, zodErrorResponse } from "@/lib/http";
import { writeAuditLog } from "@/lib/audit";

export async function GET() {
  const { user, error } = await requireApiRole(["COURIER", "ADMIN", "SUPER_ADMIN"]);
  if (error) return error;

  if (!user.courierProfileId) {
    return NextResponse.json({ error: "No courier profile linked" }, { status: 404 });
  }

  const [profile, walletTxns, documents] = await Promise.all([
    prisma.courierProfile.findUnique({
      where: { id: user.courierProfileId },
      include: { branch: true },
    }),
    prisma.walletTransaction.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.document.findMany({
      where: { courierId: user.courierProfileId },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return NextResponse.json({ profile, walletTxns, documents });
}

export async function PATCH(req: Request) {
  const { user, error } = await requireApiRole(["COURIER"]);
  if (error) return error;
  if (!user.courierProfileId) return NextResponse.json({ error: "Courier profile missing" }, { status: 404 });

  const body = await req.json();

  if (body.action === "TOGGLE_ONLINE") {
    const isOnline = Boolean(body.isOnline);
    const updated = await prisma.courierProfile.update({
      where: { id: user.courierProfileId },
      data: {
        isOnline,
        availabilityStatus: isOnline ? "AVAILABLE" : "OFFLINE",
      },
    });
    emitSocket("fleet:all", "courier:status", {
      courierId: updated.id,
      isOnline: updated.isOnline,
      status: updated.availabilityStatus,
    });
    return NextResponse.json({ profile: updated });
  }

  if (body.action === "LOCATION") {
    const parsed = locationUpdateSchema.safeParse(body);
    if (!parsed.success) return zodErrorResponse(parsed.error);
    const { lat, lng, heading = 0, speedKmh = 0, accuracyM, deliveryId } = parsed.data;

    const updated = await prisma.courierProfile.update({
      where: { id: user.courierProfileId },
      data: {
        currentLat: lat,
        currentLng: lng,
        currentHeading: heading,
        currentSpeedKmh: speedKmh,
        locationAccuracyM: accuracyM ?? null,
        lastLocationAt: new Date(),
      },
    });
    await prisma.courierLocation.create({
      data: {
        courierId: user.courierProfileId,
        deliveryId: deliveryId ?? null,
        lat,
        lng,
        heading,
        speedKmh,
        accuracyM: accuracyM ?? null,
        isDemo: user.isDemo,
      },
    });
    emitSocket("fleet:all", "courier:position", {
      courierId: updated.id,
      deliveryId: deliveryId ?? null,
      lat,
      lng,
      heading,
      speedKmh,
      accuracyM,
      isDemo: user.isDemo,
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true, updatedAt: updated.lastLocationAt });
  }

  if (body.action === "SOS") {
    const incident = await prisma.incident.create({
      data: {
        courierId: user.courierProfileId,
        deliveryId: body.deliveryId || null,
        type: "SOS",
        severity: "CRITICAL",
        title: `Emergency SOS — ${user.fullName}`,
        description: body.message || "Courier triggered emergency assistance from partner portal.",
        status: "OPEN",
      },
    });
    await writeAuditLog({ actor: user, action: "COURIER_SOS", entity: "Incident", entityId: incident.id });
    emitSocket("fleet:all", "incident:alert", incident);
    return NextResponse.json({ incident }, { status: 201 });
  }

  if (body.action === "ADD_DOCUMENT") {
    const doc = await prisma.document.create({
      data: {
        courierId: user.courierProfileId,
        docType: body.docType || "ID_PROOF",
        fileName: String(body.fileName || "document.pdf").slice(0, 120),
        fileUrl: String(body.fileUrl || "/uploads/pending").slice(0, 240),
        status: "PENDING",
      },
    });
    return NextResponse.json({ document: doc }, { status: 201 });
  }

  return NextResponse.json({ error: "Unsupported courier action" }, { status: 400 });
}
