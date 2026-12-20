"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  FastForward,
  Pause,
  Play,
  Radio,
  ShieldAlert,
  Truck,
  Zap,
  CheckCircle2,
  ExternalLink,
  Home,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { DemoBadge, StatusBadge } from "@/components/StatusBadge";
import { getRealtimeSocket, type SimStatus, type TelemetryEvent, useSocketStatus } from "@/components/useRealtimeSocket";
import type { MapBranch, MapCourier, MapDelivery, MapZone } from "@/components/LiveMap3D";

const LiveMap3D = dynamic(() => import("@/components/LiveMap3D"), {
  ssr: false,
  loading: () => <div className="skeleton" style={{ height: "100%", width: "100%" }} />,
});

export default function DispatcherCommandCentre() {
  const connected = useSocketStatus();
  const [user, setUser] = useState<{ fullName: string; role: string } | null>(null);
  const [couriers, setCouriers] = useState<MapCourier[]>([]);
  const [deliveries, setDeliveries] = useState<MapDelivery[]>([]);
  const [zones, setZones] = useState<MapZone[]>([]);
  const [branches, setBranches] = useState<MapBranch[]>([]);
  const [incidents, setIncidents] = useState<{ id: string; type: string; severity: string; title: string; status: string }[]>([]);
  const [simState, setSimState] = useState<SimStatus>({ running: true, speedMultiplier: 1, tickCount: 0 });

  const [panelTab, setPanelTab] = useState<"deliveries" | "fleet" | "incidents">("deliveries");
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(null);
  const [selectedCourierId, setSelectedCourierId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    const [meRes, fleetRes] = await Promise.all([fetch("/api/auth/me"), fetch("/api/fleet/live")]);
    const me = await meRes.json();
    setUser(me.user || null);
    if (fleetRes.ok) {
      const data = await fleetRes.json();
      setCouriers(data.couriers || []);
      setDeliveries(data.deliveries || []);
      setZones(data.zones || []);
      setBranches(data.branches || []);
      if (data.simState) setSimState(data.simState);
    }
    if (me.user && ["DISPATCHER", "ADMIN", "SUPER_ADMIN"].includes(me.user.role)) {
      const ov = await fetch("/api/admin/overview");
      if (ov.ok) {
        const j = await ov.json();
        setIncidents(j.incidents || []);
      }
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadSnapshot();
    });
    const socket = getRealtimeSocket();
    socket.emit("subscribe:fleet");

    const onPos = (ev: TelemetryEvent) => {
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
              ? { ...d, status: ev.status ?? d.status, estimatedMins: ev.etaMins ?? d.estimatedMins }
              : d
          )
        );
      }
    };
    const onSim = (st: SimStatus) => setSimState(st);
    const onIncident = (inc: { id: string; type: string; severity: string; title: string; status: string }) => {
      setIncidents((prev) => [inc, ...prev]);
      setToast(`ALERT: ${inc.title}`);
    };
    const onUpdate = () => loadSnapshot();

    socket.on("courier:position", onPos);
    socket.on("sim:status", onSim);
    socket.on("incident:alert", onIncident);
    socket.on("delivery:updated", onUpdate);
    socket.on("delivery:created", onUpdate);

    return () => {
      socket.off("courier:position", onPos);
      socket.off("sim:status", onSim);
      socket.off("incident:alert", onIncident);
      socket.off("delivery:updated", onUpdate);
      socket.off("delivery:created", onUpdate);
    };
  }, [loadSnapshot]);

  const isOps = Boolean(user && ["DISPATCHER", "ADMIN", "SUPER_ADMIN"].includes(user.role));

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  }

  function controlSim(cmd: { running?: boolean; speedMultiplier?: number }) {
    const socket = getRealtimeSocket();
    socket.emit("sim:control", cmd);
    setSimState((s) => ({ ...s, ...cmd }));
  }

  async function autoDispatch(deliveryId: string) {
    if (!isOps) {
      showToast("Sign in as Dispatcher or Admin (dispatch@deliverme.demo) to dispatch jobs.");
      return;
    }
    const res = await fetch(`/api/deliveries/${deliveryId}/dispatch`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Auto-dispatch failed");
      return;
    }
    showToast(`Assigned to ${data.selected.fullName} (score ${data.selected.score}/100, ${data.selected.distanceKm} km)`);
    await loadSnapshot();
  }

  async function manualAssign(deliveryId: string, courierId: string) {
    if (!isOps) {
      showToast("Sign in as Dispatcher or Admin to reassign.");
      return;
    }
    const res = await fetch(`/api/deliveries/${deliveryId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ASSIGN", courierId }),
    });
    if (res.ok) {
      showToast("Courier assigned & notified.");
      await loadSnapshot();
    }
  }

  async function resolveIncident(id: string) {
    const res = await fetch("/api/admin/overview", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "RESOLVE_INCIDENT", id, resolution: "Acknowledged and cleared by dispatcher." }),
    });
    if (res.ok) {
      showToast("Incident resolved.");
      await loadSnapshot();
    }
  }

  const delayedCount = deliveries.filter((d) => d.status === "DELAYED").length;
  const pendingCount = deliveries.filter((d) => d.status === "PENDING").length;
  const openIncidents = incidents.filter((i) => i.status !== "RESOLVED");

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: "var(--bg-void)", overflow: "hidden" }}>
      {/* Command Bar */}
      <header
        style={{
          height: 60,
          borderBottom: "1px solid var(--border-subtle)",
          background: "rgba(4, 7, 13, 0.94)",
          padding: "0 18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <BrandLogo size="sm" />
          <span style={{ color: "var(--border-strong)" }}>|</span>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: "0.86rem", fontWeight: 600 }}>
            <Radio size={15} color="#22d3ee" /> Command Centre
          </div>
          <DemoBadge label={isOps ? "OPS + DEMO SIM" : "READ-ONLY DEMO"} />
        </div>

        {/* Live KPI chips */}
        <div className="ops-chips" style={{ display: "flex", alignItems: "center", gap: 14, fontSize: "0.76rem" }}>
          <span className="tabular"><strong style={{ color: "#34d399" }}>{couriers.length}</strong> Fleet Online</span>
          <span className="tabular"><strong style={{ color: "#22d3ee" }}>{deliveries.length}</strong> Active</span>
          <span className="tabular"><strong style={{ color: "#fbbf24" }}>{pendingCount}</strong> Pending</span>
          <span className="tabular"><strong style={{ color: "#f87171" }}>{delayedCount}</strong> Delayed</span>
        </div>

        {/* Simulator Controls + Auth */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div className="glass-panel" style={{ display: "flex", alignItems: "center", gap: 2, padding: 3 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ height: 28, padding: "0 8px" }}
              onClick={() => controlSim({ running: !simState.running })}
              title={simState.running ? "Pause Demo Simulation" : "Resume Demo Simulation"}
            >
              {simState.running ? <Pause size={13} color="#22d3ee" /> : <Play size={13} color="#34d399" />}
            </button>
            {[1, 2, 5].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => controlSim({ speedMultiplier: sp })}
                style={{
                  height: 28,
                  padding: "0 7px",
                  borderRadius: 5,
                  border: "none",
                  fontSize: "0.7rem",
                  fontWeight: 600,
                  background: simState.speedMultiplier === sp ? "rgba(6,182,212,0.22)" : "transparent",
                  color: simState.speedMultiplier === sp ? "#22d3ee" : "#94a3b8",
                }}
              >
                {sp}x
              </button>
            ))}
            <FastForward size={12} color="#64748b" style={{ marginRight: 4 }} />
          </div>

          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.72rem", color: connected ? "#34d399" : "#94a3b8" }}>
            <span className={connected ? "pulse-dot" : undefined} style={!connected ? { width: 7, height: 7, borderRadius: "50%", background: "#64748b", display: "inline-block" } : undefined} />
            WS
          </span>

          {!isOps ? (
            <Link href="/login" className="btn btn-primary btn-sm">Sign in for Controls</Link>
          ) : (
            <Link href="/admin" className="btn btn-secondary btn-sm">Admin</Link>
          )}
          <Link href="/" className="btn btn-ghost btn-sm" aria-label="Home"><Home size={15} /></Link>
        </div>
      </header>

      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 100,
            background: "#0e1525",
            border: "1px solid var(--accent-cyan)",
            padding: "10px 18px",
            borderRadius: "var(--radius-md)",
            boxShadow: "var(--shadow-elevated)",
            fontSize: "0.84rem",
          }}
        >
          {toast}
        </div>
      )}

      {/* Split Screen Workspace */}
      <div className="ops-split" style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 390px", minHeight: 0 }}>
        {/* Huge 3D Fleet Map */}
        <div style={{ position: "relative", minHeight: 400, padding: 10 }}>
          <LiveMap3D
            couriers={couriers}
            deliveries={deliveries}
            zones={zones}
            branches={branches}
            selectedDeliveryId={selectedDeliveryId}
            selectedCourierId={selectedCourierId}
            onSelectDelivery={(d) => {
              setSelectedDeliveryId(d.id);
              setPanelTab("deliveries");
            }}
            onSelectCourier={(c) => {
              setSelectedCourierId(c.id);
              setPanelTab("fleet");
            }}
            height="100%"
            initialPitch={52}
            isDemo={true}
          />
        </div>

        {/* Right Operations Drawer */}
        <aside
          style={{
            borderLeft: "1px solid var(--border-subtle)",
            background: "var(--bg-base)",
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", borderBottom: "1px solid var(--border-subtle)" }}>
            {[
              { id: "deliveries", label: `Orders (${deliveries.length})` },
              { id: "fleet", label: `Fleet (${couriers.length})` },
              { id: "incidents", label: `Alerts (${openIncidents.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setPanelTab(t.id as never)}
                style={{
                  padding: "12px 6px",
                  border: "none",
                  borderBottom: panelTab === t.id ? "2px solid var(--accent-cyan)" : "2px solid transparent",
                  background: panelTab === t.id ? "rgba(6,182,212,0.06)" : "transparent",
                  color: panelTab === t.id ? "var(--accent-cyan-bright)" : "var(--text-secondary)",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            {panelTab === "deliveries" &&
              deliveries.map((d) => {
                const selected = selectedDeliveryId === d.id;
                return (
                  <div
                    key={d.id}
                    onClick={() => setSelectedDeliveryId(d.id)}
                    style={{
                      padding: 12,
                      borderRadius: "var(--radius-md)",
                      border: `1px solid ${selected ? "var(--accent-cyan)" : d.status === "DELAYED" ? "rgba(239,68,68,0.45)" : "var(--border-subtle)"}`,
                      background: selected ? "rgba(6,182,212,0.08)" : "var(--bg-elevated)",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 7,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span className="mono" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent-cyan-bright)" }}>
                        {d.trackingCode}
                      </span>
                      <div style={{ display: "flex", gap: 4 }}>
                        {d.priority === "CRITICAL" && <span className="badge badge-red">CRIT</span>}
                        <StatusBadge status={d.status} />
                      </div>
                    </div>
                    <div style={{ fontSize: "0.84rem", fontWeight: 500 }}>{d.parcelTitle}</div>
                    <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", display: "flex", justifyContent: "space-between" }}>
                      <span>{d.courierName || "Unassigned"}</span>
                      <span className="tabular">{d.distanceKm} km · ETA {d.estimatedMins}m</span>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 4 }} onClick={(e) => e.stopPropagation()}>
                      {(!d.courierId || d.status === "DELAYED" || d.status === "PENDING") && (
                        <button type="button" className="btn btn-primary btn-sm" style={{ height: 28, fontSize: "0.72rem" }} onClick={() => autoDispatch(d.id)}>
                          <Zap size={12} /> Auto-Dispatch
                        </button>
                      )}
                      {isOps && (
                        <select
                          className="select"
                          style={{ height: 28, padding: "0 6px", fontSize: "0.72rem", width: "auto", flex: 1 }}
                          value={d.courierId || ""}
                          onChange={(e) => e.target.value && manualAssign(d.id, e.target.value)}
                        >
                          <option value="">Assign courier...</option>
                          {couriers.map((c) => (
                            <option key={c.id} value={c.id}>{c.name} ({c.vehicleType})</option>
                          ))}
                        </select>
                      )}
                      <Link href={`/track/${d.trackingCode}`} className="btn btn-ghost btn-sm" style={{ height: 28, padding: "0 6px" }} title="Open tracking page">
                        <ExternalLink size={12} />
                      </Link>
                    </div>
                  </div>
                );
              })}

            {panelTab === "fleet" &&
              couriers.map((c) => (
                <div
                  key={c.id}
                  onClick={() => setSelectedCourierId(c.id)}
                  style={{
                    padding: 12,
                    borderRadius: "var(--radius-md)",
                    border: `1px solid ${selectedCourierId === c.id ? "var(--accent-cyan)" : "var(--border-subtle)"}`,
                    background: "var(--bg-elevated)",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.86rem" }}>
                      <Truck size={14} color="#22d3ee" /> {c.name}
                    </div>
                    <StatusBadge status={c.status || "ONLINE"} />
                  </div>
                  <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", display: "flex", justifyContent: "space-between" }}>
                    <span>{c.vehicleType} · {c.vehicleNumber}</span>
                    <span className="tabular">{Math.round(c.speedKmh ?? 0)} km/h</span>
                  </div>
                  {c.isStale && (
                    <div style={{ marginTop: 4, fontSize: "0.7rem", color: "#fbbf24", display: "flex", alignItems: "center", gap: 4 }}>
                      <AlertTriangle size={11} /> Stale GPS telemetry
                    </div>
                  )}
                </div>
              ))}

            {panelTab === "incidents" && (
              <>
                {openIncidents.length === 0 ? (
                  <div style={{ padding: 24, textAlign: "center", color: "var(--text-secondary)", fontSize: "0.84rem" }}>
                    {isOps ? "All clear — zero open operational incidents." : "Sign in as Dispatcher or Admin to view live incident & SOS feed."}
                  </div>
                ) : (
                  openIncidents.map((inc) => (
                    <div key={inc.id} className="surface-card" style={{ padding: 14, borderColor: inc.severity === "CRITICAL" ? "rgba(239,68,68,0.5)" : "var(--border-subtle)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: "0.76rem", fontWeight: 600, color: "#f87171" }}>
                          <ShieldAlert size={14} /> {inc.type}
                        </span>
                        <StatusBadge status={inc.severity} />
                      </div>
                      <div style={{ fontSize: "0.84rem", fontWeight: 500, marginBottom: 8 }}>{inc.title}</div>
                      {isOps && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => resolveIncident(inc.id)}>
                          <CheckCircle2 size={13} /> Mark Resolved
                        </button>
                      )}
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </aside>
      </div>

      <style jsx>{`
        @media (max-width: 960px) {
          .ops-chips { display: none !important; }
          .ops-split { grid-template-columns: 1fr !important; grid-template-rows: 52vh 1fr; }
        }
      `}</style>
    </div>
  );
}
