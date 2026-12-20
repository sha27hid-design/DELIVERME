# DELIVERME — Product & System Architecture

> **Tagline:** Deliver Beyond Expectations.
> **Category:** Intelligent Delivery, Logistics & Fleet Management Platform

---

## 1. High-Level Architecture

DELIVERME is a **unified full-stack monorepo** powered by Next.js App Router, React 19, TypeScript, Prisma ORM, and a co-located **Socket.IO** real-time server (`server.mjs`) running on a single HTTP origin.

```
┌────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT LAYER                                  │
│  Public Website (/)   Public Tracking (/track/[code])                      │
│  Customer (/customer) Courier (/courier)   Merchant (/merchant)            │
│  Dispatcher (/dispatch)  Admin (/admin)   Super-Admin (/super-admin)       │
│  PWA Service Worker (sw.js) + Offline Shell (/offline)                     │
│  MapLibre GL JS 3D WebGL Engine  ◄───►  Socket.IO Client                   │
└───────────────────────────────────┬────────────────────────────────────────┘
                                    │ HTTPS / WSS
┌───────────────────────────────────┴────────────────────────────────────────┐
│                       UNIFIED NODE SERVER (server.mjs)                     │
│  ┌──────────────────────────────┐  ┌─────────────────────────────────────┐ │
│  │   Next.js 16 App Router      │  │   Socket.IO Real-Time Hub           │ │
│  │   - SSR / RSC Pages          │  │   - Auth handshake via cookie       │ │
│  │   - REST API (/api/**)       │  │   - Room ACLs (fleet, delivery,     │ │
│  │   - RBAC Middleware          │  │     courier, merchant, user)        │ │
│  │   - Zod Input Validation     │  │   - Live GPS ingest & throttling    │ │
│  │   - Rate Limiter             │  │   - Demo Simulation Engine (isDemo) │ │
│  └──────────────┬───────────────┘  └──────────────────┬──────────────────┘ │
└─────────────────┼─────────────────────────────────────┼────────────────────┘
                  │                                     │
┌─────────────────┴─────────────────────────────────────┴────────────────────┐
│                         DOMAIN & SERVICE LAYER                             │
│  src/lib/auth.ts       HMAC-SHA256 sessions, bcryptjs, RBAC guards         │
│  src/lib/pricing.ts    Dynamic distance, surge, tier, zone pricing engine  │
│  src/lib/dispatch.ts   Multi-factor courier scoring & auto-assignment      │
│  src/lib/geo.ts        Haversine, bearing, interpolation, point-in-polygon │
│  src/lib/routing.ts    OSRM road-snapped routes + Mapbox optional adapter  │
│  src/lib/audit.ts      Immutable audit trail writer                        │
│  src/lib/demo-sim.ts   Clearly isolated DEMO MODE fleet simulation         │
└───────────────────────────────────┬────────────────────────────────────────┘
                                    │ Prisma ORM
┌───────────────────────────────────┴────────────────────────────────────────┐
│                            DATA & INFRA LAYER                              │
│  Local Dev / Zero-Config:  SQLite (prisma/dev.db)                          │
│  Production Target:        PostgreSQL + PostGIS (docker-compose.yml)       │
│  Optional Extensions:      Redis (pub/sub & geo-index), S3/MinIO (POD)     │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Role-Based Access Control (RBAC) Matrix

| Capability | Public | Customer | Courier | Merchant | Dispatcher | Admin | Super-Admin |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Marketing site & tracking by code | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Book delivery / manage saved addresses | — | ✅ | — | ✅ | ✅ | ✅ | ✅ |
| View/cancel own deliveries | — | ✅ | — | ✅ | ✅ | ✅ | ✅ |
| Go online, publish GPS, accept/complete jobs | — | — | ✅ | — | — | — | — |
| Upload POD photo, verify OTP/QR | — | — | ✅ | — | — | — | — |
| Bulk shipment CSV, API keys, webhooks | — | — | — | ✅ | — | ✅ | ✅ |
| Full-screen 3D fleet map & auto-dispatch | — | — | — | — | ✅ | ✅ | ✅ |
| Manage zones, incidents, delayed alerts | — | — | — | — | ✅ | ✅ | ✅ |
| Verify couriers & approve merchants | — | — | — | — | — | ✅ | ✅ |
| Edit pricing rules, commissions, refunds | — | — | — | — | — | ✅ | ✅ |
| Global analytics, audit logs, role mgmt | — | — | — | — | — | — | ✅ |
| System health, config, full data export | — | — | — | — | — | — | ✅ |

All authorization checks run **server-side** on every API handler (`requireAuth`, `requireRole`).

---

## 3. Live Tracking vs. Demo Mode Separation

Strict separation is enforced in both database schema and UI:

- Every `Delivery`, `CourierProfile`, and `CourierLocation` record carries an explicit `isDemo: Boolean` flag.
- **Production GPS Mode**: Authenticated `COURIER` uses browser `navigator.geolocation.watchPosition` with explicit OS permission prompt, accuracy telemetry, stale detection (>45s without fix), and battery-conscious 3–5s throttling. Locations are emitted to `courier:location:update`, validated, persisted, and broadcast strictly to authorized subscribers (`delivery:<id>`, `fleet:all`, `merchant:<id>`).
- **Demo Mode (`DEMO`)**: Clearly labeled with a persistent `DEMO MODE — Simulated GPS` badge in the UI. A server-side simulation engine advances demo vehicles along road-snapped coordinates (from OSRM with curated real-street fallbacks in Bengaluru), updates headings, ETAs, and lifecycle states, and never impersonates a real customer shipment.

---

## 4. Map & Geospatial Architecture

- **Primary Renderer**: MapLibre GL JS (WebGL 3D vector map, zero mandatory paid token).
- **Optional Mapbox Adapter**: Automatically activates if `NEXT_PUBLIC_MAPBOX_TOKEN` is supplied.
- **Styles**:
  - `dark`: Carto Dark Matter GL style (ops command-centre default)
  - `3d`: OpenFreeMap Liberty with real extruded 3D buildings (`fill-extrusion`)
  - `satellite`: Esri World Imagery raster satellite tiles
- **Terrain**: AWS Terrarium 3D DEM tiles toggled on demand.
- **Routing**: Server-proxied OSRM (`/api/route`) returning road-snapped GeoJSON `LineString`, real distance (km), real duration (min), and route alternatives when available.
- **Geocoding**: Server-proxied Nominatim (`/api/geocode`) with rate limiting, in-memory cache, and local Bengaluru landmark fallback.

---

## 5. Database Schema Overview

Core relational models in `prisma/schema.prisma` (with PostgreSQL production mirror in `prisma/schema.postgresql.prisma`):

- Identity & Access: `User`, `Session`, `AuditLog`
- Actors: `CustomerProfile`, `CourierProfile`, `MerchantProfile`, `MerchantTeamMember`, `Document`
- Geography: `Branch`, `DeliveryZone`, `SavedAddress`, `CourierLocation`
- Operations: `Delivery`, `DeliveryStop`, `DeliveryEvent`, `Incident`, `RouteCache`
- Commercial: `PricingRule`, `Payment`, `Refund`, `WalletTransaction`, `Invoice`, `ApiKey`, `WebhookEndpoint`
- Engagement: `Notification`, `Review`, `SupportTicket`, `ContactEnquiry`, `PlatformConfig`

---

## 6. External Services & Honest Readiness

| Capability | Built-In Local Default | Optional Production Upgrade (Env Var) |
| :--- | :--- | :--- |
| Database | SQLite (`prisma/dev.db`) | PostgreSQL (`DATABASE_URL`) |
| Map Tiles & 3D Buildings | MapLibre + OpenFreeMap + Carto + Esri | Mapbox (`NEXT_PUBLIC_MAPBOX_TOKEN`) |
| Routing & ETA | OSRM Public API + cached fallback | Self-hosted OSRM / Mapbox Directions |
| Geocoding | Nominatim + curated hub index | Mapbox / Google Geocoding |
| Real-Time Transport | Co-located Socket.IO server | Socket.IO + Redis Adapter (`REDIS_URL`) |
| Proof-of-Delivery Uploads | Local validated `/uploads` storage | S3 / MinIO (`S3_BUCKET`, `S3_ENDPOINT`) |
| Payments & Payouts | Simulated ledger + invoices | Razorpay / Stripe (`PAYMENT_PROVIDER_KEY`) |
