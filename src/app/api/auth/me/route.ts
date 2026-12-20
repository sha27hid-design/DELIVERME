import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import prisma from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ user: null }, { status: 200 });

  const [customerProfile, courierProfile, merchantProfile, unreadCount] = await Promise.all([
    user.customerProfileId
      ? prisma.customerProfile.findUnique({ where: { id: user.customerProfileId } })
      : null,
    user.courierProfileId
      ? prisma.courierProfile.findUnique({ where: { id: user.courierProfileId } })
      : null,
    user.merchantProfileId
      ? prisma.merchantProfile.findUnique({ where: { id: user.merchantProfileId } })
      : null,
    prisma.notification.count({ where: { userId: user.id, isRead: false } }),
  ]);

  return NextResponse.json({
    user,
    profiles: { customerProfile, courierProfile, merchantProfile },
    unreadCount,
  });
}
