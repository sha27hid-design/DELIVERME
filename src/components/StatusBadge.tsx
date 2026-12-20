export function StatusBadge({ status }: { status: string }) {
  const s = (status || "").toUpperCase();
  let cls = "badge-slate";
  if (["DELIVERED", "VERIFIED", "APPROVED", "PAID", "AVAILABLE", "ONLINE", "RESOLVED", "ACTIVE"].includes(s)) {
    cls = "badge-green";
  } else if (["IN_TRANSIT", "PICKED_UP", "ASSIGNED", "BUSY", "IN_PROGRESS", "PROCESSING"].includes(s)) {
    cls = "badge-cyan";
  } else if (["PENDING", "PENDING_VERIFICATION", "SCHEDULED", "ISSUED", "OPEN", "ARRIVED_PICKUP"].includes(s)) {
    cls = "badge-amber";
  } else if (["DELAYED", "FAILED", "CANCELLED", "REJECTED", "SUSPENDED", "CRITICAL", "SOS"].includes(s)) {
    cls = "badge-red";
  } else if (["HIGH", "EXPRESS", "INSTANT", "ENTERPRISE"].includes(s)) {
    cls = "badge-blue";
  }

  return <span className={`badge ${cls}`}>{s.replaceAll("_", " ")}</span>;
}

export function DemoBadge({ label = "DEMO MODE · Simulated GPS" }: { label?: string }) {
  return (
    <span
      className="badge badge-amber"
      style={{
        fontSize: "0.68rem",
        letterSpacing: "0.05em",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
      }}
      title="This view displays clearly separated demonstration data for client presentation."
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: "#fbbf24",
          display: "inline-block",
        }}
      />
      {label}
    </span>
  );
}
