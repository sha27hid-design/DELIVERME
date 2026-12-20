"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  Download,
  FileSearch,
  Settings,
  Shield,
  Users,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PortalShell } from "@/components/PortalShell";
import { AuthGate } from "@/components/AuthGate";
import { StatusBadge } from "@/components/StatusBadge";
import { useSocketStatus } from "@/components/useRealtimeSocket";
import { formatCurrency } from "@/lib/geo";

interface SuperData {
  kpis: {
    totalUsers: number;
    totalDeliveries: number;
    grossRevenue: number;
    courierPayouts: number;
    netMargin: number;
    onlineCouriers: number;
  };
  users: { id: string; email: string; fullName: string; role: string; status: string; isDemo: boolean }[];
  auditLogs: { id: string; actorEmail: string | null; actorRole: string | null; action: string; entity: string; details: string | null; createdAt: string }[];
  configs: { key: string; value: string; category: string }[];
  deliveries: { status: string; totalPrice: number; courierPayout: number }[];
}

interface HealthData {
  status: string;
  uptimeSec: number;
  services: Record<string, { status?: string; engine?: string; provider?: string; note?: string; records?: number }>;
  demoMode: boolean;
}

export default function SuperAdminPage() {
  const connected = useSocketStatus();
  const [auth, setAuth] = useState<{ loaded: boolean; user: { id: string; fullName: string; email: string; role: string; isDemo: boolean } | null }>({ loaded: false, user: null });
  const [data, setData] = useState<SuperData | null>(null);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [tab, setTab] = useState("analytics");
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    const me = await meRes.json();
    if (!me.user) {
      setAuth({ loaded: true, user: null });
      return;
    }
    setAuth({ loaded: true, user: me.user });
    const [ovRes, hRes] = await Promise.all([fetch("/api/admin/overview"), fetch("/api/health")]);
    if (ovRes.ok) setData(await ovRes.json());
    if (hRes.ok) setHealth(await hRes.json());
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  if (!auth.loaded) return <div style={{ padding: 48, color: "var(--text-secondary)" }}>Loading Super-Admin Console...</div>;
  if (!auth.user || auth.user.role !== "SUPER_ADMIN") {
    return (
      <AuthGate
        portalTitle="Super-Admin Console"
        demoEmail="superadmin@deliverme.demo"
        requiredRoles={["SUPER_ADMIN"]}
        currentRole={auth.user?.role}
      />
    );
  }

  async function updateConfig(key: string, value: string) {
    const res = await fetch("/api/admin/overview", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_CONFIG", key, value }),
    });
    if (res.ok) {
      setNotice(`Saved config ${key} = ${value}`);
      await loadData();
    }
  }

  async function updateUserRole(userId: string, role: string, status: string) {
    const res = await fetch("/api/admin/overview", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_USER_ROLE", userId, role, status }),
    });
    if (res.ok) {
      setNotice("User role & status updated.");
      await loadData();
    }
  }

  function exportJson() {
    if (!data) return;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "deliverme-platform-export.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  const chartData = data
    ? [
        { name: "Gross Vol", value: data.kpis.grossRevenue },
        { name: "Courier Payouts", value: data.kpis.courierPayouts },
        { name: "Net Margin", value: data.kpis.netMargin },
      ]
    : [];

  return (
    <PortalShell
      portalName="Super-Admin"
      portalSubtitle="Global security, finance & audit governance"
      user={auth.user}
      connected={connected}
      activeTab={tab}
      onTabChange={setTab}
      navItems={[
        { id: "analytics", label: "Global Analytics", icon: <BarChart3 size={16} /> },
        { id: "users", label: "Users & RBAC", icon: <Users size={16} /> },
        { id: "audit", label: "Audit Logs", icon: <FileSearch size={16} /> },
        { id: "health", label: "System Health", icon: <Activity size={16} /> },
        { id: "config", label: "Configuration", icon: <Settings size={16} /> },
      ]}
      headerRight={
        <button type="button" className="btn btn-secondary btn-sm" onClick={exportJson}>
          <Download size={13} /> Export JSON
        </button>
      }
    >
      {notice && (
        <div className="surface-card" style={{ padding: "10px 14px", marginBottom: 16, borderColor: "var(--accent-cyan)", fontSize: "0.84rem" }}>
          {notice}
        </div>
      )}

      {tab === "analytics" && data && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="kpi-grid">
            <div className="kpi-card"><div className="kpi-label">Total Platform Users</div><div className="kpi-value">{data.kpis.totalUsers}</div></div>
            <div className="kpi-card"><div className="kpi-label">Gross Revenue</div><div className="kpi-value" style={{ color: "var(--accent-cyan-bright)" }}>{formatCurrency(data.kpis.grossRevenue)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Courier Payouts</div><div className="kpi-value">{formatCurrency(data.kpis.courierPayouts)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Net Margin</div><div className="kpi-value" style={{ color: "#34d399" }}>{formatCurrency(data.kpis.netMargin)}</div></div>
          </div>

          <div className="surface-card" style={{ padding: 24 }}>
            <h3 style={{ marginBottom: 16 }}>Financial Settlement Breakdown (INR)</h3>
            <div style={{ width: "100%", height: 280 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid stroke="rgba(148,163,184,0.1)" vertical={false} />
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} />
                  <Tooltip contentStyle={{ background: "#0e1525", border: "1px solid rgba(148,163,184,0.25)", borderRadius: 8, color: "#f1f5f9" }} />
                  <Bar dataKey="value" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {tab === "users" && data && (
        <div className="surface-card" style={{ padding: 20 }}>
          <table className="data-table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Update Role</th></tr></thead>
            <tbody>
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td>{u.fullName} {u.isDemo && <span className="badge badge-amber" style={{ marginLeft: 4 }}>DEMO</span>}</td>
                  <td className="mono" style={{ fontSize: "0.78rem" }}>{u.email}</td>
                  <td><StatusBadge status={u.role} /></td>
                  <td><StatusBadge status={u.status} /></td>
                  <td>
                    <select className="select" style={{ padding: "4px 8px", fontSize: "0.75rem", width: 140 }} value={u.role} onChange={(e) => updateUserRole(u.id, e.target.value, u.status)}>
                      {["CUSTOMER", "COURIER", "MERCHANT", "DISPATCHER", "ADMIN", "SUPER_ADMIN"].map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "audit" && data && (
        <div className="surface-card" style={{ padding: 20 }}>
          <h3 style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}><Shield size={16} color="#22d3ee" /> Immutable Security Audit Trail</h3>
          <table className="data-table">
            <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
            <tbody>
              {data.auditLogs.map((l) => (
                <tr key={l.id}>
                  <td style={{ fontSize: "0.74rem", color: "var(--text-muted)", whiteSpace: "nowrap" }}>{new Date(l.createdAt).toLocaleString()}</td>
                  <td><div style={{ fontSize: "0.8rem" }}>{l.actorEmail || "system"}</div><div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>{l.actorRole}</div></td>
                  <td className="mono" style={{ color: "var(--accent-cyan-bright)", fontSize: "0.78rem" }}>{l.action}</td>
                  <td>{l.entity}</td>
                  <td style={{ fontSize: "0.75rem", color: "var(--text-secondary)", maxWidth: 280 }}>{l.details || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "health" && health && (
        <div className="kpi-grid">
          {Object.entries(health.services).map(([key, svc]) => (
            <div key={key} className="surface-card" style={{ padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ textTransform: "uppercase", fontSize: "0.74rem", color: "var(--text-muted)", fontWeight: 600 }}>{key}</span>
                <StatusBadge status={svc.status === "connected" || svc.status === "active" || svc.status === "configured" ? "ACTIVE" : "PENDING"} />
              </div>
              <div style={{ fontWeight: 600, fontSize: "0.95rem" }}>{svc.engine || svc.provider || svc.status}</div>
              {svc.note && <p style={{ fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: 6 }}>{svc.note}</p>}
            </div>
          ))}
        </div>
      )}

      {tab === "config" && data && (
        <div className="surface-card" style={{ padding: 20 }}>
          <table className="data-table">
            <thead><tr><th>Key</th><th>Category</th><th>Value</th><th>Quick Toggle</th></tr></thead>
            <tbody>
              {data.configs.map((c) => (
                <tr key={c.key}>
                  <td className="mono" style={{ color: "var(--accent-cyan-bright)" }}>{c.key}</td>
                  <td><StatusBadge status={c.category} /></td>
                  <td className="mono">{c.value}</td>
                  <td>
                    {(c.value === "true" || c.value === "false") ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateConfig(c.key, c.value === "true" ? "false" : "true")}>
                        Toggle ({c.value === "true" ? "Disable" : "Enable"})
                      </button>
                    ) : (
                      <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Static config</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PortalShell>
  );
}
