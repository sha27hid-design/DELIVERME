import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { requireApiRole } from "@/lib/auth";
import { notifyUser, writeAuditLog } from "@/lib/audit";

export async function GET() {
  const { user, error } = await requireApiRole(["ADMIN", "DISPATCHER", "SUPER_ADMIN"]);
  if (error) return error;

  const isSuper = user.role === "SUPER_ADMIN";
  const [
    totalUsers,
    deliveries,
    couriers,
    merchants,
    branches,
    zones,
    pricingRules,
    refunds,
    incidents,
    tickets,
    enquiries,
    auditLogs,
    configs,
    users,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.delivery.findMany({
      orderBy: { createdAt: "desc" },
      take: 80,
      include: {
        courier: { include: { user: { select: { fullName: true } } } },
        branch: { select: { code: true, name: true } },
      },
    }),
    prisma.courierProfile.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, status: true } },
        documents: true,
        branch: { select: { code: true, name: true } },
      },
    }),
    prisma.merchantProfile.findMany({
      orderBy: { createdAt: "desc" },
      include: { user: { select: { id: true, fullName: true, email: true, status: true } } },
    }),
    prisma.branch.findMany({ orderBy: { code: "asc" } }),
    prisma.deliveryZone.findMany({ orderBy: { code: "asc" } }),
    prisma.pricingRule.findMany({ orderBy: { code: "asc" } }),
    prisma.refund.findMany({
      orderBy: { createdAt: "desc" },
      include: { delivery: { select: { trackingCode: true, totalPrice: true } } },
    }),
    prisma.incident.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        delivery: { select: { trackingCode: true } },
        courier: { include: { user: { select: { fullName: true } } } },
      },
    }),
    prisma.supportTicket.findMany({
      orderBy: { createdAt: "desc" },
      include: { user: { select: { fullName: true, email: true, role: true } } },
    }),
    prisma.contactEnquiry.findMany({ orderBy: { createdAt: "desc" } }),
    isSuper ? prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 80 }) : Promise.resolve([]),
    isSuper ? prisma.platformConfig.findMany({ orderBy: { key: "asc" } }) : Promise.resolve([]),
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, email: true, fullName: true, role: true, status: true, isDemo: true, createdAt: true, lastLoginAt: true },
    }),
  ]);

  const grossRevenue = deliveries.reduce((s, d) => s + (d.status !== "CANCELLED" ? d.totalPrice : 0), 0);
  const courierPayouts = deliveries.reduce((s, d) => s + (d.status === "DELIVERED" ? d.courierPayout : 0), 0);
  const deliveredCount = deliveries.filter((d) => d.status === "DELIVERED").length;
  const activeCount = deliveries.filter((d) => ["PENDING", "ASSIGNED", "PICKED_UP", "IN_TRANSIT", "DELAYED"].includes(d.status)).length;
  const delayedCount = deliveries.filter((d) => d.status === "DELAYED").length;

  return NextResponse.json({
    kpis: {
      totalUsers,
      totalDeliveries: deliveries.length,
      activeCount,
      deliveredCount,
      delayedCount,
      grossRevenue: Math.round(grossRevenue),
      courierPayouts: Math.round(courierPayouts),
      netMargin: Math.round(grossRevenue - courierPayouts),
      onlineCouriers: couriers.filter((c) => c.isOnline).length,
      pendingVerifications:
        couriers.filter((c) => c.verificationStatus === "PENDING").length +
        merchants.filter((m) => m.approvalStatus === "PENDING").length,
      openIncidents: incidents.filter((i) => i.status !== "RESOLVED").length,
    },
    deliveries,
    couriers,
    merchants,
    branches,
    zones,
    pricingRules,
    refunds,
    incidents,
    tickets,
    enquiries,
    auditLogs,
    configs,
    users,
  });
}

export async function PATCH(req: Request) {
  const { user, error } = await requireApiRole(["ADMIN", "DISPATCHER", "SUPER_ADMIN"]);
  if (error) return error;

  const body = await req.json();
  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  const isSuper = user.role === "SUPER_ADMIN";

  if (body.action === "VERIFY_COURIER" && isAdmin) {
    const status = body.status === "VERIFIED" ? "VERIFIED" : "REJECTED";
    const cp = await prisma.courierProfile.update({
      where: { id: body.courierId },
      data: { verificationStatus: status },
      include: { user: true },
    });
    await prisma.user.update({
      where: { id: cp.userId },
      data: { status: status === "VERIFIED" ? "ACTIVE" : "SUSPENDED" },
    });
    await prisma.document.updateMany({
      where: { courierId: cp.id },
      data: { status: status === "VERIFIED" ? "APPROVED" : "REJECTED", reviewedBy: user.email },
    });
    await notifyUser({
      userId: cp.userId,
      title: status === "VERIFIED" ? "Partner account verified!" : "Verification update",
      body: status === "VERIFIED" ? "You can now go online and accept deliveries." : "Please re-submit your documents.",
      type: "INFO",
      link: "/courier",
    });
    await writeAuditLog({ actor: user, action: `COURIER_${status}`, entity: "CourierProfile", entityId: cp.id });
    return NextResponse.json({ ok: true, courier: cp });
  }

  if (body.action === "APPROVE_MERCHANT" && isAdmin) {
    const status = body.status === "APPROVED" ? "APPROVED" : "REJECTED";
    const mp = await prisma.merchantProfile.update({
      where: { id: body.merchantId },
      data: { approvalStatus: status },
    });
    await prisma.user.update({
      where: { id: mp.userId },
      data: { status: status === "APPROVED" ? "ACTIVE" : "SUSPENDED" },
    });
    await writeAuditLog({ actor: user, action: `MERCHANT_${status}`, entity: "MerchantProfile", entityId: mp.id });
    return NextResponse.json({ ok: true, merchant: mp });
  }

  if (body.action === "UPDATE_PRICING" && isAdmin) {
    const rule = await prisma.pricingRule.update({
      where: { id: body.id },
      data: {
        baseFare: Number(body.baseFare),
        perKmRate: Number(body.perKmRate),
        surgeMultiplier: Number(body.surgeMultiplier),
        commissionPct: Number(body.commissionPct),
      },
    });
    await writeAuditLog({ actor: user, action: "PRICING_UPDATED", entity: "PricingRule", entityId: rule.id, details: body });
    return NextResponse.json({ rule });
  }

  if (body.action === "UPDATE_ZONE" && isAdmin) {
    const zone = await prisma.deliveryZone.update({
      where: { id: body.id },
      data: { surgeMultiplier: Number(body.surgeMultiplier), baseSlaMinutes: Number(body.baseSlaMinutes) },
    });
    await writeAuditLog({ actor: user, action: "ZONE_UPDATED", entity: "DeliveryZone", entityId: zone.id, details: body });
    return NextResponse.json({ zone });
  }

  if (body.action === "RESOLVE_INCIDENT") {
    const inc = await prisma.incident.update({
      where: { id: body.id },
      data: { status: "RESOLVED", resolution: body.resolution || "Handled by operations.", resolvedAt: new Date() },
    });
    await writeAuditLog({ actor: user, action: "INCIDENT_RESOLVED", entity: "Incident", entityId: inc.id });
    return NextResponse.json({ incident: inc });
  }

  if (body.action === "UPDATE_CONFIG" && isSuper) {
    const cfg = await prisma.platformConfig.upsert({
      where: { key: body.key },
      update: { value: String(body.value), updatedBy: user.email },
      create: { key: body.key, value: String(body.value), category: body.category || "SYSTEM", updatedBy: user.email },
    });
    await writeAuditLog({ actor: user, action: "CONFIG_UPDATED", entity: "PlatformConfig", entityId: cfg.key, details: { value: cfg.value } });
    return NextResponse.json({ config: cfg });
  }

  if (body.action === "UPDATE_USER_ROLE" && isSuper) {
    const updated = await prisma.user.update({
      where: { id: body.userId },
      data: { role: body.role, status: body.status },
      select: { id: true, email: true, role: true, status: true },
    });
    await writeAuditLog({ actor: user, action: "USER_ROLE_UPDATED", entity: "User", entityId: updated.id, details: updated });
    return NextResponse.json({ user: updated });
  }

  if (body.action === "REPLY_TICKET" && isAdmin) {
    const ticket = await prisma.supportTicket.update({
      where: { id: body.id },
      data: { reply: body.reply, status: body.status || "RESOLVED" },
    });
    return NextResponse.json({ ticket });
  }

  if (body.action === "UPDATE_ENQUIRY" && isAdmin) {
    const enq = await prisma.contactEnquiry.update({
      where: { id: body.id },
      data: { status: body.status },
    });
    return NextResponse.json({ enquiry: enq });
  }

  return NextResponse.json({ error: "Action not allowed for your role" }, { status: 403 });
}
