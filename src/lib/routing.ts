import { buildFallbackRouteCoords, haversineKm, totalRouteDistanceKm, type LatLng } from "./geo";

export interface RouteResult {
  coordinates: [number, number][]; // [lng, lat]
  distanceKm: number;
  durationMins: number;
  source: "osrm" | "mapbox" | "fallback";
  alternatives?: { coordinates: [number, number][]; distanceKm: number; durationMins: number }[];
}

const routeCache = new Map<string, { result: RouteResult; ts: number }>();
const CACHE_TTL_MS = 1000 * 60 * 15; // 15 min

function cacheKey(a: LatLng, b: LatLng): string {
  return `${a.lat.toFixed(4)},${a.lng.toFixed(4)}->${b.lat.toFixed(4)},${b.lng.toFixed(4)}`;
}

/**
 * Fetches real road-snapped route via Mapbox Directions (if token configured)
 * or public OSRM API, with clean fallback geometry if offline/rate-limited.
 */
export async function fetchRoute(start: LatLng, end: LatLng): Promise<RouteResult> {
  const key = cacheKey(start, end);
  const cached = routeCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.result;
  }

  // 1. Optional Mapbox Directions API
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (mapboxToken && mapboxToken.length > 10) {
    try {
      const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${start.lng},${start.lat};${end.lng},${end.lat}?geometries=geojson&alternatives=true&overview=full&access_token=${encodeURIComponent(mapboxToken)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const data = await res.json();
        if (data.routes?.length) {
          const main = data.routes[0];
          const result: RouteResult = {
            coordinates: main.geometry.coordinates,
            distanceKm: Number((main.distance / 1000).toFixed(2)),
            durationMins: Math.max(4, Math.round(main.duration / 60)),
            source: "mapbox",
            alternatives: data.routes.slice(1, 3).map((r: { geometry: { coordinates: [number, number][] }; distance: number; duration: number }) => ({
              coordinates: r.geometry.coordinates,
              distanceKm: Number((r.distance / 1000).toFixed(2)),
              durationMins: Math.max(4, Math.round(r.duration / 60)),
            })),
          };
          routeCache.set(key, { result, ts: Date.now() });
          return result;
        }
      }
    } catch {
      // fall through to OSRM
    }
  }

  // 2. OSRM Public Routing API (free, no key required)
  const osrmBase = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
  try {
    const url = `${osrmBase}/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson&alternatives=true`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "DELIVERME-Logistics-Platform/1.0" },
    });
    if (res.ok) {
      const data = await res.json();
      if (data.code === "Ok" && data.routes?.length) {
        const main = data.routes[0];
        const result: RouteResult = {
          coordinates: main.geometry.coordinates,
          distanceKm: Number((main.distance / 1000).toFixed(2)),
          durationMins: Math.max(4, Math.round(main.duration / 60)),
          source: "osrm",
          alternatives: data.routes.slice(1, 3).map((r: { geometry: { coordinates: [number, number][] }; distance: number; duration: number }) => ({
            coordinates: r.geometry.coordinates,
            distanceKm: Number((r.distance / 1000).toFixed(2)),
            durationMins: Math.max(4, Math.round(r.duration / 60)),
          })),
        };
        routeCache.set(key, { result, ts: Date.now() });
        return result;
      }
    }
  } catch {
    // fall through to geometric fallback
  }

  // 3. Honest fallback geometry (clearly flagged source: "fallback")
  const coords = buildFallbackRouteCoords(start, end);
  const directKm = haversineKm(start, end);
  const distKm = Math.max(totalRouteDistanceKm(coords), directKm * 1.25);
  const result: RouteResult = {
    coordinates: coords,
    distanceKm: Number(distKm.toFixed(2)),
    durationMins: Math.max(6, Math.round((distKm / 24) * 60 + 4)),
    source: "fallback",
  };
  routeCache.set(key, { result, ts: Date.now() });
  return result;
}
