"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import {
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  Package,
  Receipt,
  Users,
  Webhook,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { AuthGate } from "@/components/AuthGate";
import { StatusBadge } from "@/components/StatusBadge";
import { useSocketStatus } from "@/components/useRealtimeSocket";
import { formatCurrency } from "@/lib/geo";

export default function MerchantPortalPage() {
  const connected = useSocketStatus();
  const [auth, setAuth] = useState<{ loaded: boolean; user: { id: string; fullName: string; email: string; role: string; isDemo: boolean } | null }>({ loaded: false, user: null });
  const [tab, setTab] = useState("overview");
  const [profile, setProfile] = useState<{
    businessName: string;
    planTier: string;
    approvalStatus: string;
    monthlyQuota: number;
    invoices: { id: string; invoiceNo: string; periodLabel: string; shipmentCount: number; totalAmount: number; status: string }[];
    team: { id: string; fullName: string; email: string; role: string }[];
    apiKeys: { id: string; name: string; keyPrefix: string; scopes: string; isActive: boolean }[];
    webhooks: { id: string; url: string; events: string; isActive: boolean }[];
  } | null>(null);
  const [deliveries, setDeliveries] = useState<{ id: string; trackingCode: string; status: string; parcelTitle: string; distanceKm: number; totalPrice: number; courier?: { user: { fullName: string } } | null }[]>([]);
  const [bulkCsv, setBulkCsv] = useState("Laptop Stand,MG Road,Indiranagar,1.8,EXPRESS\nApparel Box,Koramangala,HSR Layout,3.2,SAME_DAY");
  const [bulkResult, setBulkResult] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [shownSecret, setShownSecret] = useState<string | null>(null);
  const [newWebhookUrl, setNewWebhookUrl] = useState("");
  const [memberForm, setMemberForm] = useState({ fullName: "", email: "", role: "OPS_MANAGER" });

  const loadData = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    const me = await meRes.json();
    if (!me.user) {
      setAuth({ loaded: true, user: null });
      return;
    }
    setAuth({ loaded: true, user: me.user });
    const res = await fetch("/api/merchant/portal");
    if (res.ok) {
      const data = await res.json();
      setProfile(data.profile);
      setDeliveries(data.deliveries || []);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  if (!auth.loaded) return <div style={{ padding: 48, color: "var(--text-secondary)" }}>Loading Merchant Portal...</div>;
  if (!auth.user || !["MERCHANT", "ADMIN", "SUPER_ADMIN"].includes(auth.user.role)) {
    return (
      <AuthGate
        portalTitle="Merchant & Business Portal"
        demoEmail="merchant@deliverme.demo"
        requiredRoles={["MERCHANT"]}
        currentRole={auth.user?.role}
      />
    );
  }

  async function handleBulkCreate(e: React.FormEvent) {
    e.preventDefault();
    setBulkResult("Processing batch...");
    const rows = bulkCsv
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [title, pickup, dropoff, weight, serviceType] = line.split(",").map((p) => p.trim());
        return { title, pickup, dropoff, weightKg: Number(weight) || 1.5, serviceType: serviceType || "EXPRESS" };
      });
    const res = await fetch("/api/merchant/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "BULK_CREATE", rows }),
    });
    const data = await res.json();
    if (res.ok) {
      setBulkResult(`Created ${data.createdCount} shipments with real routes & OTPs.`);
      await loadData();
    } else {
      setBulkResult(data.error || "Bulk upload failed");
    }
  }

  async function createApiKey(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/merchant/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CREATE_API_KEY", name: newKeyName }),
    });
    const data = await res.json();
    if (res.ok) {
      setShownSecret(data.secretOnce);
      setNewKeyName("");
      await loadData();
    }
  }

  async function createWebhook(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/merchant/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CREATE_WEBHOOK", url: newWebhookUrl }),
    });
    if (res.ok) {
      setNewWebhookUrl("");
      await loadData();
    }
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/merchant/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ADD_TEAM_MEMBER", ...memberForm }),
    });
    if (res.ok) {
      setMemberForm({ fullName: "", email: "", role: "OPS_MANAGER" });
      await loadData();
    }
  }

  const totalSpend = deliveries.reduce((s, d) => s + d.totalPrice, 0);

  return (
    <PortalShell
      portalName="Merchant Portal"
      portalSubtitle={profile?.businessName || "Enterprise Workspace"}
      user={auth.user}
      connected={connected}
      activeTab={tab}
      onTabChange={setTab}
      navItems={[
        { id: "overview", label: "Overview", icon: <LayoutDashboard size={16} /> },
        { id: "bulk", label: "Bulk Shipments", icon: <FileSpreadsheet size={16} /> },
        { id: "orders", label: "All Shipments", icon: <Package size={16} />, badge: deliveries.length },
        { id: "invoices", label: "Invoices & Plan", icon: <Receipt size={16} /> },
        { id: "api", label: "API & Webhooks", icon: <KeyRound size={16} /> },
        { id: "team", label: "Team", icon: <Users size={16} /> },
      ]}
    >
      {tab === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="kpi-grid">
            <div className="kpi-card"><div className="kpi-label">Plan Tier</div><div className="kpi-value" style={{ fontSize: "1.4rem", color: "var(--accent-cyan-bright)" }}>{profile?.planTier || "ENTERPRISE"}</div><div className="kpi-sub">Quota: {profile?.monthlyQuota?.toLocaleString() || "10,000"} / mo</div></div>
            <div className="kpi-card"><div className="kpi-label">Active Shipments</div><div className="kpi-value">{deliveries.filter((d) => d.status !== "DELIVERED" && d.status !== "CANCELLED").length}</div></div>
            <div className="kpi-card"><div className="kpi-label">Total Shipments</div><div className="kpi-value">{deliveries.length}</div></div>
            <div className="kpi-card"><div className="kpi-label">Shipping Volume</div><div className="kpi-value">{formatCurrency(totalSpend)}</div></div>
          </div>
          <div className="surface-card" style={{ padding: 20 }}>
            <h3 style={{ marginBottom: 12 }}>Recent Merchant Orders</h3>
            <table className="data-table">
              <thead><tr><th>Tracking</th><th>Parcel</th><th>Status</th><th>Courier</th><th>Fare</th><th>Track</th></tr></thead>
              <tbody>
                {deliveries.slice(0, 8).map((d) => (
                  <tr key={d.id}>
                    <td className="mono" style={{ color: "var(--accent-cyan-bright)" }}>{d.trackingCode}</td>
                    <td>{d.parcelTitle}</td>
                    <td><StatusBadge status={d.status} /></td>
                    <td>{d.courier?.user.fullName || "Pending"}</td>
                    <td className="tabular">{formatCurrency(d.totalPrice)}</td>
                    <td><Link href={`/track/${d.trackingCode}`} className="btn btn-secondary btn-sm">Live Map</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "bulk" && (
        <form onSubmit={handleBulkCreate} className="surface-card" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 14, maxWidth: 720 }}>
          <h2 style={{ fontSize: "1.15rem" }}>Bulk CSV Shipment Creation</h2>
          <p style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>
            Format: <code className="mono">Title, Pickup Landmark, Dropoff Landmark, WeightKg, ServiceType</code> (one per line).
          </p>
          <textarea className="textarea mono" rows={6} value={bulkCsv} onChange={(e) => setBulkCsv(e.target.value)} />
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <button type="submit" className="btn btn-primary btn-sm">Create Bulk Shipments</button>
            {bulkResult && <span style={{ fontSize: "0.84rem", color: "#34d399" }}>{bulkResult}</span>}
          </div>
        </form>
      )}

      {tab === "orders" && (
        <div className="surface-card" style={{ padding: 20 }}>
          <table className="data-table">
            <thead><tr><th>Tracking</th><th>Parcel</th><th>Distance</th><th>Status</th><th>Courier</th><th>Fare</th></tr></thead>
            <tbody>
              {deliveries.map((d) => (
                <tr key={d.id}>
                  <td className="mono" style={{ color: "var(--accent-cyan-bright)" }}>{d.trackingCode}</td>
                  <td>{d.parcelTitle}</td>
                  <td className="tabular">{d.distanceKm} km</td>
                  <td><StatusBadge status={d.status} /></td>
                  <td>{d.courier?.user.fullName || "Pending"}</td>
                  <td className="tabular">{formatCurrency(d.totalPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "invoices" && (
        <div className="surface-card" style={{ padding: 20 }}>
          <h3 style={{ marginBottom: 12 }}>Monthly Invoices</h3>
          <table className="data-table">
            <thead><tr><th>Invoice #</th><th>Period</th><th>Shipments</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {(profile?.invoices || []).map((inv) => (
                <tr key={inv.id}>
                  <td className="mono">{inv.invoiceNo}</td>
                  <td>{inv.periodLabel}</td>
                  <td className="tabular">{inv.shipmentCount}</td>
                  <td className="tabular">{formatCurrency(inv.totalAmount)}</td>
                  <td><StatusBadge status={inv.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "api" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          <div className="surface-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><KeyRound size={16} color="#22d3ee" /> API Keys</h3>
            <form onSubmit={createApiKey} style={{ display: "flex", gap: 8 }}>
              <input className="input" placeholder="Key label (e.g. Shopify Sync)" required value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} />
              <button type="submit" className="btn btn-primary btn-sm">Generate</button>
            </form>
            {shownSecret && (
              <div style={{ padding: 10, background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.35)", borderRadius: 8, fontSize: "0.78rem" }}>
                <strong>Copy now (shown once):</strong> <code className="mono">{shownSecret}</code>
              </div>
            )}
            {(profile?.apiKeys || []).map((k) => (
              <div key={k.id} style={{ padding: 10, background: "var(--bg-graphite)", borderRadius: 8, fontSize: "0.82rem" }}>
                <div style={{ fontWeight: 600 }}>{k.name}</div>
                <div className="mono" style={{ color: "var(--text-muted)", fontSize: "0.74rem" }}>{k.keyPrefix}•••••••• · {k.scopes}</div>
              </div>
            ))}
          </div>

          <div className="surface-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><Webhook size={16} color="#22d3ee" /> Webhooks</h3>
            <form onSubmit={createWebhook} style={{ display: "flex", gap: 8 }}>
              <input className="input" placeholder="https://api.yourstore.com/webhooks" required value={newWebhookUrl} onChange={(e) => setNewWebhookUrl(e.target.value)} />
              <button type="submit" className="btn btn-primary btn-sm">Add</button>
            </form>
            {(profile?.webhooks || []).map((w) => (
              <div key={w.id} style={{ padding: 10, background: "var(--bg-graphite)", borderRadius: 8, fontSize: "0.8rem" }}>
                <div className="mono">{w.url}</div>
                <div style={{ color: "var(--text-muted)", fontSize: "0.72rem" }}>{w.events}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "team" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 20 }}>
          <div className="surface-card" style={{ padding: 20 }}>
            {(profile?.team || []).length === 0 ? (
              <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem" }}>No extra team members added yet.</p>
            ) : (
              <table className="data-table">
                <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
                <tbody>
                  {(profile?.team || []).map((m) => (
                    <tr key={m.id}><td>{m.fullName}</td><td>{m.email}</td><td><StatusBadge status={m.role} /></td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <form onSubmit={addMember} className="surface-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 10, height: "fit-content" }}>
            <h3>Invite Member</h3>
            <input className="input" placeholder="Full Name" required value={memberForm.fullName} onChange={(e) => setMemberForm({ ...memberForm, fullName: e.target.value })} />
            <input className="input" type="email" placeholder="Work Email" required value={memberForm.email} onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })} />
            <select className="select" value={memberForm.role} onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}>
              <option value="OPS_MANAGER">Ops Manager</option>
              <option value="ANALYST">Analyst</option>
              <option value="BILLING">Billing</option>
            </select>
            <button type="submit" className="btn btn-primary btn-sm">Add to Team</button>
          </form>
        </div>
      )}
    </PortalShell>
  );
}
