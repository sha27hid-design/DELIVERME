import { NextResponse } from "next/server";
import { BENGALURU_LANDMARKS } from "@/lib/geo";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const cache = new Map<string, { results: unknown[]; ts: number }>();

export async function GET(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`geocode:${ip}`, 40, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();

  if (!q || q.length < 2) {
    return NextResponse.json({
      source: "curated",
      results: BENGALURU_LANDMARKS.slice(0, 8),
    });
  }

  const lower = q.toLowerCase();
  const localMatches = BENGALURU_LANDMARKS.filter(
    (l) =>
      l.name.toLowerCase().includes(lower) ||
      l.address.toLowerCase().includes(lower) ||
      l.area.toLowerCase().includes(lower)
  );

  const cached = cache.get(lower);
  if (cached && Date.now() - cached.ts < 1000 * 60 * 30) {
    return NextResponse.json({ source: "cache", results: cached.results });
  }

  try {
    const base = process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org";
    const url = `${base}/search?format=json&limit=6&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      headers: { "User-Agent": "DELIVERME-Logistics-Platform/1.0 (ops@deliverme.platform)" },
    });
    if (res.ok) {
      const data = await res.json();
      const mapped = data.map((item: { display_name: string; lat: string; lon: string; name?: string }) => ({
        name: item.name || item.display_name.split(",")[0],
        address: item.display_name,
        area: item.display_name.split(",")[1]?.trim() || "",
        city: "",
        lat: Number(item.lat),
        lng: Number(item.lon),
      }));
      const merged = [...localMatches, ...mapped].slice(0, 8);
      cache.set(lower, { results: merged, ts: Date.now() });
      return NextResponse.json({ source: "nominatim", results: merged });
    }
  } catch {
    // Fallback to curated local landmark index
  }

  return NextResponse.json({ source: "curated", results: localMatches });
}
