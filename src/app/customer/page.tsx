"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import {
  Bookmark,
  ExternalLink,
  HelpCircle,
  LayoutDashboard,
  Package,
  Plus,
  Receipt,
  Star,
  Wallet,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { AuthGate } from "@/components/AuthGate";
import { StatusBadge } from "@/components/StatusBadge";
import { useSocketStatus } from "@/components/useRealtimeSocket";
import { BENGALURU_LANDMARKS, formatCurrency } from "@/lib/geo";

const LiveMap3D = dynamic(() => import("@/components/LiveMap3D"), {
  ssr: false,
  loading: () => <div className="skeleton" style={{ height: 340 }} />,
});

interface DeliveryItem {
  id: string;
  trackingCode: string;
  status: string;
  serviceType: string;
  parcelTitle: string;
  pickupAddress: string;
  dropoffAddress: string;
  distanceKm: number;
  estimatedMins: number;
  totalPrice: number;
  deliveryOtp?: string;
  pickupOtp?: string;
  createdAt: string;
  courier?: { user: { fullName: string; phone: string | null } } | null;
  review?: { rating: number; comment: string | null } | null;
}

export default function CustomerPortalPage() {
  const connected = useSocketStatus();
  const [auth, setAuth] = useState<{ loaded: boolean; user: { id: string; fullName: string; email: string; role: string; isDemo: boolean } | null; profile: { walletBalance: number; loyaltyPoints: number } | null }>({
    loaded: false,
    user: null,
    profile: null,
  });
  const [tab, setTab] = useState("overview");
  const [deliveries, setDeliveries] = useState<DeliveryItem[]>([]);
  const [addresses, setAddresses] = useState<{ id: string; label: string; address: string; lat: number; lng: number }[]>([]);
  const [walletTxns, setWalletTxns] = useState<{ id: string; type: string; amount: number; description: string; createdAt: string }[]>([]);
  const [tickets, setTickets] = useState<{ id: string; ticketNo: string; subject: string; status: string; reply: string | null }[]>([]);

  // Booking form state
  const [pickMode, setPickMode] = useState<"pickup" | "dropoff">("pickup");
  const [book, setBook] = useState({
    pickupAddress: BENGALURU_LANDMARKS[0].address,
    pickupContactName: "Aarav Sharma",
    pickupPhone: "+91 98450 11223",
    pickupLat: BENGALURU_LANDMARKS[0].lat,
    pickupLng: BENGALURU_LANDMARKS[0].lng,
    dropoffAddress: BENGALURU_LANDMARKS[1].address,
    dropoffContactName: "Priya Kapoor",
    dropoffPhone: "+91 98450 55443",
    dropoffLat: BENGALURU_LANDMARKS[1].lat,
    dropoffLng: BENGALURU_LANDMARKS[1].lng,
    parcelTitle: "",
    parcelCategory: "ELECTRONICS",
    serviceType: "EXPRESS",
    vehicleRequired: "BIKE",
    weightKg: 1.5,
    instructions: "",
    paymentMethod: "WALLET",
  });
  const [estimate, setEstimate] = useState<{ distanceKm: number; estimatedMins: number; totalPrice: number; basePrice: number; distanceCharge: number; surgeCharge: number; platformFee: number } | null>(null);
  const [bookMsg, setBookMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [booking, setBooking] = useState(false);

  // Saved address form
  const [newAddr, setNewAddr] = useState({ label: "Warehouse", address: "", lat: 12.9716, lng: 77.5946 });
  // Support ticket form
  const [newTicket, setNewTicket] = useState({ subject: "", message: "" });
  // Receipt modal
  const [receipt, setReceipt] = useState<DeliveryItem | null>(null);
  // Review state
  const [reviewText, setReviewText] = useState<Record<string, { rating: number; comment: string }>>({});

  const loadData = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    const me = await meRes.json();
    if (!me.user) {
      setAuth({ loaded: true, user: null, profile: null });
      return;
    }
    setAuth({ loaded: true, user: me.user, profile: me.profiles?.customerProfile ?? null });

    const [delRes, addrRes] = await Promise.all([
      fetch("/api/deliveries"),
      fetch("/api/customer/addresses"),
    ]);
    if (delRes.ok) {
      const d = await delRes.json();
      setDeliveries(d.deliveries || []);
    }
    if (addrRes.ok) {
      const a = await addrRes.json();
      setAddresses(a.addresses || []);
      setWalletTxns(a.walletTxns || []);
      setTickets(a.tickets || []);
      if (a.profile) setAuth((prev) => ({ ...prev, profile: a.profile }));
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  // Live fare estimation when coords/weight/tier change
  useEffect(() => {
    if (tab !== "book") return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/pricing/estimate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pickupLat: book.pickupLat,
            pickupLng: book.pickupLng,
            dropoffLat: book.dropoffLat,
            dropoffLng: book.dropoffLng,
            weightKg: Number(book.weightKg),
            serviceType: book.serviceType,
            vehicleType: book.vehicleRequired,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setEstimate({
            distanceKm: data.route.distanceKm,
            estimatedMins: data.pricing.estimatedMins,
            totalPrice: data.pricing.totalPrice,
            basePrice: data.pricing.basePrice,
            distanceCharge: data.pricing.distanceCharge,
            surgeCharge: data.pricing.surgeCharge,
            platformFee: data.pricing.platformFee,
          });
        }
      } catch {
        // ignore
      }
    }, 300);
    return () => clearTimeout(t);
  }, [tab, book.pickupLat, book.pickupLng, book.dropoffLat, book.dropoffLng, book.weightKg, book.serviceType, book.vehicleRequired]);

  if (!auth.loaded) return <div style={{ padding: 48, color: "var(--text-secondary)" }}>Loading Customer Portal...</div>;
  if (!auth.user || !["CUSTOMER", "ADMIN", "SUPER_ADMIN"].includes(auth.user.role)) {
    return (
      <AuthGate
        portalTitle="Customer Portal"
        demoEmail="customer@deliverme.demo"
        requiredRoles={["CUSTOMER"]}
        currentRole={auth.user?.role}
      />
    );
  }

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    setBooking(true);
    setBookMsg(null);
    try {
      const res = await fetch("/api/deliveries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...book, weightKg: Number(book.weightKg) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBookMsg({ ok: false, text: data.error || "Could not create delivery" });
        return;
      }
      setBookMsg({ ok: true, text: `Booked ${data.delivery.trackingCode}! Delivery OTP: ${data.delivery.deliveryOtp}` });
      setBook((prev) => ({ ...prev, parcelTitle: "", instructions: "" }));
      await loadData();
    } finally {
      setBooking(false);
    }
  }

  async function handleCancel(id: string) {
    await fetch(`/api/deliveries/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CANCEL", reason: "Cancelled from customer portal" }),
    });
    await loadData();
  }

  async function handleTopup() {
    await fetch("/api/customer/addresses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "TOPUP", amount: 1000 }),
    });
    await loadData();
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/customer/addresses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newAddr),
    });
    if (res.ok) {
      setNewAddr({ label: "Home", address: "", lat: 12.9716, lng: 77.5946 });
      await loadData();
    }
  }

  async function handleTicket(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newTicket),
    });
    if (res.ok) {
      setNewTicket({ subject: "", message: "" });
      await loadData();
    }
  }

  async function handleReview(deliveryId: string) {
    const rev = reviewText[deliveryId] || { rating: 5, comment: "" };
    await fetch(`/api/deliveries/${deliveryId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REVIEW", rating: rev.rating, comment: rev.comment }),
    });
    await loadData();
  }

  const activeCount = deliveries.filter((d) => ["PENDING", "ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(d.status)).length;
  const totalSpent = deliveries.reduce((s, d) => s + (d.status !== "CANCELLED" ? d.totalPrice : 0), 0);

  return (
    <PortalShell
      portalName="Customer Portal"
      portalSubtitle="Book, track & manage shipments"
      user={auth.user}
      connected={connected}
      activeTab={tab}
      onTabChange={setTab}
      navItems={[
        { id: "overview", label: "Overview", icon: <LayoutDashboard size={16} /> },
        { id: "book", label: "Book Delivery", icon: <Plus size={16} /> },
        { id: "orders", label: "My Orders", icon: <Package size={16} />, badge: activeCount },
        { id: "addresses", label: "Saved Addresses", icon: <Bookmark size={16} /> },
        { id: "wallet", label: "Wallet & Receipts", icon: <Wallet size={16} /> },
        { id: "support", label: "Support Tickets", icon: <HelpCircle size={16} /> },
      ]}
      headerRight={
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab("book")}>
          <Plus size={14} /> New Delivery
        </button>
      }
    >
      {tab === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Active Shipments</div>
              <div className="kpi-value" style={{ color: "var(--accent-cyan-bright)" }}>{activeCount}</div>
              <div className="kpi-sub">Tracked live on 3D map</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Bookings</div>
              <div className="kpi-value">{deliveries.length}</div>
              <div className="kpi-sub">Across all service tiers</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Wallet Balance</div>
              <div className="kpi-value">{formatCurrency(auth.profile?.walletBalance ?? 0)}</div>
              <div className="kpi-sub">{auth.profile?.loyaltyPoints ?? 0} loyalty pts</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Lifetime Spend</div>
              <div className="kpi-value">{formatCurrency(totalSpent)}</div>
              <div className="kpi-sub">Instant digital receipts</div>
            </div>
          </div>

          <div className="surface-card" style={{ padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h2 style={{ fontSize: "1.05rem" }}>Recent Shipments</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab("orders")}>View all</button>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Code</th><th>Parcel</th><th>Status</th><th>OTP</th><th>Fare</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {deliveries.slice(0, 6).map((d) => (
                    <tr key={d.id}>
                      <td className="mono" style={{ color: "var(--accent-cyan-bright)", fontWeight: 600 }}>{d.trackingCode}</td>
                      <td>{d.parcelTitle}</td>
                      <td><StatusBadge status={d.status} /></td>
                      <td className="mono">{d.deliveryOtp || "—"}</td>
                      <td className="tabular">{formatCurrency(d.totalPrice)}</td>
                      <td>
                        <Link href={`/track/${d.trackingCode}`} className="btn btn-secondary btn-sm">
                          Track <ExternalLink size={12} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "book" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }} className="book-grid">
          <form onSubmit={handleBook} className="surface-card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 style={{ fontSize: "1.15rem" }}>Create New Delivery</h2>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="field">
                <label>Pickup Preset</label>
                <select
                  className="select"
                  onChange={(e) => {
                    const lm = BENGALURU_LANDMARKS.find((l) => l.name === e.target.value);
                    if (lm) setBook((p) => ({ ...p, pickupAddress: lm.address, pickupLat: lm.lat, pickupLng: lm.lng }));
                  }}
                >
                  {BENGALURU_LANDMARKS.map((l) => <option key={l.name} value={l.name}>{l.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Dropoff Preset</label>
                <select
                  className="select"
                  defaultValue={BENGALURU_LANDMARKS[1].name}
                  onChange={(e) => {
                    const lm = BENGALURU_LANDMARKS.find((l) => l.name === e.target.value);
                    if (lm) setBook((p) => ({ ...p, dropoffAddress: lm.address, dropoffLat: lm.lat, dropoffLng: lm.lng }));
                  }}
                >
                  {BENGALURU_LANDMARKS.map((l) => <option key={l.name} value={l.name}>{l.name}</option>)}
                </select>
              </div>
            </div>

            <div className="field">
              <label>Parcel title</label>
              <input className="input" required value={book.parcelTitle} onChange={(e) => setBook({ ...book, parcelTitle: e.target.value })} placeholder="e.g. MacBook Charger & Documents" />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <div className="field">
                <label>Service Tier</label>
                <select className="select" value={book.serviceType} onChange={(e) => setBook({ ...book, serviceType: e.target.value })}>
                  <option value="INSTANT">Instant</option>
                  <option value="EXPRESS">Express</option>
                  <option value="SAME_DAY">Same-Day</option>
                  <option value="SCHEDULED">Scheduled</option>
                </select>
              </div>
              <div className="field">
                <label>Vehicle</label>
                <select className="select" value={book.vehicleRequired} onChange={(e) => setBook({ ...book, vehicleRequired: e.target.value })}>
                  <option value="BIKE">Bike</option>
                  <option value="EV_SCOOTER">EV Scooter</option>
                  <option value="EV_VAN">EV Van</option>
                  <option value="CARGO_TRUCK">Cargo Truck</option>
                </select>
              </div>
              <div className="field">
                <label>Weight (kg)</label>
                <input className="input" type="number" step="0.5" min="0.5" max="1000" value={book.weightKg} onChange={(e) => setBook({ ...book, weightKg: Number(e.target.value) })} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="field">
                <label>Category</label>
                <select className="select" value={book.parcelCategory} onChange={(e) => setBook({ ...book, parcelCategory: e.target.value })}>
                  <option value="GENERAL">General</option>
                  <option value="ELECTRONICS">Electronics</option>
                  <option value="DOCUMENT">Document</option>
                  <option value="FASHION">Fashion</option>
                  <option value="PHARMA">Pharma</option>
                  <option value="FRAGILE">Fragile</option>
                </select>
              </div>
              <div className="field">
                <label>Payment Method</label>
                <select className="select" value={book.paymentMethod} onChange={(e) => setBook({ ...book, paymentMethod: e.target.value })}>
                  <option value="WALLET">Wallet ({formatCurrency(auth.profile?.walletBalance ?? 0)})</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                  <option value="COD">Cash on Delivery</option>
                </select>
              </div>
            </div>

            {estimate && (
              <div style={{ background: "var(--bg-graphite)", border: "1px solid var(--border-cyan)", borderRadius: "var(--radius-md)", padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", marginBottom: 4 }}>
                  <span style={{ color: "var(--text-secondary)" }}>Route distance / ETA</span>
                  <span className="tabular">{estimate.distanceKm} km · ~{estimate.estimatedMins} min</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--text-secondary)", marginBottom: 6 }}>
                  <span>Base ₹{estimate.basePrice} + Dist ₹{estimate.distanceCharge} + Fee ₹{estimate.platformFee}</span>
                  {estimate.surgeCharge > 0 && <span style={{ color: "#fbbf24" }}>Surge +₹{estimate.surgeCharge}</span>}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: "1px solid var(--border-subtle)" }}>
                  <span style={{ fontWeight: 600 }}>Estimated Total</span>
                  <span className="tabular" style={{ fontFamily: "var(--font-display)", fontSize: "1.35rem", fontWeight: 700, color: "var(--accent-cyan-bright)" }}>
                    {formatCurrency(estimate.totalPrice)}
                  </span>
                </div>
              </div>
            )}

            {bookMsg && (
              <div style={{ fontSize: "0.84rem", color: bookMsg.ok ? "#34d399" : "#f87171" }}>{bookMsg.text}</div>
            )}

            <button type="submit" className="btn btn-primary" disabled={booking}>
              {booking ? "Confirming booking..." : "Confirm & Book Delivery"}
            </button>
          </form>

          <div className="surface-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.86rem", fontWeight: 600 }}>Click map to pin coordinates</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className={`btn btn-sm ${pickMode === "pickup" ? "btn-primary" : "btn-secondary"}`} onClick={() => setPickMode("pickup")}>Pin Pickup</button>
                <button type="button" className={`btn btn-sm ${pickMode === "dropoff" ? "btn-primary" : "btn-secondary"}`} onClick={() => setPickMode("dropoff")}>Pin Dropoff</button>
              </div>
            </div>
            <LiveMap3D
              height="440px"
              showCitySwitcher={false}
              showSearch={true}
              initialPitch={35}
              customMarkers={[
                { lat: book.pickupLat, lng: book.pickupLng, label: "PICKUP", color: "#10b981" },
                { lat: book.dropoffLat, lng: book.dropoffLng, label: "DROPOFF", color: "#22d3ee" },
              ]}
              onMapClick={({ lat, lng }) => {
                if (pickMode === "pickup") {
                  setBook((p) => ({ ...p, pickupLat: lat, pickupLng: lng, pickupAddress: `Pinned Pickup (${lat.toFixed(4)}, ${lng.toFixed(4)})` }));
                } else {
                  setBook((p) => ({ ...p, dropoffLat: lat, dropoffLng: lng, dropoffAddress: `Pinned Dropoff (${lat.toFixed(4)}, ${lng.toFixed(4)})` }));
                }
              }}
            />
          </div>
          <style jsx>{`@media (max-width: 960px) { .book-grid { grid-template-columns: 1fr !important; } }`}</style>
        </div>
      )}

      {tab === "orders" && (
        <div className="surface-card" style={{ padding: 20 }}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Tracking</th><th>Parcel</th><th>Status</th><th>Courier</th><th>OTP</th><th>Fare</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="mono" style={{ color: "var(--accent-cyan-bright)", fontWeight: 600 }}>{d.trackingCode}</td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{d.parcelTitle}</div>
                      <div style={{ fontSize: "0.73rem", color: "var(--text-muted)" }}>{d.distanceKm} km · {d.serviceType}</div>
                    </td>
                    <td><StatusBadge status={d.status} /></td>
                    <td>{d.courier?.user.fullName || "Unassigned"}</td>
                    <td className="mono">{d.deliveryOtp || "—"}</td>
                    <td className="tabular">{formatCurrency(d.totalPrice)}</td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <Link href={`/track/${d.trackingCode}`} className="btn btn-secondary btn-sm">Track</Link>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceipt(d)}><Receipt size={13} /></button>
                        {["PENDING", "ASSIGNED"].includes(d.status) && (
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => handleCancel(d.id)}>Cancel</button>
                        )}
                      </div>
                      {d.status === "DELIVERED" && !d.review && (
                        <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
                          <input
                            className="input"
                            style={{ padding: "4px 6px", fontSize: "0.72rem", width: 110 }}
                            placeholder="Rate courier..."
                            value={reviewText[d.id]?.comment || ""}
                            onChange={(e) => setReviewText((p) => ({ ...p, [d.id]: { rating: 5, comment: e.target.value } }))}
                          />
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => handleReview(d.id)}>
                            <Star size={11} /> 5★
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "addresses" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 20 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {addresses.map((a) => (
              <div key={a.id} className="surface-card" style={{ padding: 16 }}>
                <div style={{ fontWeight: 600 }}>{a.label}</div>
                <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>{a.address}</div>
                <div className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: 4 }}>{a.lat.toFixed(4)}, {a.lng.toFixed(4)}</div>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddAddress} className="surface-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12, height: "fit-content" }}>
            <h3 style={{ fontSize: "1rem" }}>Add Saved Address</h3>
            <div className="field"><label>Label</label><input className="input" required value={newAddr.label} onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })} /></div>
            <div className="field"><label>Full Address</label><input className="input" required value={newAddr.address} onChange={(e) => setNewAddr({ ...newAddr, address: e.target.value })} /></div>
            <button type="submit" className="btn btn-primary btn-sm">Save Address</button>
          </form>
        </div>
      )}

      {tab === "wallet" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="surface-card" style={{ padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
            <div>
              <div className="kpi-label">Available Wallet Balance</div>
              <div className="kpi-value" style={{ color: "var(--accent-cyan-bright)" }}>{formatCurrency(auth.profile?.walletBalance ?? 0)}</div>
              <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>Simulated demo wallet ledger</div>
            </div>
            <button type="button" className="btn btn-primary" onClick={handleTopup}>+ Add ₹1,000 Demo Credit</button>
          </div>
          <div className="surface-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: "1rem", marginBottom: 12 }}>Transactions</h3>
            <table className="data-table">
              <thead><tr><th>Type</th><th>Description</th><th>Amount</th><th>Date</th></tr></thead>
              <tbody>
                {walletTxns.map((t) => (
                  <tr key={t.id}>
                    <td><StatusBadge status={t.type === "DEBIT" ? "PENDING" : "PAID"} /></td>
                    <td>{t.description}</td>
                    <td className="tabular" style={{ color: t.amount >= 0 ? "#34d399" : "#f87171" }}>{formatCurrency(t.amount)}</td>
                    <td style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}>{new Date(t.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "support" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 360px", gap: 20 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {tickets.map((t) => (
              <div key={t.id} className="surface-card" style={{ padding: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <span className="mono" style={{ color: "var(--accent-cyan-bright)", fontSize: "0.8rem" }}>{t.ticketNo}</span>
                  <StatusBadge status={t.status} />
                </div>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>{t.subject}</div>
                {t.reply && <div style={{ fontSize: "0.82rem", color: "#34d399", marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--border-subtle)" }}>Ops Reply: {t.reply}</div>}
              </div>
            ))}
          </div>
          <form onSubmit={handleTicket} className="surface-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12, height: "fit-content" }}>
            <h3 style={{ fontSize: "1rem" }}>Open Support Ticket</h3>
            <div className="field"><label>Subject</label><input className="input" required value={newTicket.subject} onChange={(e) => setNewTicket({ ...newTicket, subject: e.target.value })} /></div>
            <div className="field"><label>Message</label><textarea className="textarea" rows={4} required value={newTicket.message} onChange={(e) => setNewTicket({ ...newTicket, message: e.target.value })} /></div>
            <button type="submit" className="btn btn-primary btn-sm">Submit Ticket</button>
          </form>
        </div>
      )}

      {receipt && (
        <div className="modal-backdrop" onClick={() => setReceipt(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ fontSize: "1.2rem", marginBottom: 4 }}>Digital Receipt · {receipt.trackingCode}</h2>
            <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: 16 }}>{new Date(receipt.createdAt).toLocaleString()}</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: "0.86rem", marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--text-secondary)" }}>Parcel</span><span>{receipt.parcelTitle}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--text-secondary)" }}>Distance</span><span>{receipt.distanceKm} km</span></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--text-secondary)" }}>Status</span><StatusBadge status={receipt.status} /></div>
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 10, borderTop: "1px solid var(--border-subtle)", fontWeight: 700, fontSize: "1.05rem" }}>
                <span>Total Paid</span>
                <span className="tabular">{formatCurrency(receipt.totalPrice)}</span>
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReceipt(null)}>Close</button>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
