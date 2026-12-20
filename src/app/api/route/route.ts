import { NextResponse } from "next/server";
import { fetchRoute } from "@/lib/routing";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const startLat = Number(searchParams.get("startLat"));
  const startLng = Number(searchParams.get("startLng"));
  const endLat = Number(searchParams.get("endLat"));
  const endLng = Number(searchParams.get("endLng"));

  if (
    !Number.isFinite(startLat) ||
    !Number.isFinite(startLng) ||
    !Number.isFinite(endLat) ||
    !Number.isFinite(endLng)
  ) {
    return NextResponse.json({ error: "Valid startLat, startLng, endLat, endLng are required" }, { status: 400 });
  }

  const route = await fetchRoute({ lat: startLat, lng: startLng }, { lat: endLat, lng: endLng });
  return NextResponse.json(route);
}
