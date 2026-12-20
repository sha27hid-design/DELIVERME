export interface LatLng {
  lat: number;
  lng: number;
}

export interface Landmark {
  name: string;
  address: string;
  area: string;
  city: string;
  lat: number;
  lng: number;
}

export const BENGALURU_CENTER: LatLng = { lat: 12.9716, lng: 77.5946 };

export const CITY_PRESETS: Record<
  string,
  { name: string; lat: number; lng: number; zoom: number; pitch: number; bearing: number }
> = {
  bengaluru: { name: "Bengaluru", lat: 12.9716, lng: 77.5946, zoom: 12.8, pitch: 52, bearing: -18 },
  mumbai: { name: "Mumbai", lat: 19.076, lng: 72.8777, zoom: 12.6, pitch: 52, bearing: -12 },
  london: { name: "London", lat: 51.5074, lng: -0.1278, zoom: 13.0, pitch: 54, bearing: 15 },
  newyork: { name: "New York", lat: 40.758, lng: -73.9855, zoom: 13.2, pitch: 58, bearing: -25 },
};

export const BENGALURU_LANDMARKS: Landmark[] = [
  { name: "MG Road Hub", address: "MG Road Metro Plaza, Ashok Nagar, Bengaluru", area: "CBD", city: "Bengaluru", lat: 12.9756, lng: 77.6066 },
  { name: "Indiranagar 100ft Rd", address: "100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru", area: "Indiranagar", city: "Bengaluru", lat: 12.9719, lng: 77.6412 },
  { name: "Koramangala 4th Block", address: "80 Feet Road, 4th Block, Koramangala, Bengaluru", area: "Koramangala", city: "Bengaluru", lat: 12.9352, lng: 77.6245 },
  { name: "HSR Layout Sector 2", address: "27th Main Road, Sector 2, HSR Layout, Bengaluru", area: "HSR Layout", city: "Bengaluru", lat: 12.9121, lng: 77.6446 },
  { name: "Whitefield ITPL", address: "ITPL Main Road, Pattandur Agrahara, Whitefield, Bengaluru", area: "Whitefield", city: "Bengaluru", lat: 12.985, lng: 77.7364 },
  { name: "UB City Tower", address: "24 Vittal Mallya Road, Ashok Nagar, Bengaluru", area: "CBD", city: "Bengaluru", lat: 12.9718, lng: 77.596 },
  { name: "Jayanagar 4th Block", address: "11th Main Road, 4th Block, Jayanagar, Bengaluru", area: "Jayanagar", city: "Bengaluru", lat: 12.925, lng: 77.5838 },
  { name: "Manyata Tech Park", address: "Outer Ring Road, Nagavara, Hebbal, Bengaluru", area: "Hebbal", city: "Bengaluru", lat: 13.0456, lng: 77.6209 },
  { name: "Malleshwaram 8th Cross", address: "Sampige Road, Malleshwaram, Bengaluru", area: "Malleshwaram", city: "Bengaluru", lat: 13.0031, lng: 77.5643 },
  { name: "Electronic City Phase 1", address: "Infosys Avenue, Electronic City Phase 1, Bengaluru", area: "Electronic City", city: "Bengaluru", lat: 12.8456, lng: 77.6603 },
  { name: "Bellandur Ecospace", address: "Outer Ring Road, Bellandur, Bengaluru", area: "Bellandur", city: "Bengaluru", lat: 12.9279, lng: 77.6806 },
  { name: "Domlur EGL", address: "Embassy GolfLinks, Intermediate Ring Rd, Domlur, Bengaluru", area: "Domlur", city: "Bengaluru", lat: 12.9489, lng: 77.6433 },
  { name: "Ulsoor Lake", address: "Kensington Road, Ulsoor, Bengaluru", area: "Ulsoor", city: "Bengaluru", lat: 12.9817, lng: 77.62 },
  { name: "BTM Layout 2nd Stage", address: "16th Main Road, 2nd Stage, BTM Layout, Bengaluru", area: "BTM Layout", city: "Bengaluru", lat: 12.9166, lng: 77.6101 },
];

const EARTH_RADIUS_KM = 6371;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Computes great-circle distance between two coordinates in kilometers.
 */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Computes forward compass bearing (0..360 deg) from point a to point b.
 */
export function computeBearing(a: LatLng, b: LatLng): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Interpolates a position & heading along a GeoJSON LineString coordinate array
 * for progress t in [0, 1]. Coordinates are [lng, lat].
 */
export function interpolateAlongCoords(
  coords: [number, number][],
  progress: number
): { lat: number; lng: number; heading: number; remainingKm: number } {
  if (!coords.length) {
    return { lat: BENGALURU_CENTER.lat, lng: BENGALURU_CENTER.lng, heading: 0, remainingKm: 0 };
  }
  if (coords.length === 1) {
    return { lat: coords[0][1], lng: coords[0][0], heading: 0, remainingKm: 0 };
  }

  const clamped = Math.max(0, Math.min(1, progress));
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const len = haversineKm(
      { lat: coords[i][1], lng: coords[i][0] },
      { lat: coords[i + 1][1], lng: coords[i + 1][0] }
    );
    segLengths.push(len);
    total += len;
  }

  if (total === 0) {
    return { lat: coords[0][1], lng: coords[0][0], heading: 0, remainingKm: 0 };
  }

  const target = clamped * total;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const seg = segLengths[i];
    if (acc + seg >= target || i === segLengths.length - 1) {
      const localT = seg > 0 ? Math.min(1, Math.max(0, (target - acc) / seg)) : 0;
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const lng = p1[0] + (p2[0] - p1[0]) * localT;
      const lat = p1[1] + (p2[1] - p1[1]) * localT;
      const heading = computeBearing({ lat: p1[1], lng: p1[0] }, { lat: p2[1], lng: p2[0] });
      return { lat, lng, heading, remainingKm: Math.max(0, total - target) };
    }
    acc += seg;
  }

  const last = coords[coords.length - 1];
  const prev = coords[coords.length - 2];
  return {
    lat: last[1],
    lng: last[0],
    heading: computeBearing({ lat: prev[1], lng: prev[0] }, { lat: last[1], lng: last[0] }),
    remainingKm: 0,
  };
}

/**
 * Ray-casting point-in-polygon check for geofence & delivery zone matching.
 * polygon is array of [lng, lat] vertices.
 */
export function pointInPolygon(point: LatLng, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const intersect =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Builds a clean multi-segment arterial fallback polyline between two coordinates
 * when an external routing API is unreachable. Explicitly tagged source: "fallback".
 */
export function buildFallbackRouteCoords(start: LatLng, end: LatLng): [number, number][] {
  const steps = 16;
  const coords: [number, number][] = [];
  const dLat = end.lat - start.lat;
  const dLng = end.lng - start.lng;
  const perpLat = -dLng * 0.08;
  const perpLng = dLat * 0.08;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const wave = Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 2) * 0.35;
    const curve = Math.sin(t * Math.PI) * 0.5;
    coords.push([
      start.lng + dLng * t + perpLng * (curve + wave),
      start.lat + dLat * t + perpLat * (curve + wave),
    ]);
  }
  return coords;
}

export function totalRouteDistanceKm(coords: [number, number][]): number {
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    total += haversineKm(
      { lat: coords[i][1], lng: coords[i][0] },
      { lat: coords[i + 1][1], lng: coords[i + 1][0] }
    );
  }
  return Number(total.toFixed(2));
}

export function formatEta(mins: number): string {
  if (mins <= 1) return "1 min";
  if (mins < 60) return `${Math.round(mins)} min`;
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function formatCurrency(amount: number, currency = "INR"): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}
