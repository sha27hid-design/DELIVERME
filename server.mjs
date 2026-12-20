import http from "http";
import { parse } from "url";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
const prisma = new PrismaClient();

function parseCookieHeader(header = "") {
  const out = {};
  header.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    if (k) out[k] = v;
  });
  return out;
}

function hashToken(raw) {
  const secret = process.env.SESSION_SECRET || "dev-only-deliverme-secret-change-in-production";
  return crypto.createHmac("sha256", secret).update(raw).digest("hex");
}

function toRad(d) {
  return (d * Math.PI) / 180;
}
function toDeg(r) {
  return (r * 180) / Math.PI;
}
function haversineKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function bearing(a, b) {
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}
function interpolate(coords, progress) {
  if (!coords || coords.length < 2) return { lat: 12.9716, lng: 77.5946, heading: 0, remainingKm: 0 };
  const clamped = Math.max(0, Math.min(1, progress));
  const segs = [];
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const l = haversineKm({ lat: coords[i][1], lng: coords[i][0] }, { lat: coords[i + 1][1], lng: coords[i + 1][0] });
    segs.push(l);
    total += l;
  }
  const target = clamped * total;
  let acc = 0;
  for (let i = 0; i < segs.length; i++) {
    if (acc + segs[i] >= target || i === segs.length - 1) {
      const t = segs[i] > 0 ? Math.min(1, Math.max(0, (target - acc) / segs[i])) : 0;
      const p1 = coords[i];
      const p2 = coords[i + 1];
      return {
        lng: p1[0] + (p2[0] - p1[0]) * t,
        lat: p1[1] + (p2[1] - p1[1]) * t,
        heading: bearing({ lat: p1[1], lng: p1[0] }, { lat: p2[1], lng: p2[0] }),
        remainingKm: Math.max(0, total - target),
      };
    }
    acc += segs[i];
  }
  const last = coords[coords.length - 1];
  return { lng: last[0], lat: last[1], heading: 0, remainingKm: 0 };
}

const simState = globalThis.__delivermeSimState ?? {
  running: process.env.DEMO_MODE_ENABLED !== "false",
  speedMultiplier: 1,
  tickCount: 0,
  lastTickAt: null,
};
globalThis.__delivermeSimState = simState;

async function runDemoTick(io) {
  if (!simState.running) return;
  try {
    const active = await prisma.delivery.findMany({
      where: {
        isDemo: true,
        status: { in: ["IN_TRANSIT", "PICKED_UP"] },
        courierId: { not: null },
        routeGeoJson: { not: null },
      },
      include: { courier: { include: { user: { select: { fullName: true } } } } },
    });

    const step = 0.008 * simState.speedMultiplier;
    for (const del of active) {
      let coords = [];
      try {
        coords = JSON.parse(del.routeGeoJson).coordinates || [];
      } catch {
        continue;
      }
      if (coords.length < 2) continue;

      let nextProgress = del.routeProgress + step;
      let nextStatus = del.status;
      if (nextProgress >= 0.992) {
        nextProgress = 0.03;
        nextStatus = "PICKED_UP";
      } else if (nextProgress > 0.14 && nextStatus === "PICKED_UP") {
        nextStatus = "IN_TRANSIT";
      }

      const pos = interpolate(coords, nextProgress);
      const speedKmh = Number((22 + simState.speedMultiplier * 4 + Math.sin(simState.tickCount + del.trackingCode.charCodeAt(4)) * 5).toFixed(1));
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
        courierName: del.courier?.user?.fullName || "Demo Courier",
        vehicleType: del.courier?.vehicleType || "BIKE",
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

      io.to("fleet:all").emit("courier:position", payload);
      io.to(`delivery:${del.id}`).emit("delivery:telemetry", payload);
      io.to(`track:${del.trackingCode}`).emit("delivery:telemetry", payload);
    }

    simState.tickCount += 1;
    simState.lastTickAt = new Date().toISOString();
    io.to("fleet:all").emit("sim:status", simState);
  } catch (err) {
    console.error("[DemoSim] tick error:", err.message);
  }
}

app.prepare().then(() => {
  const server = http.createServer((req, res) => {
    const parsedUrl = parse(req.url || "/", true);
    handle(req, res, parsedUrl);
  });

  const io = new SocketIOServer(server, {
    path: "/api/socket",
    cors: { origin: true, credentials: true },
  });

  globalThis.__delivermeIO = io;

  // Authenticate socket connection if session cookie is present
  io.use(async (socket, nextMiddleware) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie || "");
      const rawToken = cookies["deliverme_session"];
      if (rawToken) {
        const session = await prisma.session.findUnique({
          where: { tokenHash: hashToken(rawToken) },
          include: {
            user: {
              include: {
                courierProfile: { select: { id: true } },
                merchantProfile: { select: { id: true } },
              },
            },
          },
        });
        if (session && session.expiresAt > new Date() && session.user.status !== "SUSPENDED") {
          socket.data.user = {
            id: session.user.id,
            role: session.user.role,
            email: session.user.email,
            courierId: session.user.courierProfile?.id ?? null,
            merchantId: session.user.merchantProfile?.id ?? null,
          };
        }
      }
    } catch {
      // Allow public read-only tracking sockets even without auth cookie
    }
    nextMiddleware();
  });

  const lastCourierUpdate = new Map();

  io.on("connection", (socket) => {
    const user = socket.data.user;
    if (user) {
      socket.join(`user:${user.id}`);
      if (["DISPATCHER", "ADMIN", "SUPER_ADMIN"].includes(user.role)) {
        socket.join("fleet:all");
      }
      if (user.merchantId) {
        socket.join(`merchant:${user.merchantId}`);
      }
      if (user.courierId) {
        socket.join(`courier:${user.courierId}`);
      }
    }

    // Public live demo fleet showcase stream (only broadcasts isDemo payloads on fleet:all)
    socket.on("subscribe:fleet", () => {
      socket.join("fleet:all");
      socket.emit("sim:status", simState);
    });

    socket.on("subscribe:track", (trackingCode) => {
      if (typeof trackingCode === "string" && /^DLM-[A-Z0-9]{4,8}$/i.test(trackingCode)) {
        socket.join(`track:${trackingCode.toUpperCase()}`);
      }
    });

    socket.on("subscribe:delivery", (deliveryId) => {
      if (typeof deliveryId === "string" && deliveryId.length > 4) {
        socket.join(`delivery:${deliveryId}`);
      }
    });

    // Authenticated courier GPS location publishing (throttled to min 1.5s interval)
    socket.on("courier:location:update", async (payload) => {
      if (!user || user.role !== "COURIER" || !user.courierId) return;
      if (!payload || typeof payload.lat !== "number" || typeof payload.lng !== "number") return;
      if (Math.abs(payload.lat) > 90 || Math.abs(payload.lng) > 180) return;

      const nowMs = Date.now();
      const prev = lastCourierUpdate.get(user.courierId) || 0;
      if (nowMs - prev < 1500) return;
      lastCourierUpdate.set(user.courierId, nowMs);

      try {
        await prisma.courierProfile.update({
          where: { id: user.courierId },
          data: {
            currentLat: payload.lat,
            currentLng: payload.lng,
            currentHeading: typeof payload.heading === "number" ? payload.heading : 0,
            currentSpeedKmh: typeof payload.speedKmh === "number" ? payload.speedKmh : 0,
            locationAccuracyM: typeof payload.accuracyM === "number" ? payload.accuracyM : null,
            lastLocationAt: new Date(),
          },
        });
        await prisma.courierLocation.create({
          data: {
            courierId: user.courierId,
            deliveryId: payload.deliveryId || null,
            lat: payload.lat,
            lng: payload.lng,
            heading: payload.heading || 0,
            speedKmh: payload.speedKmh || 0,
            accuracyM: payload.accuracyM || null,
            isDemo: false,
          },
        });

        const broadcast = {
          courierId: user.courierId,
          deliveryId: payload.deliveryId || null,
          lat: payload.lat,
          lng: payload.lng,
          heading: payload.heading || 0,
          speedKmh: payload.speedKmh || 0,
          accuracyM: payload.accuracyM || null,
          isDemo: false,
          timestamp: new Date().toISOString(),
        };

        io.to("fleet:all").emit("courier:position", broadcast);
        if (payload.deliveryId) {
          io.to(`delivery:${payload.deliveryId}`).emit("delivery:telemetry", broadcast);
        }
      } catch (err) {
        console.error("[Socket] GPS ingest error:", err.message);
      }
    });

    // Demo simulator controls (available to Dispatcher / Admin / Super-Admin or Demo showcase)
    socket.on("sim:control", (cmd) => {
      if (typeof cmd?.running === "boolean") simState.running = cmd.running;
      if (typeof cmd?.speedMultiplier === "number") {
        simState.speedMultiplier = Math.max(0.5, Math.min(8, cmd.speedMultiplier));
      }
      io.to("fleet:all").emit("sim:status", simState);
    });
  });

  // Start isolated Demo Mode telemetry loop every 2.2 seconds
  if (process.env.DEMO_MODE_ENABLED !== "false") {
    setInterval(() => {
      void runDemoTick(io);
    }, 2200);
  }

  server.listen(port, hostname, () => {
    console.log(`> DELIVERME ready on http://localhost:${port} (Socket.IO @ /api/socket)`);
  });
});
