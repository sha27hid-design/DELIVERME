import Link from "next/link";
import { WifiOff } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export default function OfflinePage() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-void)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className="surface-card" style={{ maxWidth: 420, padding: 36, textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
          <BrandLogo />
        </div>
        <WifiOff size={32} color="#fbbf24" style={{ marginBottom: 12 }} />
        <h1 style={{ fontSize: "1.4rem", marginBottom: 8 }}>You&apos;re offline</h1>
        <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem", marginBottom: 20 }}>
          Live fleet telemetry and route calculation require an active network connection. Reconnect to resume tracking.
        </p>
        <Link href="/" className="btn btn-primary btn-sm">Retry connection</Link>
      </div>
    </div>
  );
}
