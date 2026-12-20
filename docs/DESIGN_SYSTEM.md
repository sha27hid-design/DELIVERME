# DELIVERME — Design System Specification

## 1. Brand Essence
- **Tone:** Precision engineering, calm authority, international logistics technology.
- **Inspiration:** Modern aerospace telemetry meets editorial SaaS clarity — never noisy neon or generic template aesthetics.

## 2. Color Palette (Midnight / Graphite / Electric Cyan)

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--bg-void` | `#04070D` | Root canvas, hero backdrop, deep map surround |
| `--bg-base` | `#080D18` | Primary page background |
| `--bg-elevated` | `#0E1525` | Cards, panels, drawers, tables |
| `--bg-graphite` | `#141D2F` | Interactive hover surface, inputs, secondary containers |
| `--border-subtle` | `rgba(148, 163, 184, 0.12)` | Dividers, hairline borders |
| `--border-strong` | `rgba(148, 163, 184, 0.24)` | Active inputs, focus frames |
| `--text-primary` | `#F1F5F9` | Headlines, high-contrast copy |
| `--text-secondary` | `#94A3B8` | Body descriptions, metadata |
| `--text-muted` | `#64748B` | Captions, axis labels, disabled states |
| `--accent-cyan` | `#06B6D4` | Primary action, live telemetry, active routes |
| `--accent-cyan-bright` | `#22D3EE` | Hover highlight, active focus ring |
| `--accent-blue` | `#3B82F6` | Restrained secondary accent, merchant/route alt |
| `--status-success` | `#10B981` | Delivered, online, verified |
| `--status-warning` | `#F59E0B` | Pending, approaching SLA, demo notice |
| `--status-danger` | `#EF4444` | Delayed, failed, emergency SOS |

## 3. Typography
- **Display / Headings:** `Space Grotesk` (weights 500, 600, 700), tight tracking (`-0.03em` to `-0.015em`).
- **Body / UI / Tables:** `Inter` (weights 400, 500, 600), tabular numerals (`font-variant-numeric: tabular-nums`) for all live KPIs, ETAs, coordinates, and currency figures.
- **Mono / Codes / Telemetry:** `JetBrains Mono` / system monospace for tracking codes (`DLM-1001`), OTPs, API keys, coordinates.

## 4. Layout & Surface Rules
- Controlled whitespace with a 4px spatial scale (`--space-1` through `--space-16`).
- Refined glassmorphism reserved **exclusively** for floating map overlays and sticky navigation headers (`backdrop-filter: blur(14px)` with `rgba(8, 13, 24, 0.78)`).
- Solid matte graphite surfaces for data tables, forms, and long-form reading.
- No purple accents, no gradient headline spam, no decorative background grids, no unnecessary nested borders.

## 5. Motion & Accessibility
- Fast cubic-bezier easing: `cubic-bezier(0.22, 1, 0.36, 1)`.
- Respects `prefers-reduced-motion: reduce`.
- Button press feedback (`transform: scale(0.985)`).
- Live animated transitions for map cameras, courier markers, route reveals, drawers, and modals.
- WCAG AA contrast maintained on all primary text and controls; keyboard focus rings clearly visible in cyan.
