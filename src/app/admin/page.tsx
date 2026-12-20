"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Check,
  DollarSign,
  Download,
  HelpCircle,
  LayoutDashboard,
  Mail,
  MapPin,
  Package,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { AuthGate } from "@/components/AuthGate";
import { StatusBadge } from "@/components/StatusBadge";
import { useSocketStatus } from "@/components/useRealtimeSocket";
import { formatCurrency } from "@/lib/geo";

interface OverviewData {
  kpis: {
    totalUsers: number;
    totalDeliveries: number;
    activeCount: number;
    deliveredCount: number;
    delayedCount: number;
    grossRevenue: number;
    courierPayouts: number;
    netMargin: number;
    onlineCouriers: number;
    pendingVerifications: number;
    openIncidents: number;
  };
  couriers: { id: string; verificationStatus: string; vehicleType: string; vehicleNumber: string; rating: number; completedCount: number; isOnline: boolean; user: { fullName: string; email: string }; documents: { id: string; docType: string; fileName: string; status: string }[] }[];
  merchants: { id: string; businessName: string; businessType: string; planTier: string; approvalStatus: string; user: { email: string } }[];
  deliveries: { id: string; trackingCode: string; parcelTitle: string; status: string; priority: string; totalPrice: number; courier?: { user: { fullName: string } } | null }[];
  branches: { id: string; code: string; name: string; city: string; capacity: number; managerName: string | null }[];
  zones: { id: string; code: string; name: string; surgeMultiplier: number; baseSlaMinutes: number }[];
  pricingRules: { id: string; code: string; name: string; baseFare: number; perKmRate: number; surgeMultiplier: number; commissionPct: number }[];
  tickets: { id: string; ticketNo: string; subject: string; message: string; status: string; reply: string | null; user: { fullName: string } }[];
  enquiries: { id: string; fullName: string; email: string; company: string | null; monthlyVolume: string | null; message: string; status: string }[];
}

export default function AdminDashboardPage() {
  const connected = useSocketStatus();
  const [auth, setAuth] = useState<{ loaded: boolean; user: { id: string; fullName: string; email: string; role: string; isDemo: boolean } | null }>({ loaded: false, user: null });
  const [data, setData] = useState<OverviewData | null>(null);
  const [tab, setTab] = useState("overview");
  const [msg, setMsg] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    const me = await meRes.json();
    if (!me.user) {
      setAuth({ loaded: true, user: null });
      return;
    }
    setAuth({ loaded: true, user: me.user });
    const res = await fetch("/api/admin/overview");
    if (res.ok) setData(await res.json());
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  if (!auth.loaded) return <div style={{ padding: 48, color: "var(--text-secondary)" }}>Loading Admin Console...</div>;
  if (!auth.user || !["ADMIN", "SUPER_ADMIN"].includes(auth.user.role)) {
    return (
      <AuthGate
        portalTitle="Admin Dashboard"
        demoEmail="admin@deliverme.demo"
        requiredRoles={["ADMIN", "SUPER_ADMIN"]}
        currentRole={auth.user?.role}
      />
    );
  }

  async function adminPatch(payload: Record<string, unknown>, successText: string) {
    const res = await fetch("/api/admin/overview", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setMsg(successText);
      await loadData();
      setTimeout(() => setMsg(null), 3500);
    }
  }

  function exportCsv() {
    if (!data) return;
    const header = "trackingCode,title,status,priority,totalPrice,courier\n";
    const rows = data.deliveries.map((d) => `${d.trackingCode},"${d.parcelTitle}",${d.status},${d.priority},${d.totalPrice},"${d.courier?.user.fullName || ""}"`).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "deliverme-deliveries.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <PortalShell
      portalName="Admin Dashboard"
      portalSubtitle="Operations, KYC & pricing governance"
      user={auth.user}
      connected={connected}
      activeTab={tab}
      onTabChange={setTab}
      navItems={[
        { id: "overview", label: "Overview", icon: <LayoutDashboard size={16} /> },
        { id: "verify", label: "Verifications", icon: <ShieldCheck size={16} />, badge: data?.kpis.pendingVerifications },
        { id: "deliveries", label: "Deliveries", icon: <Package size={16} /> },
        { id: "pricing", label: "Pricing & Zones", icon: <DollarSign size={16} /> },
        { id: "branches", label: "Branches", icon: <MapPin size={16} /> },
        { id: "tickets", label: "Support", icon: <HelpCircle size={16} /> },
        { id: "enquiries", label: "Enquiries", icon: <Mail size={16} />, badge: data?.enquiries.filter((e) => e.status === "NEW").length },
      ]}
      headerRight={
        <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
          <Download size={13} /> Export CSV
        </button>
      }
    >
      {msg && (
        <div className="surface-card" style={{ padding: "10px 14px", marginBottom: 16, borderColor: "var(--status-success)", color: "#34d399", fontSize: "0.84rem" }}>
          {msg}
        </div>
      )}

      {tab === "overview" && data && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="kpi-grid">
            <div className="kpi-card"><div className="kpi-label">Gross Volume</div><div className="kpi-value" style={{ color: "var(--accent-cyan-bright)" }}>{formatCurrency(data.kpis.grossRevenue)}</div><div className="kpi-sub">Net Margin: {formatCurrency(data.kpis.netMargin)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Total Deliveries</div><div className="kpi-value">{data.kpis.totalDeliveries}</div><div className="kpi-sub">{data.kpis.activeCount} active · {data.kpis.delayedCount} delayed</div></div>
            <div className="kpi-card"><div className="kpi-label">Online Fleet</div><div className="kpi-value" style={{ color: "#34d399" }}>{data.kpis.onlineCouriers}</div><div className="kpi-sub">{data.couriers.length} registered partners</div></div>
            <div className="kpi-card"><div className="kpi-label">Pending Approvals</div><div className="kpi-value" style={{ color: "#fbbf24" }}>{data.kpis.pendingVerifications}</div><div className="kpi-sub">Couriers & merchants</div></div>
          </div>

          <div className="surface-card" style={{ padding: 20 }}>
            <h3 style={{ marginBottom: 12 }}>Active Branches</h3>
            <table className="data-table">
              <thead><tr><th>Code</th><th>Branch</th><th>City</th><th>Manager</th><th>Capacity</th></tr></thead>
              <tbody>
                {data.branches.map((b) => (
                  <tr key={b.id}><td className="mono" style={{ color: "var(--accent-cyan-bright)" }}>{b.code}</td><td>{b.name}</td><td>{b.city}</td><td>{b.managerName || "—"}</td><td className="tabular">{b.capacity}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "verify" && data && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          <div className="surface-card" style={{ padding: 20 }}>
            <h3 style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}><Truck size={16} color="#22d3ee" /> Courier KYC Queue</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {data.couriers.map((c) => (
                <div key={c.id} style={{ padding: 12, background: "var(--bg-graphite)", borderRadius: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{c.user.fullName}</div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>{c.vehicleType} · {c.vehicleNumber} · {c.documents.length} docs</div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <StatusBadge status={c.verificationStatus} />
                    {c.verificationStatus === "PENDING" && (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => adminPatch({ action: "VERIFY_COURIER", courierId: c.id, status: "VERIFIED" }, `${c.user.fullName} verified.`)}><Check size={13} /></button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => adminPatch({ action: "VERIFY_COURIER", courierId: c.id, status: "REJECTED" }, `${c.user.fullName} rejected.`)}><X size={13} /></button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-card" style={{ padding: 20 }}>
            <h3 style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}><Building2 size={16} color="#22d3ee" /> Merchant Approval Queue</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {data.merchants.map((m) => (
                <div key={m.id} style={{ padding: 12, background: "var(--bg-graphite)", borderRadius: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{m.businessName}</div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>{m.businessType} · {m.planTier}</div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <StatusBadge status={m.approvalStatus} />
                    {m.approvalStatus === "PENDING" && (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => adminPatch({ action: "APPROVE_MERCHANT", merchantId: m.id, status: "APPROVED" }, `${m.businessName} approved.`)}><Check size={13} /></button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => adminPatch({ action: "APPROVE_MERCHANT", merchantId: m.id, status: "REJECTED" }, `${m.businessName} rejected.`)}><X size={13} /></button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "deliveries" && data && (
        <div className="surface-card" style={{ padding: 20 }}>
          <table className="data-table">
            <thead><tr><th>Code</th><th>Parcel</th><th>Status</th><th>Priority</th><th>Courier</th><th>Fare</th></tr></thead>
            <tbody>
              {data.deliveries.map((d) => (
                <tr key={d.id}>
                  <td className="mono" style={{ color: "var(--accent-cyan-bright)" }}>{d.trackingCode}</td>
                  <td>{d.parcelTitle}</td>
                  <td><StatusBadge status={d.status} /></td>
                  <td><StatusBadge status={d.priority} /></td>
                  <td>{d.courier?.user.fullName || "Unassigned"}</td>
                  <td className="tabular">{formatCurrency(d.totalPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "pricing" && data && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="surface-card" style={{ padding: 20 }}>
            <h3 style={{ marginBottom: 12 }}>Service Tier Pricing & Commissions</h3>
            <table className="data-table">
              <thead><tr><th>Tier</th><th>Base Fare (₹)</th><th>Per KM (₹)</th><th>Surge ×</th><th>Commission %</th><th>Action</th></tr></thead>
              <tbody>
                {data.pricingRules.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong></td>
                    <td className="tabular">₹{r.baseFare}</td>
                    <td className="tabular">₹{r.perKmRate}</td>
                    <td className="tabular">{r.surgeMultiplier}×</td>
                    <td className="tabular">{r.commissionPct}%</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          adminPatch(
                            { action: "UPDATE_PRICING", id: r.id, baseFare: r.baseFare + 5, perKmRate: r.perKmRate, surgeMultiplier: r.surgeMultiplier, commissionPct: r.commissionPct },
                            `${r.name} base fare updated to ₹${r.baseFare + 5}`
                          )
                        }
                      >
                        +₹5 Base
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="surface-card" style={{ padding: 20 }}>
            <h3 style={{ marginBottom: 12 }}>Delivery Zone Surge Rules</h3>
            <table className="data-table">
              <thead><tr><th>Code</th><th>Zone</th><th>SLA (mins)</th><th>Surge Multiplier</th><th>Action</th></tr></thead>
              <tbody>
                {data.zones.map((z) => (
                  <tr key={z.id}>
                    <td className="mono">{z.code}</td>
                    <td>{z.name}</td>
                    <td className="tabular">{z.baseSlaMinutes}m</td>
                    <td className="tabular">{z.surgeMultiplier}×</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          adminPatch(
                            { action: "UPDATE_ZONE", id: z.id, surgeMultiplier: z.surgeMultiplier >= 1.3 ? 1.0 : Number((z.surgeMultiplier + 0.1).toFixed(2)), baseSlaMinutes: z.baseSlaMinutes },
                            `${z.name} surge toggled.`
                          )
                        }
                      >
                        Cycle Surge
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "branches" && data && (
        <div className="kpi-grid">
          {data.branches.map((b) => (
            <div key={b.id} className="surface-card" style={{ padding: 20 }}>
              <div className="mono" style={{ fontSize: "0.74rem", color: "var(--accent-cyan-bright)" }}>{b.code}</div>
              <h3 style={{ fontSize: "1.08rem", marginTop: 4 }}>{b.name}</h3>
              <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: 6 }}>Manager: {b.managerName || "TBD"}</div>
              <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>Capacity: {b.capacity} parcels/hr</div>
            </div>
          ))}
        </div>
      )}

      {tab === "tickets" && data && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {data.tickets.map((t) => (
            <div key={t.id} className="surface-card" style={{ padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span className="mono" style={{ color: "var(--accent-cyan-bright)" }}>{t.ticketNo} · {t.user.fullName}</span>
                <StatusBadge status={t.status} />
              </div>
              <div style={{ fontWeight: 600 }}>{t.subject}</div>
              <p style={{ fontSize: "0.84rem", color: "var(--text-secondary)", margin: "4px 0 10px" }}>{t.message}</p>
              <div style={{ display: "flex", gap: 8 }}>
                <input className="input" placeholder="Write ops reply..." value={replyDraft[t.id] ?? t.reply ?? ""} onChange={(e) => setReplyDraft((p) => ({ ...p, [t.id]: e.target.value }))} />
                <button type="button" className="btn btn-primary btn-sm" onClick={() => adminPatch({ action: "REPLY_TICKET", id: t.id, reply: replyDraft[t.id] || "Resolved by ops", status: "RESOLVED" }, `Ticket ${t.ticketNo} resolved.`)}>
                  Reply & Resolve
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "enquiries" && data && (
        <div className="surface-card" style={{ padding: 20 }}>
          {data.enquiries.length === 0 ? (
            <p style={{ color: "var(--text-secondary)" }}>No business enquiries yet. Submit one from the homepage contact form to test persistence.</p>
          ) : (
            <table className="data-table">
              <thead><tr><th>Name</th><th>Company</th><th>Volume</th><th>Message</th><th>Status</th></tr></thead>
              <tbody>
                {data.enquiries.map((e) => (
                  <tr key={e.id}>
                    <td><div>{e.fullName}</div><div style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>{e.email}</div></td>
                    <td>{e.company || "—"}</td>
                    <td>{e.monthlyVolume || "—"}</td>
                    <td style={{ maxWidth: 280, fontSize: "0.8rem" }}>{e.message}</td>
                    <td><StatusBadge status={e.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </PortalShell>
  );
}
