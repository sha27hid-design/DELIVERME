"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { DemoBadge } from "@/components/StatusBadge";
import { ArrowRight, Lock } from "lucide-react";

const DEMO_ACCOUNTS = [
  { role: "Dispatcher", email: "dispatch@deliverme.demo", label: "3D Fleet Command Centre" },
  { role: "Customer", email: "customer@deliverme.demo", label: "Book & Track Shipments" },
  { role: "Courier", email: "courier@deliverme.demo", label: "Partner App & Live GPS" },
  { role: "Merchant", email: "merchant@deliverme.demo", label: "Bulk CSV & API Portal" },
  { role: "Admin", email: "admin@deliverme.demo", label: "KYC, Pricing & Ops" },
  { role: "Super-Admin", email: "superadmin@deliverme.demo", label: "Audit Logs & Global Control" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("dispatch@deliverme.demo");
  const [password, setPassword] = useState("Demo@2026!");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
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
      <div style={{ width: "100%", maxWidth: 960, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 28, alignItems: "stretch" }} className="auth-grid">
        {/* Login Card */}
        <div className="surface-card" style={{ padding: 36, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ marginBottom: 24 }}>
            <BrandLogo size="md" />
          </div>
          <h1 style={{ fontSize: "1.65rem", marginBottom: 6 }}>Sign in to DELIVERME</h1>
          <p style={{ fontSize: "0.88rem", color: "var(--text-secondary)", marginBottom: 24 }}>
            Access your unified logistics workspace with role-based permissions.
          </p>

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="field">
              <label htmlFor="login-email">Email address</label>
              <input id="login-email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="login-password">Password</label>
              <input id="login-password" className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>

            {error && <div style={{ fontSize: "0.82rem", color: "#f87171" }}>{error}</div>}

            <button type="submit" className="btn btn-primary" disabled={loading} style={{ marginTop: 4 }}>
              <Lock size={15} /> {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <div style={{ marginTop: 22, fontSize: "0.84rem", color: "var(--text-secondary)", textAlign: "center" }}>
            New to DELIVERME?{" "}
            <Link href="/register" style={{ color: "var(--accent-cyan-bright)", fontWeight: 500 }}>
              Create an account
            </Link>
          </div>
        </div>

        {/* Clearly Badged Demo Accounts Panel */}
        <div className="surface-card" style={{ padding: 30, background: "var(--bg-base)", display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <DemoBadge label="DEMO PRESENTATION ACCOUNTS" />
            <h2 style={{ fontSize: "1.18rem", marginTop: 12, marginBottom: 6 }}>Quick-fill a demo role</h2>
            <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
              Click any role below to populate its isolated demonstration credentials (password: <code className="mono">Demo@2026!</code>).
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("Demo@2026!");
                  setError(null);
                }}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "11px 14px",
                  borderRadius: "var(--radius-md)",
                  border: `1px solid ${email === acc.email ? "var(--accent-cyan)" : "var(--border-subtle)"}`,
                  background: email === acc.email ? "rgba(6,182,212,0.09)" : "var(--bg-elevated)",
                  textAlign: "left",
                }}
              >
                <div>
                  <div style={{ fontSize: "0.86rem", fontWeight: 600, color: "var(--text-primary)" }}>{acc.role}</div>
                  <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)" }}>{acc.label}</div>
                </div>
                <ArrowRight size={14} color={email === acc.email ? "#22d3ee" : "#64748b"} />
              </button>
            ))}
          </div>
        </div>
      </div>

      <style jsx>{`
        @media (max-width: 820px) {
          .auth-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
