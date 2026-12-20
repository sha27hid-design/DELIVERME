import crypto from "crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import prisma from "./db";

export const SESSION_COOKIE_NAME = "deliverme_session";
const SESSION_TTL_HOURS = 24 * 7; // 7 days

export type UserRole =
  | "CUSTOMER"
  | "COURIER"
  | "MERCHANT"
  | "DISPATCHER"
  | "ADMIN"
  | "SUPER_ADMIN";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  status: string;
  isDemo: boolean;
  customerProfileId: string | null;
  courierProfileId: string | null;
  merchantProfileId: string | null;
}

export function hashToken(rawToken: string): string {
  const secret = process.env.SESSION_SECRET || "dev-only-deliverme-secret-change-in-production";
  return crypto.createHmac("sha256", secret).update(rawToken).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSession(
  userId: string,
  meta?: { userAgent?: string | null; ipAddress?: string | null }
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: meta?.userAgent?.slice(0, 255) ?? null,
      ipAddress: meta?.ipAddress?.slice(0, 64) ?? null,
    },
  });

  await prisma.user.update({
    where: { id: userId },
    data: { lastLoginAt: new Date() },
  });

  return { rawToken, expiresAt };
}

export function attachSessionCookie(res: NextResponse, rawToken: string, expiresAt: Date): void {
  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://"),
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getUserFromToken(rawToken: string | undefined | null): Promise<AuthUser | null> {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          customerProfile: { select: { id: true } },
          courierProfile: { select: { id: true } },
          merchantProfile: { select: { id: true } },
        },
      },
    },
  });

  if (!session || session.expiresAt < new Date()) {
    return null;
  }

  const u = session.user;
  if (u.status === "SUSPENDED") return null;

  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    role: u.role as UserRole,
    status: u.status,
    isDemo: u.isDemo,
    customerProfileId: u.customerProfile?.id ?? null,
    courierProfileId: u.courierProfile?.id ?? null,
    merchantProfileId: u.merchantProfile?.id ?? null,
  };
}

export async function getSessionUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getUserFromToken(token);
}

export async function destroyCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return;
  const tokenHash = hashToken(token);
  await prisma.session.deleteMany({ where: { tokenHash } });
}

export function hasRole(user: AuthUser | null, allowed: UserRole[]): boolean {
  if (!user) return false;
  if (user.role === "SUPER_ADMIN") return true;
  return allowed.includes(user.role);
}

export function roleHomePath(role: UserRole): string {
  switch (role) {
    case "CUSTOMER":
      return "/customer";
    case "COURIER":
      return "/courier";
    case "MERCHANT":
      return "/merchant";
    case "DISPATCHER":
      return "/dispatch";
    case "ADMIN":
      return "/admin";
    case "SUPER_ADMIN":
      return "/super-admin";
    default:
      return "/";
  }
}

export async function requireApiRole(allowed?: UserRole[]): Promise<
  { user: AuthUser; error: null } | { user: null; error: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }
  if (allowed && !hasRole(user, allowed)) {
    return {
      user: null,
      error: NextResponse.json({ error: "Insufficient permissions for this action" }, { status: 403 }),
    };
  }
  return { user, error: null };
}

export function generateOtp(): string {
  return String(crypto.randomInt(1000, 9999));
}

export function generateTrackingCode(): string {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return `DLM-${code}`;
}
