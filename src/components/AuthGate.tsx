"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { DemoBadge } from "./StatusBadge";

export function AuthGate({
  portalTitle,
  demoEmail,
  requiredRoles,
  currentRole,
}: {
  portalTitle: string;
  demoEmail: string;
  requiredRoles: string[];
  currentRole?: string | null;
}) {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-void)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className="surface-card" style={{ maxWidth: 440, width: "100%", padding: 32, textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
          <BrandLogo size="md" />
        </div>
        <div style={{ width: 48, height: 48, borderRadius: 12, background: "var(--accent-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--accent-cyan-bright)", marginBottom: 14 }}>
          <Lock size={22} />
        </div>
        <h1 style={{ fontSize: "1.4rem", marginBottom: 8 }}>{portalTitle}</h1>
        <p style={{ fontSize: "0.86rem", color: "var(--text-secondary)", marginBottom: 18 }}>
          {currentRole
            ? `Your current role (${currentRole}) does not have permission for this portal. Required: ${requiredRoles.join(" or ")}.`
            : `Please sign in with an authorized account (${requiredRoles.join(" / ")}) to access this workspace.`}
        </p>
        <div style={{ background: "var(--bg-graphite)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", padding: 14, marginBottom: 20 }}>
          <DemoBadge label="DEMO ACCOUNT" />
          <div className="mono" style={{ fontSize: "0.82rem", marginTop: 8, color: "var(--accent-cyan-bright)" }}>{demoEmail}</div>
          <div className="mono" style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: 2 }}>Password: Demo@2026!</div>
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          <Link href="/login" className="btn btn-primary btn-sm">Sign in</Link>
          <Link href="/" className="btn btn-secondary btn-sm">Return home</Link>
        </div>
      </div>
    </div>
  );
}
