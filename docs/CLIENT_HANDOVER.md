# DELIVERME — Client Handover & Presentation Guide

## Demo Credentials (Isolated `isDemo: true` Accounts)

Password for all demo accounts: **`Demo@2026!`**

| Portal | Route | Email | Key Capabilities |
| :--- | :--- | :--- | :--- |
| Public Website | `/` | *(public)* | Hero, live 3D map showcase, tracking lookup, enquiry form |
| Live Tracking | `/track/DLM-1001` | *(public)* | Real-time route, moving courier, ETA, status timeline |
| Dispatcher Centre | `/dispatch` | `dispatch@deliverme.demo` | Full-screen 3D map, simulator controls, auto-dispatch, SOS alerts |
| Customer Portal | `/customer` | `customer@deliverme.demo` | Map pin booking, live fare estimate, wallet, receipts, tickets |
| Delivery Partner | `/courier` | `courier@deliverme.demo` | Real device GPS publisher, accept jobs, OTP/QR verify (`4829`), SOS |
| Merchant Portal | `/merchant` | `merchant@deliverme.demo` | Bulk CSV creation, invoices, API keys, webhooks, team mgmt |
| Admin Dashboard | `/admin` | `admin@deliverme.demo` | Courier KYC queue, merchant approvals, pricing & zone surge, CSV export |
| Super-Admin | `/super-admin` | `superadmin@deliverme.demo` | Revenue chart, RBAC role manager, audit logs, system health, JSON export |

## Honest External Service Status

- **Working out of the box (no keys needed):** SQLite relational database via Prisma, MapLibre GL JS 3D vector maps (`Dark Ops`, `3D Buildings`, `Satellite`, `Terrain`), OSRM street routing (with geometric fallback), Nominatim geocoding (with curated Bengaluru landmarks fallback), Socket.IO real-time hub, bcryptjs auth + RBAC, QR code generation, PWA shell.
- **Requires credentials for live production scale:** Mapbox GL token (optional), PostgreSQL production host, Redis (for multi-node Socket.IO scaling), S3/MinIO (for persistent proof-of-delivery photo uploads), Payment Gateway (Razorpay/Stripe for real card/UPI charges).
- **Mobile Background GPS Note:** Browser Geolocation API tracks accurately while the partner app is open in the foreground and OS permissions are granted. Continuous background OS tracking requires a native wrapper (e.g., Capacitor/React Native).
