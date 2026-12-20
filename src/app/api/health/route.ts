import { NextResponse } from "next/server";
import prisma from "@/lib/db";

export async function GET() {
  let dbOk = false;
  let deliveryCount = 0;
  try {
    deliveryCount = await prisma.delivery.count();
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const ioAttached = Boolean(
    (globalThis as unknown as { __delivermeIO?: unknown }).__delivermeIO
  );

  return NextResponse.json({
    status: dbOk ? "healthy" : "degraded",
    timestamp: new Date().toISOString(),
    uptimeSec: Math.round(process.uptime()),
    services: {
      database: {
        status: dbOk ? "connected" : "error",
        engine: process.env.DATABASE_URL?.startsWith("postgres") ? "PostgreSQL" : "SQLite (Prisma)",
        records: deliveryCount,
      },
      realtime: {
        status: ioAttached ? "active" : "standalone-next",
        transport: "Socket.IO",
      },
      maps: {
        provider: process.env.NEXT_PUBLIC_MAPBOX_TOKEN ? "Mapbox GL + MapLibre" : "MapLibre GL (OpenFreeMap / Carto / Esri)",
        mapboxConfigured: Boolean(process.env.NEXT_PUBLIC_MAPBOX_TOKEN),
      },
      routing: {
        provider: process.env.NEXT_PUBLIC_MAPBOX_TOKEN ? "Mapbox Directions / OSRM" : "OSRM Public API + Fallback",
      },
      redis: {
        status: process.env.REDIS_URL ? "configured" : "not_configured",
        note: "Single-node in-memory pub/sub active; set REDIS_URL for multi-instance scaling.",
      },
      objectStorage: {
        status: process.env.S3_BUCKET ? "configured" : "local_disk",
        note: "Set S3_BUCKET / S3_ENDPOINT for S3 or MinIO uploads.",
      },
    },
    demoMode: process.env.DEMO_MODE_ENABLED !== "false",
  });
}
