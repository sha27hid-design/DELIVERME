import type { Server as SocketIOServer } from "socket.io";
import prisma from "./db";
import { interpolateAlongCoords } from "./geo";

export interface DemoSimState {
  running: boolean;
  speedMultiplier: number;
  tickCount: number;
  lastTickAt: string | null;
}

const g = globalThis as unknown as {
  __delivermeSimState?: DemoSimState;
  __delivermeSimTimer?: NodeJS.Timeout | null;
  __delivermeIO?: SocketIOServer;
};

if (!g.__delivermeSimState) {
  g.__delivermeSimState = {
    running: true,
    speedMultiplier: 1,
    tickCount: 0,
    lastTickAt: null,
  };
}

export function getDemoSimState(): DemoSimState {
  return g.__delivermeSimState!;
}

export function setDemoSimConfig(opts: { running?: boolean; speedMultiplier?: number }): DemoSimState {
  const state = g.__delivermeSimState!;
  if (typeof opts.running === "boolean") state.running = opts.running;
  if (typeof opts.speedMultiplier === "number") {
    state.speedMultiplier = Math.max(0.5, Math.min(8, opts.speedMultiplier));
  }
  return state;
}

/**
 * Advances clearly-flagged DEMO MODE deliveries along their real road-snapped GeoJSON
 * polylines and broadcasts animated location telemetry over Socket.IO.
 * Production deliveries (isDemo: false) are NEVER modified by this simulator.
 */
export async function runDemoSimulationTick(): Promise<void> {
  const state = g.__delivermeSimState!;
  if (!state.running) return;

  try {
    const activeDemo = await prisma.delivery.findMany({
      where: {
        isDemo: true,
        status: { in: ["IN_TRANSIT", "PICKED_UP"] },
        courierId: { not: null },
        routeGeoJson: { not: null },
      },
      include: {
        courier: { include: { user: { select: { fullName: true } } } },
      },
    });

    const io = g.__delivermeIO;
    const step = 0.008 * state.speedMultiplier;

    for (const del of activeDemo) {
      if (!del.courierId || !del.routeGeoJson) continue;
      let coords: [number, number][] = [];
      try {
        const parsed = JSON.parse(del.routeGeoJson);
        coords = parsed.coordinates ?? [];
      } catch {
        continue;
      }
      if (coords.length < 2) continue;

      let nextProgress = del.routeProgress + step;
      let nextStatus = del.status;

      // In continuous client presentation mode, loop smoothly at destination so live map stays vibrant
      if (nextProgress >= 0.995) {
        nextProgress = 0.02;
        nextStatus = "PICKED_UP";
      } else if (nextProgress > 0.12 && del.status === "PICKED_UP") {
        nextStatus = "IN_TRANSIT";
      }

      const pos = interpolateAlongCoords(coords, nextProgress);
      const speedKmh = Number((22 + state.speedMultiplier * 5 + Math.sin(state.tickCount + del.trackingCode.charCodeAt(4)) * 6).toFixed(1));
      const etaMins = Math.max(2, Math.round((pos.remainingKm / 25) * 60 + 2));

      await prisma.delivery.update({
        where: { id: del.id },
        data: { routeProgress: nextProgress, status: nextStatus, estimatedMins: etaMins },
      });

      await prisma.courierProfile.update({
        where: { id: del.courierId },
        data: {
          currentLat: pos.lat,
          currentLng: pos.lng,
          currentHeading: pos.heading,
          currentSpeedKmh: speedKmh,
          lastLocationAt: new Date(),
        },
      });

      const payload = {
        deliveryId: del.id,
        trackingCode: del.trackingCode,
        courierId: del.courierId,
        courierName: del.courier?.user.fullName ?? "Demo Courier",
        vehicleType: del.courier?.vehicleType ?? "BIKE",
        lat: pos.lat,
        lng: pos.lng,
        heading: pos.heading,
        speedKmh,
        progress: Number(nextProgress.toFixed(3)),
        remainingKm: Number(pos.remainingKm.toFixed(2)),
        etaMins,
        status: nextStatus,
        isDemo: true,
        timestamp: new Date().toISOString(),
      };

      if (io) {
        io.to("fleet:all").emit("courier:position", payload);
        io.to(`delivery:${del.id}`).emit("delivery:telemetry", payload);
        io.to(`track:${del.trackingCode}`).emit("delivery:telemetry", payload);
      }
    }

    state.tickCount += 1;
    state.lastTickAt = new Date().toISOString();
  } catch (err) {
    console.error("[DemoSim] tick error:", err);
  }
}

export function startDemoSimulatorLoop(intervalMs = 2000): void {
  if (g.__delivermeSimTimer) return;
  if (process.env.DEMO_MODE_ENABLED === "false") return;
  g.__delivermeSimTimer = setInterval(() => {
    void runDemoSimulationTick();
  }, intervalMs);
}
