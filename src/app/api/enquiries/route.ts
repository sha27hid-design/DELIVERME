import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { enquirySchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { zodErrorResponse } from "@/lib/http";
import { requireApiRole } from "@/lib/auth";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`enquiry:${ip}`, 10, 60_000).allowed) {
    return NextResponse.json({ error: "Please wait before submitting another enquiry." }, { status: 429 });
  }
  const body = await req.json();
  const parsed = enquirySchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  const enquiry = await prisma.contactEnquiry.create({ data: parsed.data });
  return NextResponse.json({ ok: true, id: enquiry.id }, { status: 201 });
}

export async function GET() {
  const { error } = await requireApiRole(["ADMIN", "SUPER_ADMIN"]);
  if (error) return error;
  const enquiries = await prisma.contactEnquiry.findMany({ orderBy: { createdAt: "desc" } });
  return NextResponse.json({ enquiries });
}
