import Link from "next/link";

export function BrandLogo({ size = "md", href = "/" }: { size?: "sm" | "md" | "lg"; href?: string }) {
  const iconDim = size === "lg" ? 34 : size === "sm" ? 24 : 28;
  const textSize = size === "lg" ? "1.25rem" : size === "sm" ? "0.95rem" : "1.05rem";

  return (
    <Link
      href={href}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        fontFamily: "var(--font-display)",
        fontWeight: 700,
        fontSize: textSize,
        letterSpacing: "-0.02em",
        color: "var(--text-primary)",
      }}
    >
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="36" height="36" rx="9" fill="#0E1525" stroke="rgba(6,182,212,0.45)" strokeWidth="1.5" />
        <path
          d="M9 18L18 9L27 18L18 27L9 18Z"
          stroke="#06B6D4"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M14 18L18 14L22 18L18 22L14 18Z"
          fill="#22D3EE"
        />
        <circle cx="27" cy="9" r="2.2" fill="#22D3EE" />
      </svg>
      <span>
        DELIVER<span style={{ color: "var(--accent-cyan-bright)" }}>ME</span>
      </span>
    </Link>
  );
}
