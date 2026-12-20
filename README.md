# DELIVERME

> **Deliver Beyond Expectations.** — Intelligent Delivery, Logistics & Fleet Management Platform

One unified full-stack delivery ecosystem combining a cinematic public website, a **real interactive 3D live geographical map**, real-time **Socket.IO** tracking, and **6 interconnected role-based portals** backed by one relational database.

## Key Features

- **Real Interactive 3D Live Map (`MapLibre GL JS`)** — Dark Ops, 3D Extruded Buildings, real Satellite imagery, 3D Terrain DEM toggle, Delivery Zones GeoJSON overlays, Fleet Density Heatmap, road-snapped OSRM routing (plus optional Mapbox adapter), Nominatim address search, and animated directional courier markers.
- **Unified Real-Time Server (`server.mjs`)** — Next.js App Router + Socket.IO server with authenticated session handshakes, throttled GPS ingest, room-based subscriptions, and an isolated **Demo Mode Simulation Engine**.
- **Complete Multi-Portal Architecture**:
  - Public Marketing Website (`/`) & Shareable Live Tracking (`/track/[code]`)
  - Customer Portal (`/customer`)
  - Delivery Partner Portal (`/courier`) with real browser Geolocation, OTP & QR verification, SOS
  - Merchant Portal (`/merchant`) with bulk CSV shipments, API keys, webhooks, invoices
  - Dispatcher Command Centre (`/dispatch`) with split-screen 3D map & intelligent auto-dispatch
  - Admin Dashboard (`/admin`) for KYC, merchant approvals, pricing rules, zones, enquiries
  - Super-Admin Console (`/super-admin`) with financial analytics, RBAC, audit logs, health monitor
- **PWA Support** — Installable manifest, vector icon, service worker, and `/offline` fallback.

## Quick Start

```bash
npm install
cp .env.example .env
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
npm run dev
```

Visit `http://localhost:3000`. See [docs/CLIENT_HANDOVER.md](docs/CLIENT_HANDOVER.md) for demo accounts and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for PostgreSQL/Redis/MinIO deployment.

## Tests

```bash
npm run test
npm run build
```
