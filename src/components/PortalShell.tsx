"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogo } from "./BrandLogo";
import { DemoBadge } from "./StatusBadge";
import { LogOut, Menu, X, ExternalLink, Bell } from "lucide-react";

export interface PortalNavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number | string;
}

interface PortalShellProps {
  portalName: string;
  portalSubtitle: string;
  user: { fullName: string; email: string; role: string; isDemo?: boolean } | null;
  navItems: PortalNavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  connected?: boolean;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export function PortalShell({
  portalName,
  portalSubtitle,
  user,
  navItems,
  activeTab,
  onTabChange,
  connected = false,
  headerRight,
  children,
}: PortalShellProps) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="portal-layout">
      <aside className="portal-sidebar">
        <div style={{ marginBottom: 24, paddingLeft: 6 }}>
          <BrandLogo size="sm" href="/" />
          <div style={{ marginTop: 10, fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--accent-cyan-bright)", fontWeight: 600 }}>
            {portalName}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 2 }}>
            {portalSubtitle}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${activeTab === item.id ? "active" : ""}`}
              onClick={() => {
                onTabChange(item.id);
                setMobileOpen(false);
              }}
            >
              {item.icon}
              <span style={{ flex: 1 }}>{item.label}</span>
              {item.badge !== undefined && Number(item.badge) > 0 && (
                <span className="badge badge-cyan" style={{ padding: "1px 6px", fontSize: "0.66rem" }}>
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 14, marginTop: 16 }}>
          <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginBottom: 8, paddingLeft: 6 }}>
            Switch Portal
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, marginBottom: 14 }}>
            <Link href="/dispatch" className="nav-item" style={{ padding: "6px 10px", fontSize: "0.78rem" }}>
              <ExternalLink size={13} /> Dispatcher Map
            </Link>
            <Link href="/customer" className="nav-item" style={{ padding: "6px 10px", fontSize: "0.78rem" }}>
              <ExternalLink size={13} /> Customer Portal
            </Link>
            <Link href="/courier" className="nav-item" style={{ padding: "6px 10px", fontSize: "0.78rem" }}>
              <ExternalLink size={13} /> Courier App
            </Link>
            <Link href="/merchant" className="nav-item" style={{ padding: "6px 10px", fontSize: "0.78rem" }}>
              <ExternalLink size={13} /> Merchant Portal
            </Link>
            <Link href="/admin" className="nav-item" style={{ padding: "6px 10px", fontSize: "0.78rem" }}>
              <ExternalLink size={13} /> Admin Console
            </Link>
            <Link href="/super-admin" className="nav-item" style={{ padding: "6px 10px", fontSize: "0.78rem" }}>
              <ExternalLink size={13} /> Super-Admin
            </Link>
          </div>

          {user && (
            <div
              style={{
                background: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-md)",
                padding: 10,
              }}
            >
              <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--text-primary)" }}>{user.fullName}</div>
              <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginBottom: 8 }}>{user.role.replaceAll("_", " ")}</div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ width: "100%" }}
                onClick={handleLogout}
              >
                <LogOut size={13} /> Sign out
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 90,
            background: "rgba(2,5,10,0.75)",
            backdropFilter: "blur(6px)",
          }}
          onClick={() => setMobileOpen(false)}
        >
          <div
            style={{
              width: 260,
              height: "100%",
              background: "var(--bg-void)",
              borderRight: "1px solid var(--border-subtle)",
              padding: 18,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <BrandLogo size="sm" />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMobileOpen(false)}>
                <X size={16} />
              </button>
            </div>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? "active" : ""}`}
                onClick={() => {
                  onTabChange(item.id);
                  setMobileOpen(false);
                }}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
            {user && (
              <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: "auto" }} onClick={handleLogout}>
                <LogOut size={13} /> Sign out
              </button>
            )}
          </div>
        </div>
      )}

      <div className="portal-main">
        <header className="portal-topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm portal-mobile-trigger"
              onClick={() => setMobileOpen(true)}
              style={{ display: "none" }}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <span style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: "1rem" }}>
              {navItems.find((i) => i.id === activeTab)?.label ?? portalName}
            </span>
            {user?.isDemo && <DemoBadge label="DEMO DATA" />}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {headerRight}
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: "0.72rem",
                color: connected ? "#34d399" : "#94a3b8",
                padding: "4px 9px",
                borderRadius: 999,
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-elevated)",
              }}
            >
              <span
                className={connected ? "pulse-dot" : undefined}
                style={
                  connected
                    ? undefined
                    : { width: 7, height: 7, borderRadius: "50%", background: "#64748b", display: "inline-block" }
                }
              />
              {connected ? "Live WS" : "Syncing"}
            </div>
            <Bell size={16} color="#94a3b8" />
          </div>
        </header>

        <main className="portal-content">{children}</main>
      </div>

      <style jsx>{`
        @media (max-width: 960px) {
          .portal-mobile-trigger { display: inline-flex !important; }
        }
      `}</style>
    </div>
  );
}
