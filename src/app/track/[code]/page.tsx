"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Clock, MapPin, Package, ShieldCheck, Star, Truck } from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { DemoBadge, StatusBadge } from "@/components/StatusBadge";
import { getRealtimeSocket, type TelemetryEvent } from "@/components/useRealtimeSocket";
import { formatCurrency } from "@/lib/geo";

const LiveMap3D = dynamic(() => import("@/components/LiveMap3D"), {
  ssr: false,
  loading: () => <div className="skeleton" style={{ height: 500, width: "100%" }} />,
});

interface TrackingData {
  id: string;
  trackingCode: string;
  status: string;
  serviceType: string;
  priority: string;
  parcelTitle: string;
  parcelCategory: string;
  weightKg: number;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceKm: number;
  estimatedMins: number;
  routeProgress: number;
  route: { type: string; coordinates: [number, number][] } | null;
  totalPrice: number;
  currency: string;
  isDemo: boolean;
  courier: {
    id: string;
    name: string;
    vehicleType: string;
    vehicleModel: string | null;
    vehicleNumber: string;
    rating: number;
    lat: number | null;
    lng: number | null;
    heading: number | null;
    speedKmh: number | null;
    isStale: boolean;
  } | null;
  events: { id: string; status: string; title: string; message: string | null; createdAt: string }[];
}

export default function TrackPage() {
  const params = useParams<{ code: string }>();
  const code = (params?.code || "").toUpperCase();
  const [data, setData] = useState<TrackingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!code) return;
    fetch(`/api/track/${encodeURIComponent(code)}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "Shipment not found");
        setData(json);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));

    const socket = getRealtimeSocket();
    socket.emit("subscribe:track", code);
    const onTelemetry = (ev: TelemetryEvent) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          status: ev.status ?? prev.status,
          estimatedMins: ev.etaMins ?? prev.estimatedMins,
          routeProgress: ev.progress ?? prev.routeProgress,
          courier: prev.courier
            ? {
                ...prev.courier,
                lat: ev.lat,
                lng: ev.lng,
                heading: ev.heading,
                speedKmh: ev.speedKmh,
                isStale: false,
              }
            : prev.courier,
        };
      });
    };
    socket.on("delivery:telemetry", onTelemetry);
    return () => {
      socket.off("delivery:telemetry", onTelemetry);
    };
  }, [code]);

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-base)" }}>
      <TopNav />
      <div className="container" style={{ paddingTop: 28, paddingBottom: 60 }}>
        <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-secondary)", fontSize: "0.85rem", marginBottom: 18 }}>
          <ArrowLeft size={15} /> Back to home
        </Link>

        {loading && <div className="skeleton" style={{ height: 420, width: "100%" }} />}

        {error && (
          <div className="surface-card" style={{ padding: 36, textAlign: "center" }}>
            <Package size={32} color="#64748b" style={{ marginBottom: 12 }} />
            <h1 style={{ fontSize: "1.4rem", marginBottom: 8 }}>Shipment not found</h1>
            <p style={{ color: "var(--text-secondary)", marginBottom: 20 }}>{error}</p>
            <Link href="/track/DLM-1001" className="btn btn-primary btn-sm">Try demo shipment DLM-1001</Link>
          </div>
        )}

        {data && (
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 14, marginBottom: 20 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
                  <h1 className="mono" style={{ fontSize: "1.65rem" }}>{data.trackingCode}</h1>
                  <StatusBadge status={data.status} />
                  {data.isDemo && <DemoBadge />}
                </div>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.92rem" }}>{data.parcelTitle} · {data.serviceType} · {data.weightKg} kg</p>
              </div>
              <div style={{ display: "flex", gap: 16 }}>
                <div className="surface-card" style={{ padding: "10px 18px", textAlign: "center" }}>
                  <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", textTransform: "uppercase" }}>ETA</div>
                  <div className="tabular" style={{ fontFamily: "var(--font-display)", fontSize: "1.3rem", fontWeight: 700, color: "var(--accent-cyan-bright)" }}>
                    {data.status === "DELIVERED" ? "Arrived" : `${data.estimatedMins} min`}
                  </div>
                </div>
                <div className="surface-card" style={{ padding: "10px 18px", textAlign: "center" }}>
                  <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Distance</div>
                  <div className="tabular" style={{ fontFamily: "var(--font-display)", fontSize: "1.3rem", fontWeight: 700 }}>
                    {data.distanceKm} km
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 360px", gap: 20 }} className="track-grid">
              <LiveMap3D
                couriers={
                  data.courier && data.courier.lat != null
                    ? [
                        {
                          id: data.courier.id,
                          name: data.courier.name,
                          vehicleType: data.courier.vehicleType,
                          status: data.status,
                          lat: data.courier.lat,
                          lng: data.courier.lng,
                          heading: data.courier.heading ?? 0,
                          speedKmh: data.courier.speedKmh ?? 0,
                          isStale: data.courier.isStale,
                        },
                      ]
                    : []
                }
                deliveries={[data]}
                selectedDeliveryId={data.id}
                height="520px"
                isDemo={data.isDemo}
                fitBoundsToDeliveries
              />

              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {/* Route Card */}
                <div className="surface-card" style={{ padding: 20 }}>
                  <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
                    <MapPin size={16} color="#10b981" style={{ flexShrink: 0, marginTop: 3 }} />
                    <div>
                      <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Pickup</div>
                      <div style={{ fontSize: "0.86rem" }}>{data.pickupAddress}</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <MapPin size={16} color="#22d3ee" style={{ flexShrink: 0, marginTop: 3 }} />
                    <div>
                      <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Destination</div>
                      <div style={{ fontSize: "0.86rem" }}>{data.dropoffAddress}</div>
                    </div>
                  </div>
                  <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                    <span>Total fare</span>
                    <span className="tabular" style={{ color: "var(--text-primary)", fontWeight: 600 }}>{formatCurrency(data.totalPrice, data.currency)}</span>
                  </div>
                </div>

                {/* Courier Card */}
                {data.courier && (
                  <div className="surface-card" style={{ padding: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                      <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>Assigned Partner</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: "0.8rem", color: "#fbbf24" }}>
                        <Star size={13} fill="#fbbf24" /> {data.courier.rating.toFixed(2)}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{ width: 42, height: 42, borderRadius: 10, background: "var(--accent-soft)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--accent-cyan-bright)" }}>
                        <Truck size={20} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 600 }}>{data.courier.name}</div>
                        <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                          {data.courier.vehicleModel || data.courier.vehicleType} · {data.courier.vehicleNumber}
                        </div>
                      </div>
                    </div>
                    <div style={{ marginTop: 12, fontSize: "0.75rem", color: data.courier.isStale ? "#fbbf24" : "#34d399", display: "flex", alignItems: "center", gap: 6 }}>
                      <ShieldCheck size={14} />
                      {data.courier.isStale ? "Telemetry awaiting fresh GPS ping" : `Live fix · ${Math.round(data.courier.speedKmh ?? 0)} km/h`}
                    </div>
                  </div>
                )}

                {/* Event Timeline */}
                <div className="surface-card" style={{ padding: 20 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, fontWeight: 600, fontSize: "0.92rem" }}>
                    <Clock size={16} color="#22d3ee" /> Status Timeline
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    {data.events.map((ev, i) => (
                      <div key={ev.id} style={{ display: "flex", gap: 12 }}>
                        <div style={{ width: 9, height: 9, borderRadius: "50%", background: i === data.events.length - 1 ? "#22d3ee" : "#334155", marginTop: 6, flexShrink: 0 }} />
                        <div>
                          <div style={{ fontSize: "0.84rem", fontWeight: 500 }}>{ev.title}</div>
                          {ev.message && <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>{ev.message}</div>}
                          <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 2 }}>
                            {new Date(ev.createdAt).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <style jsx>{`
        @media (max-width: 960px) {
          .track-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
