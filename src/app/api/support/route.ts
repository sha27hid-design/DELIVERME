import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { requireApiRole } from "@/lib/auth";

export async function POST(req: Request) {
  const { user, error } = await requireApiRole();
  if (error) return error;
  const body = await req.json();
  if (!body.subject || !body.message) {
    return NextResponse.json({ error: "Subject and message are required" }, { status: 400 });
  }
  const ticket = await prisma.supportTicket.create({
    data: {
      ticketNo: `TKT-${crypto.randomInt(1000, 9999)}`,
      userId: user.id,
      deliveryId: body.deliveryId || null,
      subject: String(body.subject).slice(0, 120),
      message: String(body.message).slice(0, 2000),
      priority: body.priority || "NORMAL",
    },
  });
  return NextResponse.json({ ticket }, { status: 201 });
}
