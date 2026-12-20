export interface PricingInput {
  distanceKm: number;
  weightKg: number;
  serviceType: string;
  vehicleType: string;
  zoneSurgeMultiplier?: number;
  rule?: {
    baseFare: number;
    perKmRate: number;
    perKgRate: number;
    surgeMultiplier: number;
    commissionPct: number;
    minFare: number;
  } | null;
}

export interface PricingBreakdown {
  basePrice: number;
  distanceCharge: number;
  weightCharge: number;
  surgeCharge: number;
  platformFee: number;
  totalPrice: number;
  courierPayout: number;
  estimatedMins: number;
  currency: string;
}

const DEFAULT_RATES: Record<string, { base: number; perKm: number; speedKmh: number }> = {
  INSTANT: { base: 65, perKm: 16, speedKmh: 30 },
  EXPRESS: { base: 49, perKm: 13, speedKmh: 25 },
  SAME_DAY: { base: 35, perKm: 9, speedKmh: 18 },
  SCHEDULED: { base: 40, perKm: 10, speedKmh: 22 },
  BULK: { base: 140, perKm: 18, speedKmh: 20 },
  RETURN: { base: 39, perKm: 10, speedKmh: 22 },
};

const VEHICLE_MULT: Record<string, number> = {
  BIKE: 1.0,
  EV_SCOOTER: 0.95,
  EV_VAN: 1.65,
  CARGO_TRUCK: 2.6,
};

/**
 * Computes transparent delivery pricing breakdown and courier payout.
 */
export function calculatePricing(input: PricingInput): PricingBreakdown {
  const safeDist = Math.max(0.5, input.distanceKm);
  const safeWeight = Math.max(0.2, input.weightKg);
  const tier = DEFAULT_RATES[input.serviceType] ?? DEFAULT_RATES.EXPRESS;
  const vMult = VEHICLE_MULT[input.vehicleType] ?? 1.0;

  const baseFare = input.rule ? input.rule.baseFare : tier.base * vMult;
  const perKmRate = input.rule ? input.rule.perKmRate : tier.perKm * (input.vehicleType === "CARGO_TRUCK" ? 1.9 : input.vehicleType === "EV_VAN" ? 1.35 : 1.0);
  const perKgRate = input.rule ? input.rule.perKgRate : 8;
  const surgeMult = Math.max(
    1.0,
    (input.rule?.surgeMultiplier ?? 1.0) * (input.zoneSurgeMultiplier ?? 1.0)
  );
  const commissionPct = input.rule?.commissionPct ?? 18;
  const minFare = input.rule?.minFare ?? 45;

  const distanceCharge = Math.round(safeDist * perKmRate);
  const billableWeight = Math.max(0, safeWeight - 1);
  const weightCharge = Math.round(billableWeight * perKgRate);
  const subtotal = baseFare + distanceCharge + weightCharge;
  const surgeCharge = Math.round(subtotal * (surgeMult - 1));
  const platformFee = Math.round((subtotal + surgeCharge) * 0.05);
  const rawTotal = subtotal + surgeCharge + platformFee;
  const totalPrice = Math.max(minFare, Math.round(rawTotal));
  const courierPayout = Math.round(
    (subtotal + surgeCharge) * (1 - Math.min(40, Math.max(5, commissionPct)) / 100)
  );

  // Realistic urban travel estimate including pickup buffer
  const travelMins = (safeDist / tier.speedKmh) * 60;
  const estimatedMins = Math.max(10, Math.round(travelMins + 8));

  return {
    basePrice: Math.round(baseFare),
    distanceCharge,
    weightCharge,
    surgeCharge,
    platformFee,
    totalPrice,
    courierPayout,
    estimatedMins,
    currency: "INR",
  };
}
