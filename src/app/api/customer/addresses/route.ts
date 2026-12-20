import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { requireApiRole } from "@/lib/auth";
import { addressSchema } from "@/lib/validation";
import { zodErrorResponse } from "@/lib/http";

export async function GET() {
  const { user, error } = await requireApiRole();
  if (error) return error;

  const [addresses, walletTxns, tickets, profile] = await Promise.all([
    prisma.savedAddress.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] }),
    prisma.walletTransaction.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 25 }),
    prisma.supportTicket.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
    user.customerProfileId
      ? prisma.customerProfile.findUnique({ where: { id: user.customerProfileId } })
      : null,
  ]);

  return NextResponse.json({ addresses, walletTxns, tickets, profile });
}

export async function POST(req: Request) {
  const { user, error } = await requireApiRole();
  if (error) return error;

  const body = await req.json();
  if (body.action === "TOPUP" && user.customerProfileId) {
    const amount = Math.min(25000, Math.max(100, Number(body.amount) || 0));
    const cp = await prisma.customerProfile.update({
      where: { id: user.customerProfileId },
      data: { walletBalance: { increment: amount } },
    });
    const txn = await prisma.walletTransaction.create({
      data: {
        userId: user.id,
        type: "TOPUP",
        amount,
        balanceAfter: cp.walletBalance,
        description: "Demo wallet top-up (simulated)",
        reference: `TOPUP-${Date.now()}`,
      },
    });
    return NextResponse.json({ profile: cp, txn }, { status: 201 });
  }

  const parsed = addressSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const addr = await prisma.savedAddress.create({
    data: { ...parsed.data, userId: user.id },
  });
  return NextResponse.json({ address: addr }, { status: 201 });
}

export async function DELETE(req: Request) {
  const { user, error } = await requireApiRole();
  if (error) return error;
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Address id required" }, { status: 400 });

  await prisma.savedAddress.deleteMany({ where: { id, userId: user.id } });
  return NextResponse.json({ ok: true });
}
