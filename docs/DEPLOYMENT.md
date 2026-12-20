# DELIVERME — Deployment & Production Operations Guide

## 1. Local Quickstart (Zero External Keys Required)

```bash
npm install
cp .env.example .env
# Generate a strong SESSION_SECRET inside .env
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
npm run dev
```

Open `http://localhost:3000`. The unified `server.mjs` serves Next.js App Router, REST APIs, Socket.IO (`/api/socket`), and the isolated Demo Simulation Engine on a single port.

---

## 2. Production Stack (PostgreSQL / PostGIS + Redis + MinIO S3)

Start backing services via Docker Compose:

```bash
docker compose up -d postgres redis minio
```

Switch Prisma provider to PostgreSQL:
```bash
sed 's/provider = "sqlite"/provider = "postgresql"/' prisma/schema.prisma > prisma/schema.pg.prisma
npx prisma db push --schema=prisma/schema.pg.prisma
```

Update `.env`:
- `DATABASE_URL="postgresql://deliverme:<password>@<host>:5432/deliverme?schema=public"`
- `SESSION_SECRET="<64-char random hex>"`
- `NEXT_PUBLIC_MAPBOX_TOKEN="<optional Mapbox token for Mapbox tiles & directions>"`
- `REDIS_URL="redis://<host>:6379"`
- `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
- `DEMO_MODE_ENABLED="false"` (in live customer environments!)

Build & launch production server:
```bash
npm run build
npm run start
```

---

## 3. Verification & Quality Gates

```bash
npm run test     # Vitest unit suite (geo, pricing, dispatch, auth)
npm run build    # Full Next.js production compile + typecheck
```
