"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";

export default function RegisterPage() {
  const router = useRouter();
  const [role, setRole] = useState<"CUSTOMER" | "COURIER" | "MERCHANT">("CUSTOMER");
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    businessName: "",
    vehicleType: "BIKE",
    vehicleNumber: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Registration failed");
        return;
      }
      router.push(data.redirectTo || "/");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-void)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className="surface-card" style={{ width: "100%", maxWidth: 480, padding: 34 }}>
        <div style={{ marginBottom: 20 }}>
          <BrandLogo size="md" />
        </div>
        <h1 style={{ fontSize: "1.6rem", marginBottom: 6 }}>Create your account</h1>
        <p style={{ fontSize: "0.86rem", color: "var(--text-secondary)", marginBottom: 20 }}>
          Join DELIVERME as a customer, delivery partner, or merchant.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 20, background: "var(--bg-graphite)", padding: 4, borderRadius: "var(--radius-md)" }}>
          {(["CUSTOMER", "COURIER", "MERCHANT"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              style={{
                padding: "8px 6px",
                borderRadius: 7,
                border: "none",
                fontSize: "0.78rem",
                fontWeight: 600,
                background: role === r ? "var(--accent-cyan)" : "transparent",
                color: role === r ? "#031018" : "var(--text-secondary)",
              }}
            >
              {r === "COURIER" ? "Partner" : r.charAt(0) + r.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="field">
            <label htmlFor="reg-name">Full name</label>
            <input id="reg-name" className="input" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="reg-email">Email</label>
            <input id="reg-email" className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="reg-phone">Phone</label>
            <input id="reg-phone" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98450 00000" />
          </div>

          {role === "MERCHANT" && (
            <div className="field">
              <label htmlFor="reg-biz">Business name</label>
              <input id="reg-biz" className="input" required value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
            </div>
          )}

          {role === "COURIER" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="field">
                <label htmlFor="reg-veh">Vehicle type</label>
                <select id="reg-veh" className="select" value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}>
                  <option value="BIKE">Bike</option>
                  <option value="EV_SCOOTER">EV Scooter</option>
                  <option value="EV_VAN">EV Van</option>
                  <option value="CARGO_TRUCK">Cargo Truck</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="reg-plate">Plate number</label>
                <input id="reg-plate" className="input" value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })} placeholder="KA-01-XX-0000" />
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="reg-pw">Password (min 8 chars)</label>
            <input id="reg-pw" className="input" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>

          {role !== "CUSTOMER" && (
            <p style={{ fontSize: "0.75rem", color: "#fbbf24" }}>
              Partner and Merchant accounts enter admin verification review before full dispatch access.
            </p>
          )}

          {error && <div style={{ fontSize: "0.82rem", color: "#f87171" }}>{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>

        <div style={{ marginTop: 18, fontSize: "0.84rem", color: "var(--text-secondary)", textAlign: "center" }}>
          Already registered?{" "}
          <Link href="/login" style={{ color: "var(--accent-cyan-bright)", fontWeight: 500 }}>
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
