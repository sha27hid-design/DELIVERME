import prisma from "./db";
import type { AuthUser } from "./auth";

export async function writeAuditLog(params: {
  actor?: AuthUser | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown> | string | null;
  ipAddress?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: params.actor?.id ?? null,
        actorEmail: params.actor?.email ?? "system",
        actorRole: params.actor?.role ?? "SYSTEM",
        action: params.action,
        entity: params.entity,
        entityId: params.entityId ?? null,
        details:
          typeof params.details === "string"
            ? params.details
            : params.details
            ? JSON.stringify(params.details)
            : null,
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("Audit log error:", err);
  }
}

export async function notifyUser(params: {
  userId: string;
  title: string;
  body: string;
  type?: "INFO" | "DELIVERY" | "DISPATCH" | "ALERT" | "BILLING";
  link?: string;
}) {
  try {
    const n = await prisma.notification.create({
      data: {
        userId: params.userId,
        title: params.title,
        body: params.body,
        type: params.type ?? "INFO",
        link: params.link ?? null,
      },
    });
    const io = (globalThis as unknown as { __delivermeIO?: { to: (room: string) => { emit: (ev: string, data: unknown) => void } } }).__delivermeIO;
    if (io) {
      io.to(`user:${params.userId}`).emit("notification:new", n);
    }
    return n;
  } catch (err) {
    console.error("Notification error:", err);
    return null;
  }
}
