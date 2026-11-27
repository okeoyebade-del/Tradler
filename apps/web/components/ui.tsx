"use client";

import Link from "next/link";
import { useState } from "react";
import { splitAmount, shortAddress, formatAmount } from "@/lib/format";
import type { Hue } from "@/lib/orders";

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" fill="#16161D" stroke="#2A2A35" />
      <rect x="5.5" y="9" width="4.75" height="4" rx="2" fill="#F2F2F5" />
      <rect x="21.75" y="9" width="4.75" height="4" rx="2" fill="#F2F2F5" />
      <circle cx="16" cy="11" r="3.25" fill="#8B8BFF" />
      <rect x="14" y="16.75" width="4" height="8.25" rx="2" fill="#F2F2F5" />
    </svg>
  );
}

export function Logo({ href = "/", role }: { href?: string; role?: "Buying" | "Supplying" }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 text-text no-underline">
      <LogoMark />
      <span className="text-xl font-semibold tracking-[-0.035em]">tradler</span>
      {role ? <RoleTag>{role}</RoleTag> : null}
    </Link>
  );
}

export function RoleTag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-[22px] items-center rounded-md border border-border bg-raised px-2 text-xs font-medium text-muted">{children}</span>
  );
}

const HUE: Record<Hue, { pill: string; dot: string }> = {
  neutral: { pill: "bg-neutral-tint text-neutral", dot: "bg-neutral-dot" },
  indigo: { pill: "bg-accent-tint text-accent", dot: "bg-[#7B7BFF]" },
  amber: { pill: "bg-amber-tint text-amber", dot: "bg-amber" },
  green: { pill: "bg-green-tint text-green", dot: "bg-green" },
};

export function StatusPill({ label, hue }: { label: string; hue: Hue }) {
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[12.5px] font-medium ${HUE[hue].pill}`}>
      <StatusIcon hue={hue} label={label} />
      {label}
    </span>
  );
}

export function StatusDot({ label, hue }: { label: string; hue: Hue }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-[13px]">
      <span className={`size-[7px] flex-none rounded-full ${HUE[hue].dot}`} />
      {label}
    </span>
  );
}

function StatusIcon({ hue, label }: { hue: Hue; label: string }) {
  const p = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, "aria-hidden": true };
  if (hue === "green") return <svg {...p}><circle cx="8" cy="8" r="6" /><path d="M5.2 8.3l1.9 1.9 3.7-3.9" /></svg>;
  if (label.startsWith("Ready")) return <svg {...p}><rect x="3" y="7" width="10" height="7" rx="2" /><path d="M5.5 7V5a2.5 2.5 0 0 1 4.9-.7" /></svg>;
  if (hue === "amber") return <svg {...p}><circle cx="8" cy="8" r="6" /><path d="M8 5v3l2 1.5" /></svg>;
  if (label === "Shipped") return <svg {...p}><path d="M8 2A6 6 0 1 1 2.8 11" /></svg>;
  if (label === "Preparing") return <svg {...p}><circle cx="8" cy="8" r="6" opacity={0.3} /><path d="M8 2A6 6 0 0 1 13.2 11" /></svg>;
  if (hue === "indigo") return <LockIcon size={14} />;
  if (label.startsWith("Refunded")) return <svg {...p}><path d="M6 4L3 7l3 3M3 7h6.5a3.5 3.5 0 0 1 0 7H7" /></svg>;
  if (label === "Cancelled") return <svg {...p}><circle cx="8" cy="8" r="6" /><path d="M4.5 11.5l7-7" /></svg>;
  return <svg {...p} strokeDasharray="2 2.4"><circle cx="8" cy="8" r="6" /></svg>;
}

export function LockIcon({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" className={className}>
      <rect x="3" y="7" width="10" height="7" rx="2" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

/** Hero amount: serif figure, muted decimals, mono asset code. */
export function BigAmount({ value, code, size = 48 }: { value: bigint; code: string; size?: number }) {
  const [whole, dec] = splitAmount(value);
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="font-serif leading-none tracking-[-0.02em]" style={{ fontSize: size }}>
        {whole}
        <span className="text-muted">{dec}</span>
      </span>
      <span className="font-mono text-xs tracking-[0.04em] text-muted">{code}</span>
    </span>
  );
}

export function Amount({ value, code, className = "" }: { value: bigint; code: string; className?: string }) {
  return (
    <span className={`tabular whitespace-nowrap font-medium ${className}`}>
      {formatAmount(value)} <span className="font-mono text-xs font-normal text-muted">{code}</span>
    </span>
  );
}

/** 4×4 indigo identicon derived from an address. */
export function Identicon({ address, size = 18, round = false }: { address: string; size?: number; round?: boolean }) {
  const shades = ["#3D3DB8", "#5B5BF0", "#8B8BFF", "#B8B8FF"];
  let h = 0;
  for (const c of address) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const cells: { x: number; y: number; c: string }[] = [];
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 2; x++) {
      const v = (h >>> ((y * 2 + x) * 2)) & 3;
      cells.push({ x, y, c: shades[v] }, { x: 3 - x, y, c: shades[v] });
    }
  return (
    <svg width={size} height={size} viewBox="0 0 4 4" shapeRendering="crispEdges" aria-hidden="true" className="flex-none" style={{ borderRadius: round ? "50%" : size / 3 }}>
      {cells.map((cell, i) => (
        <rect key={i} x={cell.x} y={cell.y} width="1" height="1" fill={cell.c} />
      ))}
    </svg>
  );
}

export function AddressChip({ address, label }: { address: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy address ${shortAddress(address)}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(address);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        } catch {
          /* clipboard blocked */
        }
      }}
      className="inline-flex h-8 items-center gap-2 rounded-full border border-hairline bg-raised pr-2.5 pl-1.5 font-mono text-[12.5px] text-text hover:border-border"
    >
      <Identicon address={address} />
      {copied ? "Copied" : label ?? shortAddress(address)}
    </button>
  );
}

const BTN = {
  primary: "bg-accent-solid text-white shadow-[inset_0_1px_0_#FFFFFF1F] hover:bg-accent-solid-hover",
  secondary: "border border-border bg-raised text-text hover:bg-raised-2",
  ghost: "text-muted hover:text-text hover:bg-raised",
  danger: "border border-border bg-raised text-red hover:bg-raised-2",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BTN; size?: "sm" | "md" | "lg" }) {
  const h = size === "sm" ? "h-8 px-3 text-[13px]" : size === "lg" ? "h-12 px-5 text-[15px]" : "h-10 px-4 text-sm";
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-[10px] font-medium transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 ${h} ${BTN[variant]} ${className}`}
    />
  );
}

export function ButtonLink({ href, variant = "primary", size = "md", className = "", children }: { href: string; variant?: keyof typeof BTN; size?: "sm" | "md" | "lg"; className?: string; children: React.ReactNode }) {
  const h = size === "sm" ? "h-8 px-3 text-[13px]" : size === "lg" ? "h-12 px-5 text-[15px]" : "h-10 px-4 text-sm";
  return (
    <Link href={href} className={`inline-flex items-center justify-center gap-2 rounded-[10px] font-medium no-underline transition-[transform,background-color] duration-150 active:scale-[0.97] ${h} ${BTN[variant]} ${className}`}>
      {children}
    </Link>
  );
}

export function Card({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <section className={`rounded-2xl border border-border bg-surface ${className}`}>{children}</section>;
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <span aria-hidden="true" className="inline-block animate-[tr-spin_0.9s_linear_infinite] rounded-full border-[1.5px] border-accent border-r-transparent" style={{ width: size, height: size }} />;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <span className={`block animate-pulse rounded-lg bg-raised ${className}`} />;
}
