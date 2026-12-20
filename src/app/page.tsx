"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  Clock,
  Layers,
  MapPin,
  Package,
  Radio,
  Route,
  ShieldCheck,
  Truck,
  Zap,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { BrandLogo } from "@/components/BrandLogo";
import { DemoBadge, StatusBadge } from "@/components/StatusBadge";
import { getRealtimeSocket, type TelemetryEvent } from "@/components/useRealtimeSocket";
import type { MapBranch, MapCourier, MapDelivery, MapZone } from "@/components/LiveMap3D";

const LiveMap3D = dynamic(() => import("@/components/LiveMap3D"), {
  ssr: false,
  loading: () => (
    <div
      className="skeleton"
      style={{ height: 540, width: "100%", borderRadius: "var(--radius-lg)", display: "flex", alignItems: "center", justifyContent: "center" }}
    >
      <span style={{ color: "var(--text-secondary)", fontSize: "0.88rem" }}>Loading 3D Live Map Engine...</span>
    </div>
  ),
});

export default function HomePage() {
  const router = useRouter();
  const [trackCode, setTrackCode] = useState("DLM-1001");
  const [couriers, setCouriers] = useState<MapCourier[]>([]);
  const [deliveries, setDeliveries] = useState<MapDelivery[]>([]);
  const [zones, setZones] = useState<MapZone[]>([]);
  const [branches, setBranches] = useState<MapBranch[]>([]);
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(null);
  const [enquiryState, setEnquiryState] = useState<{ status: "idle" | "sending" | "sent" | "error"; msg: string }>({
    status: "idle",
    msg: "",
  });
  const [enquiry, setEnquiry] = useState({
    fullName: "",
    email: "",
    company: "",
    phone: "",
    monthlyVolume: "2,500 – 10,000",
    message: "",
  });

  useEffect(() => {
    fetch("/api/fleet/live?mode=demo")
      .then((r) => r.json())
      .then((data) => {
        setCouriers(data.couriers || []);
        setDeliveries(data.deliveries || []);
        setZones(data.zones || []);
        setBranches(data.branches || []);
      })
      .catch(() => {});

    const socket = getRealtimeSocket();
    socket.emit("subscribe:fleet");
    const onPos = (ev: TelemetryEvent) => {
      if (!ev.isDemo) return;
      setCouriers((prev) =>
        prev.map((c) =>
          c.id === ev.courierId
            ? { ...c, lat: ev.lat, lng: ev.lng, heading: ev.heading, speedKmh: ev.speedKmh, isStale: false }
            : c
        )
      );
      if (ev.deliveryId) {
        setDeliveries((prev) =>
          prev.map((d) =>
            d.id === ev.deliveryId
              ? { ...d, estimatedMins: ev.etaMins ?? d.estimatedMins, status: ev.status ?? d.status }
              : d
          )
        );
      }
    };
    socket.on("courier:position", onPos);
    return () => {
      socket.off("courier:position", onPos);
    };
  }, []);

  function handleTrackSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = trackCode.trim().toUpperCase();
    if (cleaned) router.push(`/track/${encodeURIComponent(cleaned)}`);
  }

  async function handleEnquirySubmit(e: React.FormEvent) {
    e.preventDefault();
    setEnquiryState({ status: "sending", msg: "" });
    try {
      const res = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(enquiry),
      });
      const data = await res.json();
      if (!res.ok) {
        setEnquiryState({ status: "error", msg: data.error || "Please check all required fields." });
        return;
      }
      setEnquiryState({ status: "sent", msg: "Enquiry received. Our enterprise logistics team will reach out shortly." });
      setEnquiry({ fullName: "", email: "", company: "", phone: "", monthlyVolume: "2,500 – 10,000", message: "" });
    } catch {
      setEnquiryState({ status: "error", msg: "Network error submitting enquiry." });
    }
  }

  return (
    <div style={{ background: "var(--bg-void)", minHeight: "100vh" }}>
      <TopNav />

      {/* 1. CINEMATIC HERO */}
      <section
        style={{
          position: "relative",
          minHeight: "84vh",
          display: "flex",
          alignItems: "center",
          overflow: "hidden",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: "url(/images/hero-city.jpg)",
            backgroundSize: "cover",
            backgroundPosition: "center",
            filter: "brightness(0.46) contrast(1.06)",
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(105deg, rgba(4,7,13,0.96) 0%, rgba(4,7,13,0.82) 48%, rgba(4,7,13,0.45) 100%)",
          }}
        />

        <div className="container" style={{ position: "relative", zIndex: 2, paddingTop: 72, paddingBottom: 72 }}>
          <div style={{ maxWidth: 680 }} className="animate-in">
            <h1
              style={{
                fontSize: "clamp(2.5rem, 5.6vw, 4.35rem)",
                fontWeight: 700,
                letterSpacing: "-0.035em",
                lineHeight: 1.04,
                marginBottom: 20,
              }}
            >
              Deliver beyond expectations.
            </h1>
            <p
              style={{
                fontSize: "clamp(1rem, 1.5vw, 1.18rem)",
                color: "#cbd5e1",
                lineHeight: 1.6,
                maxWidth: 580,
                marginBottom: 32,
              }}
            >
              One unified delivery, routing, and 3D fleet command platform built for enterprises, merchants, couriers, and customers — powered by real geographical maps and live WebSocket telemetry.
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 36 }}>
              <Link href="/dispatch" className="btn btn-primary btn-lg">
                Launch Command Centre <ArrowRight size={17} />
              </Link>
              <Link href="/register" className="btn btn-secondary btn-lg">
                Book or Partner With Us
              </Link>
            </div>

            {/* Inline Live Tracking Lookup */}
            <form
              onSubmit={handleTrackSubmit}
              className="glass-panel"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                padding: 8,
                maxWidth: 460,
                background: "rgba(8, 13, 24, 0.84)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 190, paddingLeft: 10 }}>
                <MapPin size={16} color="#22d3ee" />
                <input
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value)}
                  placeholder="Enter tracking code (e.g. DLM-1001)"
                  aria-label="Tracking code"
                  className="mono"
                  style={{
                    background: "transparent",
                    border: "none",
                    outline: "none",
                    fontSize: "0.88rem",
                    color: "var(--text-primary)",
                    width: "100%",
                  }}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm" style={{ height: 38 }}>
                Track live
              </button>
            </form>

            {/* Operational Snapshot Metrics */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 32,
                marginTop: 42,
                paddingTop: 28,
                borderTop: "1px solid rgba(148,163,184,0.16)",
              }}
            >
              {[
                { val: "6", label: "Interconnected Portals" },
                { val: "3D", label: "Real Vector & Satellite Maps" },
                { val: "99.4%", label: "On-Time SLA Target" },
                { val: "<2s", label: "Live Telemetry Sync" },
              ].map((s) => (
                <div key={s.label}>
                  <div className="tabular" style={{ fontFamily: "var(--font-display)", fontSize: "1.65rem", fontWeight: 700, color: "var(--text-primary)" }}>
                    {s.val}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. SIGNATURE LIVE 3D MAP SHOWCASE */}
      <section id="live-map" style={{ padding: "88px 0", background: "var(--bg-base)", borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="container">
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 20, marginBottom: 28 }}>
            <div style={{ maxWidth: 640 }}>
              <div style={{ marginBottom: 12 }}>
                <DemoBadge label="LIVE INTERACTIVE SHOWCASE · SIMULATED ROUTES" />
              </div>
              <h2 style={{ fontSize: "clamp(1.85rem, 3.2vw, 2.65rem)", marginBottom: 10 }}>
                Real geography. Live 3D command.
              </h2>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.98rem" }}>
                Toggle between Dark Ops, 3D Buildings, and real Satellite imagery. Tilt into 3D perspective, enable terrain elevation, inspect delivery zones, or click any moving courier to trace their road-snapped route.
              </p>
            </div>
            <Link href="/dispatch" className="btn btn-secondary">
              Open Full-Screen Dispatcher <ArrowRight size={15} />
            </Link>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 330px",
              gap: 18,
              alignItems: "stretch",
            }}
            className="map-showcase-grid"
          >
            <LiveMap3D
              couriers={couriers}
              deliveries={deliveries}
              zones={zones}
              branches={branches}
              selectedDeliveryId={selectedDeliveryId}
              onSelectDelivery={(d) => setSelectedDeliveryId(d.id)}
              height="560px"
              initialPitch={50}
              isDemo={true}
            />

            <div className="surface-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, maxHeight: 560, overflowY: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 10, borderBottom: "1px solid var(--border-subtle)" }}>
                <span style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: "0.92rem" }}>
                  Active Demo Shipments
                </span>
                <span className="badge badge-cyan tabular">{deliveries.length}</span>
              </div>

              {deliveries.slice(0, 7).map((d) => {
                const active = selectedDeliveryId === d.id;
                return (
                  <div
                    key={d.id}
                    onClick={() => setSelectedDeliveryId(d.id)}
                    style={{
                      padding: 12,
                      borderRadius: "var(--radius-md)",
                      border: `1px solid ${active ? "var(--accent-cyan)" : "var(--border-subtle)"}`,
                      background: active ? "rgba(6,182,212,0.08)" : "var(--bg-graphite)",
                      cursor: "pointer",
                      transition: "all 0.16s ease",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <span className="mono" style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--accent-cyan-bright)" }}>
                        {d.trackingCode}
                      </span>
                      <StatusBadge status={d.status} />
                    </div>
                    <div style={{ fontSize: "0.84rem", fontWeight: 500, marginBottom: 4 }}>{d.parcelTitle}</div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.74rem", color: "var(--text-secondary)" }}>
                      <span>{d.courierName || "Awaiting courier"}</span>
                      <span className="tabular">{d.estimatedMins ? `ETA ${d.estimatedMins}m` : ""}</span>
                    </div>
                    <Link
                      href={`/track/${d.trackingCode}`}
                      prefetch={false}
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: "0.73rem", color: "var(--accent-cyan-bright)", marginTop: 8 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      Open tracking page <ArrowRight size={11} />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. PLATFORM SHOWCASE */}
      <section id="platform" style={{ padding: "88px 0", borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="container">
          <div style={{ maxWidth: 620, marginBottom: 48 }}>
            <h2 style={{ fontSize: "clamp(1.85rem, 3vw, 2.5rem)", marginBottom: 12 }}>
              Engineered for serious logistics operations.
            </h2>
            <p style={{ color: "var(--text-secondary)" }}>
              No disconnected tools or stitched-together spreadsheets. Every booking, courier ping, invoice, and dispatch decision flows through one transactional backend.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20, marginBottom: 48 }}>
            {[
              { Icon: Route, title: "Road-Snapped Routing", desc: "Real street routing via OSRM & optional Mapbox Directions calculates true distance, ETA, and alternative paths." },
              { Icon: Radio, title: "Live WebSocket Telemetry", desc: "Authenticated courier GPS updates with throttling, stale detection, accuracy telemetry, and room-based subscriptions." },
              { Icon: Zap, title: "Intelligent Auto-Dispatch", desc: "Multi-factor scoring matches the closest verified courier based on vehicle capacity, active load, rating, and fresh GPS." },
              { Icon: ShieldCheck, title: "OTP, QR & POD Security", desc: "Server-verified pickup and delivery OTPs, generated QR codes, proof-of-delivery capture, and immutable audit logs." },
              { Icon: Layers, title: "Geofences & Dynamic Pricing", desc: "GeoJSON delivery zones drive automatic SLA windows, surge multipliers, weight tiers, and commission splits." },
              { Icon: Clock, title: "Multi-Portal RBAC", desc: "Strict server-side role enforcement across Customer, Courier, Merchant, Dispatcher, Admin, and Super-Admin." },
            ].map(({ Icon, title, desc }) => (
              <div key={title} className="surface-card surface-card-interactive" style={{ padding: 24 }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, background: "var(--accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--accent-cyan-bright)", marginBottom: 16 }}>
                  <Icon size={20} />
                </div>
                <h3 style={{ fontSize: "1.08rem", marginBottom: 8 }}>{title}</h3>
                <p style={{ fontSize: "0.88rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>{desc}</p>
              </div>
            ))}
          </div>

          {/* Editorial Image Split */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 24 }}>
            <div className="surface-card" style={{ overflow: "hidden" }}>
              <img src="/images/fleet-ev.jpg" alt="DELIVERME electric cargo fleet" style={{ width: "100%", height: 260, objectFit: "cover", display: "block" }} />
              <div style={{ padding: 24 }}>
                <h3 style={{ fontSize: "1.2rem", marginBottom: 8 }}>EV-Ready Mixed Fleet Support</h3>
                <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  Dispatch bikes, EV scooters, electric vans, and cargo trucks from a single console with automatic vehicle-capacity matching.
                </p>
              </div>
            </div>
            <div className="surface-card" style={{ overflow: "hidden" }}>
              <img src="/images/hub-ops.jpg" alt="DELIVERME urban micro-fulfillment hub" style={{ width: "100%", height: 260, objectFit: "cover", display: "block" }} />
              <div style={{ padding: 24 }}>
                <h3 style={{ fontSize: "1.2rem", marginBottom: 8 }}>Multi-Branch Micro-Fulfillment</h3>
                <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  Monitor branch throughput, zone surge multipliers, courier utilization, and SLA compliance across every city hub in real time.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. ECOSYSTEM PORTALS */}
      <section id="solutions" style={{ padding: "88px 0", background: "var(--bg-base)", borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="container">
          <div style={{ maxWidth: 620, marginBottom: 40 }}>
            <h2 style={{ fontSize: "clamp(1.85rem, 3vw, 2.5rem)", marginBottom: 12 }}>
              Six portals. One platform.
            </h2>
            <p style={{ color: "var(--text-secondary)" }}>
              Explore every interconnected workspace with dedicated role-based access and clearly marked demonstration credentials.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
            {[
              { href: "/customer", Icon: Package, title: "Customer Portal", desc: "Book deliveries on the map, estimate fares live, save addresses, track shipments, rate couriers, and download receipts." },
              { href: "/courier", Icon: Truck, title: "Delivery Partner", desc: "Accept jobs, publish real device GPS, scan QR/OTP codes, log proof-of-delivery, track earnings, and trigger SOS." },
              { href: "/merchant", Icon: Building2, title: "Merchant Portal", desc: "Bulk CSV shipment creation, invoices, team management, API keys, webhooks, and SLA analytics." },
              { href: "/dispatch", Icon: Radio, title: "Dispatcher Centre", desc: "Full-screen 3D fleet map, auto-dispatch scoring, manual reassignment, heatmaps, zones, and incident control." },
              { href: "/admin", Icon: ShieldCheck, title: "Admin Dashboard", desc: "Verify courier KYC, approve merchants, tune live pricing rules, manage branches, refunds, tickets, and enquiries." },
              { href: "/super-admin", Icon: Layers, title: "Super-Admin", desc: "Global revenue margins, role management, immutable audit logs, system health, and platform configuration." },
            ].map(({ href, Icon, title, desc }) => (
              <Link key={href} href={href} className="surface-card surface-card-interactive" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <Icon size={20} color="#22d3ee" />
                  <ArrowRight size={15} color="#64748b" />
                </div>
                <h3 style={{ fontSize: "1.05rem" }}>{title}</h3>
                <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>{desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 5. PRICING PLANS */}
      <section id="pricing" style={{ padding: "88px 0", borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="container">
          <div style={{ textAlign: "center", maxWidth: 600, margin: "0 auto 48px" }}>
            <h2 style={{ fontSize: "clamp(1.85rem, 3vw, 2.5rem)", marginBottom: 12 }}>Transparent logistics pricing.</h2>
            <p style={{ color: "var(--text-secondary)" }}>
              Start with instant pay-per-delivery or unlock enterprise volume routing and dedicated API integrations.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20 }}>
            {[
              {
                name: "On-Demand",
                price: "₹49",
                unit: "base fare + ₹13/km",
                desc: "Ideal for individuals and occasional urgent city parcels.",
                features: ["Live 3D shipment tracking", "OTP pickup & delivery security", "Instant fare calculator", "Digital receipts & wallet"],
                featured: false,
              },
              {
                name: "Growth Merchant",
                price: "₹14,900",
                unit: "/ month · up to 2,500 orders",
                desc: "Built for D2C brands, pharmacies, and multi-store retailers.",
                features: ["Bulk CSV shipment uploads", "Merchant API keys & webhooks", "Automated monthly invoicing", "Priority courier dispatch"],
                featured: true,
              },
              {
                name: "Enterprise Fleet",
                price: "Custom",
                unit: "dedicated hubs & SLA",
                desc: "For regional networks requiring full command-centre control.",
                features: ["Dedicated branches & zones", "Custom pricing & commissions", "Role-based admin governance", "PostgreSQL / S3 / Redis scale"],
                featured: false,
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className="surface-card"
                style={{
                  padding: 28,
                  borderColor: plan.featured ? "var(--accent-cyan)" : "var(--border-subtle)",
                  background: plan.featured ? "linear-gradient(180deg, rgba(6,182,212,0.08) 0%, var(--bg-elevated) 40%)" : "var(--bg-elevated)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 16,
                }}
              >
                <div>
                  <div style={{ fontSize: "0.78rem", textTransform: "uppercase", letterSpacing: "0.06em", color: plan.featured ? "var(--accent-cyan-bright)" : "var(--text-muted)", fontWeight: 600 }}>
                    {plan.name}
                  </div>
                  <div className="tabular" style={{ fontFamily: "var(--font-display)", fontSize: "2.15rem", fontWeight: 700, marginTop: 8 }}>
                    {plan.price}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{plan.unit}</div>
                </div>
                <p style={{ fontSize: "0.88rem", color: "var(--text-secondary)" }}>{plan.desc}</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
                  {plan.features.map((f) => (
                    <div key={f} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.85rem" }}>
                      <Check size={15} color="#22d3ee" />
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
                <Link href={plan.name === "Enterprise Fleet" ? "#contact" : "/register"} className={`btn ${plan.featured ? "btn-primary" : "btn-secondary"}`} style={{ width: "100%" }}>
                  {plan.name === "Enterprise Fleet" ? "Contact sales" : "Get started"}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. CONTACT / BUSINESS ENQUIRY */}
      <section id="contact" style={{ padding: "88px 0", background: "var(--bg-base)" }}>
        <div className="container">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 40, alignItems: "start" }}>
            <div>
              <h2 style={{ fontSize: "clamp(1.85rem, 3vw, 2.5rem)", marginBottom: 14 }}>
                Ready to deploy DELIVERME for your fleet?
              </h2>
              <p style={{ color: "var(--text-secondary)", marginBottom: 24, lineHeight: 1.65 }}>
                Every enquiry submitted here persists directly to the platform database and routes straight into the Admin operations inbox.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 14, fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                <div><strong style={{ color: "var(--text-primary)" }}>Demo Command Centre:</strong> Live 24/7 with simulated routes</div>
                <div><strong style={{ color: "var(--text-primary)" }}>Operations Desk:</strong> ops@deliverme.platform</div>
                <div><strong style={{ color: "var(--text-primary)" }}>Flagship Hub:</strong> MG Road Metro Plaza, Bengaluru</div>
              </div>
            </div>

            <form onSubmit={handleEnquirySubmit} className="surface-card" style={{ padding: 28, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="field">
                  <label htmlFor="enq-name">Full name</label>
                  <input id="enq-name" className="input" required value={enquiry.fullName} onChange={(e) => setEnquiry({ ...enquiry, fullName: e.target.value })} placeholder="Aarav Mehta" />
                </div>
                <div className="field">
                  <label htmlFor="enq-email">Work email</label>
                  <input id="enq-email" className="input" type="email" required value={enquiry.email} onChange={(e) => setEnquiry({ ...enquiry, email: e.target.value })} placeholder="aarav@company.com" />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="field">
                  <label htmlFor="enq-company">Company</label>
                  <input id="enq-company" className="input" value={enquiry.company} onChange={(e) => setEnquiry({ ...enquiry, company: e.target.value })} placeholder="Company Pvt Ltd" />
                </div>
                <div className="field">
                  <label htmlFor="enq-vol">Monthly volume</label>
                  <select id="enq-vol" className="select" value={enquiry.monthlyVolume} onChange={(e) => setEnquiry({ ...enquiry, monthlyVolume: e.target.value })}>
                    <option>Under 500</option>
                    <option>500 – 2,500</option>
                    <option>2,500 – 10,000</option>
                    <option>10,000+</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="enq-msg">Tell us about your delivery operations</label>
                <textarea id="enq-msg" className="textarea" rows={4} required minLength={10} value={enquiry.message} onChange={(e) => setEnquiry({ ...enquiry, message: e.target.value })} placeholder="Cities, vehicle types, integration needs..." />
              </div>
              <button type="submit" className="btn btn-primary" disabled={enquiryState.status === "sending"}>
                {enquiryState.status === "sending" ? "Submitting..." : "Submit business enquiry"}
              </button>
              {enquiryState.msg && (
                <div style={{ fontSize: "0.84rem", color: enquiryState.status === "sent" ? "#34d399" : "#f87171" }}>
                  {enquiryState.msg}
                </div>
              )}
            </form>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer style={{ borderTop: "1px solid var(--border-subtle)", padding: "36px 0", background: "var(--bg-void)" }}>
        <div className="container" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
          <BrandLogo size="sm" />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20, fontSize: "0.82rem", color: "var(--text-muted)" }}>
            <Link href="/dispatch">Command Centre</Link>
            <Link href="/customer">Customer</Link>
            <Link href="/courier">Courier</Link>
            <Link href="/merchant">Merchant</Link>
            <Link href="/admin">Admin</Link>
            <Link href="/super-admin">Super-Admin</Link>
          </div>
          <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
            © 2026 DELIVERME · Deliver Beyond Expectations.
          </div>
        </div>
      </footer>

      <style jsx>{`
        @media (max-width: 960px) {
          .map-showcase-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
