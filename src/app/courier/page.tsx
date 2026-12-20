"use client";

import dynamic from "next/dynamic";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Navigation,
  Package,
  Power,
  QrCode,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import { AuthGate } from "@/components/AuthGate";
import { StatusBadge } from "@/components/StatusBadge";
import { getRealtimeSocket, useSocketStatus } from "@/components/useRealtimeSocket";
import { formatCurrency } from "@/lib/geo";

const LiveMap3D = dynamic(() => import("@/components/LiveMap3D"), {
  ssr: false,
  loading: () => <div className="skeleton" style={{ height: 340 }} />,
});

interface JobItem {
  id: string;
  trackingCode: string;
  status: string;
  parcelTitle: string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceKm: number;
  courierPayout: number;
  estimatedMins: number;
}

export default function CourierPortalPage() {
  const connected = useSocketStatus();
  const [auth, setAuth] = useState<{ loaded: boolean; user: { id: string; fullName: string; email: string; role: string; isDemo: boolean } | null }>({
    loaded: false,
    user: null,
  });
  const [profile, setProfile] = useState<{
    id: string;
    isOnline: boolean;
    vehicleType: string;
    vehicleNumber: string;
    verificationStatus: string;
    rating: number;
    completedCount: number;
    walletBalance: number;
    incentivesEarned: number;
    currentLat: number | null;
    currentLng: number | null;
  } | null>(null);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [docs, setDocs] = useState<{ id: string; docType: string; fileName: string; status: string }[]>([]);
  const [tab, setTab] = useState("active");
  const [gpsStatus, setGpsStatus] = useState<string>("Idle (permission not requested)");
  const [gpsActive, setGpsActive] = useState(false);
  const watchRef = useRef<number | null>(null);
  const [otpInput, setOtpInput] = useState<Record<string, string>>({});
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [docForm, setDocForm] = useState({ docType: "DRIVING_LICENSE", fileName: "license_scan.pdf" });

  const loadData = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    const me = await meRes.json();
    if (!me.user) {
      setAuth({ loaded: true, user: null });
      return;
    }
    setAuth({ loaded: true, user: me.user });
    const [statRes, delRes] = await Promise.all([
      fetch("/api/courier/status"),
      fetch("/api/deliveries"),
    ]);
    if (statRes.ok) {
      const s = await statRes.json();
      setProfile(s.profile);
      setDocs(s.documents || []);
    }
    if (delRes.ok) {
      const d = await delRes.json();
      setJobs(d.deliveries || []);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
    return () => {
      if (watchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
      }
    };
  }, [loadData]);

  if (!auth.loaded) return <div style={{ padding: 48, color: "var(--text-secondary)" }}>Loading Partner Portal...</div>;
  if (!auth.user || !["COURIER", "ADMIN", "SUPER_ADMIN"].includes(auth.user.role)) {
    return (
      <AuthGate
        portalTitle="Delivery Partner Portal"
        demoEmail="courier@deliverme.demo"
        requiredRoles={["COURIER"]}
        currentRole={auth.user?.role}
      />
    );
  }

  async function toggleOnline() {
    if (!profile) return;
    await fetch("/api/courier/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "TOGGLE_ONLINE", isOnline: !profile.isOnline }),
    });
    await loadData();
  }

  function startRealGps() {
    if (!navigator.geolocation) {
      setGpsStatus("Geolocation API is not supported on this device/browser.");
      return;
    }
    setGpsStatus("Requesting OS location permission...");
    setGpsActive(true);
    const socket = getRealtimeSocket();
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, heading, speed, accuracy } = pos.coords;
        setGpsStatus(`Live GPS lock · ±${Math.round(accuracy)}m accuracy`);
        socket.emit("courier:location:update", {
          lat: latitude,
          lng: longitude,
          heading: heading ?? 0,
          speedKmh: speed ? Math.round(speed * 3.6) : 0,
          accuracyM: accuracy,
          deliveryId: activeJobs[0]?.id ?? null,
        });
        setProfile((p) => (p ? { ...p, currentLat: latitude, currentLng: longitude } : p));
      },
      (err) => {
        setGpsStatus(`GPS unavailable: ${err.message}`);
        setGpsActive(false);
      },
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 12000 }
    );
  }

  function stopRealGps() {
    if (watchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
    setGpsActive(false);
    setGpsStatus("GPS paused");
  }

  async function jobAction(id: string, action: string, extra?: Record<string, unknown>) {
    setActionMsg(null);
    const res = await fetch(`/api/deliveries/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionMsg(data.error || "Action failed");
      return;
    }
    setActionMsg(`${action} completed successfully.`);
    await loadData();
  }

  async function openQr(code: string) {
    const res = await fetch(`/api/qr?value=${encodeURIComponent(`DELIVERME:${code}`)}`);
    const data = await res.json();
    setQrUrl(data.dataUrl);
  }

  async function triggerSos() {
    await fetch("/api/courier/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "SOS", message: "Courier pressed Emergency SOS button." }),
    });
    setActionMsg("Emergency SOS alert transmitted to Dispatcher Command Centre!");
  }

  async function uploadDoc(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/courier/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ADD_DOCUMENT", ...docForm }),
    });
    await loadData();
  }

  const activeJobs = jobs.filter((j) => ["ASSIGNED", "ARRIVED_PICKUP", "PICKED_UP", "IN_TRANSIT"].includes(j.status));
  const pendingJobs = jobs.filter((j) => j.status === "PENDING");
  const completedJobs = jobs.filter((j) => j.status === "DELIVERED");

  return (
    <PortalShell
      portalName="Delivery Partner"
      portalSubtitle={`${profile?.vehicleType || "FLEET"} · ${profile?.vehicleNumber || ""}`}
      user={auth.user}
      connected={connected}
      activeTab={tab}
      onTabChange={setTab}
      navItems={[
        { id: "active", label: "Active Jobs", icon: <Navigation size={16} />, badge: activeJobs.length },
        { id: "requests", label: "Available Requests", icon: <Package size={16} />, badge: pendingJobs.length },
        { id: "earnings", label: "Earnings & Stats", icon: <Wallet size={16} /> },
        { id: "docs", label: "KYC Documents", icon: <FileText size={16} /> },
      ]}
      headerRight={
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-danger btn-sm" onClick={triggerSos}>
            <ShieldAlert size={14} /> SOS
          </button>
          <button type="button" className={`btn btn-sm ${profile?.isOnline ? "btn-primary" : "btn-secondary"}`} onClick={toggleOnline}>
            <Power size={14} /> {profile?.isOnline ? "Online" : "Go Online"}
          </button>
        </div>
      }
    >
      {actionMsg && (
        <div className="surface-card" style={{ padding: "10px 14px", marginBottom: 16, borderColor: "var(--accent-cyan)", fontSize: "0.84rem" }}>
          {actionMsg}
        </div>
      )}

      {/* GPS Control Strip */}
      <div className="surface-card" style={{ padding: 16, marginBottom: 18, display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>Device GPS Telemetry Publisher</div>
          <div style={{ fontSize: "0.75rem", color: gpsActive ? "#34d399" : "var(--text-secondary)" }}>
            {gpsStatus} · Respects browser OS permission prompts (active foreground tracking).
          </div>
        </div>
        <button type="button" className={`btn btn-sm ${gpsActive ? "btn-danger" : "btn-primary"}`} onClick={gpsActive ? stopRealGps : startRealGps}>
          <Navigation size={13} /> {gpsActive ? "Pause GPS" : "Publish Real GPS"}
        </button>
      </div>

      {tab === "active" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <LiveMap3D
            height="340px"
            initialPitch={42}
            showCitySwitcher={false}
            couriers={
              profile && profile.currentLat != null
                ? [{ id: profile.id, name: auth.user.fullName, vehicleType: profile.vehicleType, status: "BUSY", lat: profile.currentLat, lng: profile.currentLng }]
                : []
            }
            deliveries={activeJobs}
            fitBoundsToDeliveries={activeJobs.length > 0}
          />

          {activeJobs.length === 0 ? (
            <div className="surface-card" style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)" }}>
              No active assigned deliveries. Switch to Available Requests to accept a job.
            </div>
          ) : (
            activeJobs.map((j) => (
              <div key={j.id} className="surface-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="mono" style={{ fontSize: "1rem", fontWeight: 700, color: "var(--accent-cyan-bright)" }}>{j.trackingCode}</span>
                    <StatusBadge status={j.status} />
                  </div>
                  <div className="tabular" style={{ fontWeight: 700, color: "#34d399" }}>Payout {formatCurrency(j.courierPayout)}</div>
                </div>
                <div style={{ fontSize: "0.9rem", fontWeight: 500 }}>{j.parcelTitle}</div>
                <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                  <div><strong>Pickup:</strong> {j.pickupAddress}</div>
                  <div><strong>Dropoff:</strong> {j.dropoffAddress} ({j.distanceKm} km)</div>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", paddingTop: 8 }}>
                  {j.status === "ASSIGNED" && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => jobAction(j.id, "PICKUP")}>
                      <CheckCircle2 size={14} /> Confirm Pickup
                    </button>
                  )}
                  {["PICKED_UP", "IN_TRANSIT"].includes(j.status) && (
                    <>
                      <input
                        className="input mono"
                        style={{ width: 120, padding: "6px 10px" }}
                        placeholder="Delivery OTP"
                        value={otpInput[j.id] || ""}
                        onChange={(e) => setOtpInput((p) => ({ ...p, [j.id]: e.target.value }))}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => jobAction(j.id, "COMPLETE", { otp: otpInput[j.id], podSignatureName: "Recipient Verified" })}
                      >
                        Complete & Verify OTP
                      </button>
                    </>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openQr(j.trackingCode)}>
                    <QrCode size={14} /> Show QR
                  </button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => jobAction(j.id, "FAIL", { reason: "Customer unreachable" })}>
                    <AlertTriangle size={14} /> Report Issue
                  </button>
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>Demo OTP hint for testing: <code className="mono">4829</code></div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "requests" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {pendingJobs.length === 0 ? (
            <div className="surface-card" style={{ padding: 28, textAlign: "center", color: "var(--text-secondary)" }}>No open delivery requests right now.</div>
          ) : (
            pendingJobs.map((j) => (
              <div key={j.id} className="surface-card" style={{ padding: 18, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                    <span className="mono" style={{ fontWeight: 600, color: "var(--accent-cyan-bright)" }}>{j.trackingCode}</span>
                    <span className="tabular" style={{ fontSize: "0.82rem", color: "#34d399", fontWeight: 600 }}>{formatCurrency(j.courierPayout)} payout</span>
                  </div>
                  <div style={{ fontWeight: 500 }}>{j.parcelTitle}</div>
                  <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>{j.pickupAddress} → {j.dropoffAddress} ({j.distanceKm} km)</div>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => jobAction(j.id, "ACCEPT")}>Accept Job</button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "earnings" && (
        <div className="kpi-grid">
          <div className="kpi-card"><div className="kpi-label">Wallet Earnings</div><div className="kpi-value" style={{ color: "#34d399" }}>{formatCurrency(profile?.walletBalance ?? 0)}</div></div>
          <div className="kpi-card"><div className="kpi-label">Incentives Earned</div><div className="kpi-value">{formatCurrency(profile?.incentivesEarned ?? 0)}</div></div>
          <div className="kpi-card"><div className="kpi-label">Completed Trips</div><div className="kpi-value">{profile?.completedCount ?? completedJobs.length}</div></div>
          <div className="kpi-card"><div className="kpi-label">Partner Rating</div><div className="kpi-value">{profile?.rating?.toFixed(2) ?? "5.00"} ★</div></div>
        </div>
      )}

      {tab === "docs" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 20 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="surface-card" style={{ padding: 16 }}>
              Verification Status: <StatusBadge status={profile?.verificationStatus || "PENDING"} />
            </div>
            {docs.map((d) => (
              <div key={d.id} className="surface-card" style={{ padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontWeight: 500 }}>{d.docType.replaceAll("_", " ")}</div>
                  <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>{d.fileName}</div>
                </div>
                <StatusBadge status={d.status} />
              </div>
            ))}
          </div>
          <form onSubmit={uploadDoc} className="surface-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12, height: "fit-content" }}>
            <h3 style={{ fontSize: "1rem" }}>Submit Document</h3>
            <div className="field">
              <label>Document Type</label>
              <select className="select" value={docForm.docType} onChange={(e) => setDocForm({ ...docForm, docType: e.target.value })}>
                <option value="DRIVING_LICENSE">Driving License</option>
                <option value="VEHICLE_RC">Vehicle RC</option>
                <option value="ID_PROOF">Government ID</option>
                <option value="INSURANCE">Insurance</option>
              </select>
            </div>
            <div className="field"><label>File Name</label><input className="input" required value={docForm.fileName} onChange={(e) => setDocForm({ ...docForm, fileName: e.target.value })} /></div>
            <button type="submit" className="btn btn-primary btn-sm">Submit for Review</button>
          </form>
        </div>
      )}

      {qrUrl && (
        <div className="modal-backdrop" onClick={() => setQrUrl(null)}>
          <div className="modal-card" style={{ maxWidth: 320, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 12 }}>Verification QR Code</h3>
            <img src={qrUrl} alt="Shipment QR code" style={{ width: 180, height: 180, borderRadius: 10, margin: "0 auto 14px", display: "block" }} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQrUrl(null)}>Close</button>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
