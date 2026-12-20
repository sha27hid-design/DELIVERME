import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { attachSessionCookie, createSession, hashPassword, roleHomePath } from "@/lib/auth";
import { registerSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { writeAuditLog } from "@/lib/audit";
import { zodErrorResponse } from "@/lib/http";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`register:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many registration requests." }, { status: 429 });
  }

  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) return zodErrorResponse(parsed.error);

    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const isNeedsApproval = parsed.data.role === "COURIER" || parsed.data.role === "MERCHANT";

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: parsed.data.fullName,
          phone: parsed.data.phone ?? null,
          role: parsed.data.role,
          status: isNeedsApproval ? "PENDING_VERIFICATION" : "ACTIVE",
          isDemo: false,
        },
      });

      if (parsed.data.role === "CUSTOMER") {
        await tx.customerProfile.create({ data: { userId: created.id, walletBalance: 0 } });
      } else if (parsed.data.role === "COURIER") {
        await tx.courierProfile.create({
          data: {
            userId: created.id,
            vehicleType: parsed.data.vehicleType ?? "BIKE",
            vehicleNumber: parsed.data.vehicleNumber || "PENDING",
            licenseNumber: parsed.data.licenseNumber || null,
            verificationStatus: "PENDING",
            isOnline: false,
            availabilityStatus: "OFFLINE",
            isDemo: false,
          },
        });
      } else if (parsed.data.role === "MERCHANT") {
        await tx.merchantProfile.create({
          data: {
            userId: created.id,
            businessName: parsed.data.businessName || parsed.data.fullName,
            businessType: parsed.data.businessType || "E_COMMERCE",
            address: parsed.data.address || "Bengaluru",
            approvalStatus: "PENDING",
            isDemo: false,
          },
        });
      }

      return created;
    });

    const { rawToken, expiresAt } = await createSession(user.id, {
      userAgent: req.headers.get("user-agent"),
      ipAddress: ip,
    });

    await writeAuditLog({
      action: "USER_REGISTERED",
      entity: "User",
      entityId: user.id,
      details: { role: user.role, email: user.email },
      ipAddress: ip,
    });

    const res = NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          status: user.status,
        },
        redirectTo: roleHomePath(user.role as never),
      },
      { status: 201 }
    );
    attachSessionCookie(res, rawToken, expiresAt);
    return res;
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json({ error: "Registration failed" }, { status: 500 });
  }
}
