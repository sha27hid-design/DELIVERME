"use client";

import Link from "next/link";
import { useState } from "react";
import { BrandLogo } from "./BrandLogo";
import { Menu, X } from "lucide-react";

const NAV_LINKS = [
  { href: "/#live-map", label: "Live Map" },
  { href: "/#platform", label: "Platform" },
  { href: "/#solutions", label: "Solutions" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/dispatch", label: "Command Centre" },
];

export function TopNav() {
  const [open, setOpen] = useState(false);

  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 50,
        borderBottom: "1px solid var(--border-subtle)",
        background: "rgba(4, 7, 13, 0.82)",
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
      }}
    >
      <div
        className="container"
        style={{
          height: 68,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <BrandLogo />

        <nav className="desktop-nav" style={{ display: "flex", alignItems: "center", gap: 26 }}>
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              style={{
                fontSize: "0.86rem",
                color: "var(--text-secondary)",
                transition: "color 0.15s ease",
              }}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="desktop-nav" style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Link href="/login" className="btn btn-ghost btn-sm">
            Sign in
          </Link>
          <Link href="/register" className="btn btn-primary btn-sm">
            Get started
          </Link>
        </div>

        <button
          type="button"
          className="mobile-menu-btn btn btn-ghost btn-sm"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle navigation"
          style={{ display: "none" }}
        >
          {open ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>

      {open && (
        <div
          style={{
            borderTop: "1px solid var(--border-subtle)",
            background: "var(--bg-base)",
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} style={{ padding: "6px 0", color: "var(--text-primary)" }}>
              {l.label}
            </Link>
          ))}
          <div style={{ display: "flex", gap: 10, paddingTop: 8 }}>
            <Link href="/login" className="btn btn-secondary btn-sm" style={{ flex: 1 }}>Sign in</Link>
            <Link href="/register" className="btn btn-primary btn-sm" style={{ flex: 1 }}>Get started</Link>
          </div>
        </div>
      )}

      <style jsx>{`
        @media (max-width: 860px) {
          .desktop-nav { display: none !important; }
          .mobile-menu-btn { display: inline-flex !important; }
        }
      `}</style>
    </header>
  );
}
