import { describe, expect, it } from "vitest";
import {
  buildFallbackRouteCoords,
  computeBearing,
  haversineKm,
  interpolateAlongCoords,
  pointInPolygon,
} from "../src/lib/geo";
import { calculatePricing } from "../src/lib/pricing";
import { rankCouriersForDelivery } from "../src/lib/dispatch";
import { hashPassword, verifyPassword, hashToken, generateOtp, generateTrackingCode } from "../src/lib/auth";

describe("Geospatial Engine", () => {
  it("computes accurate Haversine distance between MG Road & Indiranagar", () => {
    const km = haversineKm({ lat: 12.9756, lng: 77.6066 }, { lat: 12.9719, lng: 77.6412 });
    expect(km).toBeGreaterThan(3.4);
    expect(km).toBeLessThan(4.2);
  });

  it("computes eastbound bearing close to 90 degrees", () => {
    const b = computeBearing({ lat: 12.97, lng: 77.60 }, { lat: 12.97, lng: 77.65 });
    expect(b).toBeGreaterThan(85);
    expect(b).toBeLessThan(95);
  });

  it("interpolates cleanly along route coordinates", () => {
    const coords = buildFallbackRouteCoords({ lat: 12.97, lng: 77.60 }, { lat: 12.93, lng: 77.64 });
    const mid = interpolateAlongCoords(coords, 0.5);
    expect(mid.lat).toBeGreaterThan(12.93);
    expect(mid.lat).toBeLessThan(12.97);
    expect(mid.remainingKm).toBeGreaterThan(0);
  });

  it("detects point inside delivery zone geofence polygon", () => {
    const zone: [number, number][] = [
      [77.58, 12.99],
      [77.62, 12.99],
      [77.62, 12.95],
      [77.58, 12.95],
      [77.58, 12.99],
    ];
    expect(pointInPolygon({ lat: 12.97, lng: 77.60 }, zone)).toBe(true);
    expect(pointInPolygon({ lat: 13.05, lng: 77.75 }, zone)).toBe(false);
  });
});

describe("Dynamic Pricing Engine", () => {
  it("calculates transparent breakdown with weight & surge", () => {
    const res = calculatePricing({
      distanceKm: 6,
      weightKg: 3,
      serviceType: "EXPRESS",
      vehicleType: "BIKE",
      zoneSurgeMultiplier: 1.15,
    });
    expect(res.totalPrice).toBeGreaterThan(res.basePrice);
    expect(res.courierPayout).toBeLessThan(res.totalPrice);
    expect(res.surgeCharge).toBeGreaterThan(0);
    expect(res.estimatedMins).toBeGreaterThanOrEqual(10);
  });

  it("scales fare appropriately for cargo trucks", () => {
    const bike = calculatePricing({ distanceKm: 10, weightKg: 2, serviceType: "EXPRESS", vehicleType: "BIKE" });
    const truck = calculatePricing({ distanceKm: 10, weightKg: 2, serviceType: "EXPRESS", vehicleType: "CARGO_TRUCK" });
    expect(truck.totalPrice).toBeGreaterThan(bike.totalPrice);
  });
});

describe("Intelligent Dispatch Scoring", () => {
  it("never cross-assigns demo & production couriers", () => {
    const ranked = rankCouriersForDelivery(
      { pickupLat: 12.97, pickupLng: 77.61, vehicleRequired: "BIKE", priority: "NORMAL", isDemo: false },
      [
        {
          id: "c-demo",
          fullName: "Demo Partner",
          vehicleType: "BIKE",
          isOnline: true,
          availabilityStatus: "AVAILABLE",
          verificationStatus: "VERIFIED",
          rating: 5,
          onTimeRate: 99,
          activeJobCount: 0,
          currentLat: 12.97,
          currentLng: 77.61,
          lastLocationAt: new Date(),
          isDemo: true,
        },
      ]
    );
    expect(ranked).toHaveLength(0);
  });

  it("prefers closer idle verified partner with exact vehicle match", () => {
    const ranked = rankCouriersForDelivery(
      { pickupLat: 12.97, pickupLng: 77.61, vehicleRequired: "EV_VAN", priority: "HIGH", isDemo: true },
      [
        {
          id: "c-far",
          fullName: "Far Bike",
          vehicleType: "BIKE",
          isOnline: true,
          availabilityStatus: "BUSY",
          verificationStatus: "VERIFIED",
          rating: 4.5,
          onTimeRate: 90,
          activeJobCount: 2,
          currentLat: 12.91,
          currentLng: 77.68,
          lastLocationAt: new Date(),
          isDemo: true,
        },
        {
          id: "c-best",
          fullName: "Near EV Van",
          vehicleType: "EV_VAN",
          isOnline: true,
          availabilityStatus: "AVAILABLE",
          verificationStatus: "VERIFIED",
          rating: 4.95,
          onTimeRate: 98,
          activeJobCount: 0,
          currentLat: 12.972,
          currentLng: 77.612,
          lastLocationAt: new Date(),
          isDemo: true,
        },
      ]
    );
    expect(ranked[0].courierId).toBe("c-best");
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
  });
});

describe("Security & Auth Primitives", () => {
  it("hashes and verifies passwords securely with bcrypt", async () => {
    const hash = await hashPassword("StrongPass#2026");
    expect(hash).not.toBe("StrongPass#2026");
    expect(await verifyPassword("StrongPass#2026", hash)).toBe(true);
    expect(await verifyPassword("WrongPass", hash)).toBe(false);
  });

  it("produces deterministic HMAC token hashes and valid OTP/tracking formats", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).not.toBe(hashToken("xyz"));
    expect(generateOtp()).toMatch(/^\d{4}$/);
    expect(generateTrackingCode()).toMatch(/^DLM-[A-Z0-9]{6}$/);
  });
});
