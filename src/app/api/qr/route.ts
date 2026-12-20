import { NextResponse } from "next/server";
import QRCode from "qrcode";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const value = searchParams.get("value") || "DLM-1001";
  const dataUrl = await QRCode.toDataURL(value.slice(0, 120), {
    margin: 1,
    width: 180,
    color: { dark: "#06B6D4", light: "#080D18" },
  });
  return NextResponse.json({ dataUrl, value });
}
