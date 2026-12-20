import { haversineKm } from "./geo";

export interface DispatchCandidate {
  id: string;
  fullName: string;
  vehicleType: string;
  isOnline: boolean;
  availabilityStatus: string;
  verificationStatus: string;
  rating: number;
  onTimeRate: number;
  activeJobCount: number;
  currentLat: number | null;
  currentLng: number | null;
  lastLocationAt: Date | null;
  isDemo: boolean;
}

export interface DispatchDeliveryTarget {
  pickupLat: number;
  pickupLng: number;
  vehicleRequired: string;
  priority: string;
  isDemo: boolean;
}

export interface RankedCourier {
  courierId: string;
  fullName: string;
  score: number;
  distanceKm: number;
  etaToPickupMins: number;
  reasons: string[];
  vehicleMatch: boolean;
}

const VEHICLE_CAPACITY_RANK: Record<string, number> = {
  EV_SCOOTER: 1,
  BIKE: 2,
  EV_VAN: 3,
  CARGO_TRUCK: 4,
};

/**
 * Intelligent multi-factor dispatch scoring algorithm.
 * Ranks eligible couriers by:
 *   1. Proximity to pickup (45%)
 *   2. Active workload fairness (20%)
 *   3. Vehicle capacity compatibility (15%)
 *   4. Rating & SLA on-time track record (15%)
 *   5. Fresh GPS telemetry bonus (5%)
 */
export function rankCouriersForDelivery(
  target: DispatchDeliveryTarget,
  candidates: DispatchCandidate[],
  now = new Date()
): RankedCourier[] {
  const reqRank = VEHICLE_CAPACITY_RANK[target.vehicleRequired] ?? 2;

  return candidates
    .filter((c) => {
      if (!c.isOnline) return false;
      if (c.verificationStatus !== "VERIFIED") return false;
      if (c.availabilityStatus === "OFFLINE" || c.availabilityStatus === "BREAK") return false;
      if (c.isDemo !== target.isDemo) return false; // Never cross-assign demo & production
      if (c.currentLat == null || c.currentLng == null) return false;
      return true;
    })
    .map((c) => {
      const distKm = haversineKm(
        { lat: c.currentLat!, lng: c.currentLng! },
        { lat: target.pickupLat, lng: target.pickupLng }
      );
      const proximityScore = Math.max(0, 100 - distKm * 7.5); // 0 pts at ~13km

      const workloadScore = c.activeJobCount === 0 ? 100 : Math.max(10, 100 - c.activeJobCount * 35);

      const candRank = VEHICLE_CAPACITY_RANK[c.vehicleType] ?? 2;
      const vehicleMatch = candRank >= reqRank;
      const vehicleScore =
        c.vehicleType === target.vehicleRequired ? 100 : vehicleMatch ? 75 : 20;

      const qualityScore = (Math.min(5, c.rating) / 5) * 60 + (Math.min(100, c.onTimeRate) / 100) * 40;

      const ageSec = c.lastLocationAt ? (now.getTime() - new Date(c.lastLocationAt).getTime()) / 1000 : 999;
      const telemetryScore = ageSec <= 30 ? 100 : ageSec <= 90 ? 70 : 30;

      const totalScore = Math.round(
        proximityScore * 0.45 +
          workloadScore * 0.2 +
          vehicleScore * 0.15 +
          qualityScore * 0.15 +
          telemetryScore * 0.05
      );

      const reasons: string[] = [];
      if (distKm <= 2.5) reasons.push(`${distKm.toFixed(1)} km away`);
      if (c.vehicleType === target.vehicleRequired) reasons.push(`Exact vehicle match (${c.vehicleType})`);
      else if (vehicleMatch) reasons.push(`Compatible capacity (${c.vehicleType})`);
      else reasons.push(`Smaller vehicle (${c.vehicleType})`);
      if (c.activeJobCount === 0) reasons.push("Idle & ready");
      if (c.rating >= 4.8) reasons.push(`Top rated (${c.rating.toFixed(1)}★)`);
      if (ageSec <= 45) reasons.push("Fresh GPS fix");

      return {
        courierId: c.id,
        fullName: c.fullName,
        score: totalScore,
        distanceKm: Number(distKm.toFixed(2)),
        etaToPickupMins: Math.max(2, Math.round((distKm / 24) * 60 + 2)),
        reasons,
        vehicleMatch,
      };
    })
    .sort((a, b) => {
      if (target.priority === "CRITICAL") {
        // Prioritize vehicle compatibility & shortest distance
        if (a.vehicleMatch !== b.vehicleMatch) return a.vehicleMatch ? -1 : 1;
      }
      return b.score - a.score;
    });
}
