"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRecent } from "@/lib/hooks";
import { ESCROW_CONTRACT_ID, EXPLORER } from "@/lib/config";
import { accountUrl, assetCode, formatAmount, relativeTime, shortAddress, splitAmount } from "@/lib/format";
import { statusLabel, type Order, type Role } from "@/lib/orders";
import { Identicon, LockIcon, Skeleton, StatusDot } from "./ui";

const ease = [0.22, 1, 0.36, 1] as const;

/* ───────────── Balance hero ───────────── */

const I = {
  plus: "M8 3v10M3 8h10",
  swap: "M2 5.5h10M9 2.5l3 3-3 3M14 10.5H4M7 7.5l-3 3 3 3",
  copy: "M5.5 5.5V3.5a1.5 1.5 0 0 1 1.5-1.5h5.5A1.5 1.5 0 0 1 14 3.5V9a1.5 1.5 0 0 1-1.5 1.5h-2M3.5 5.5H9A1.5 1.5 0 0 1 10.5 7v5.5A1.5 1.5 0 0 1 9 14H3.5A1.5 1.5 0 0 1 2 12.5V7a1.5 1.5 0 0 1 1.5-1.5z",
  check: "M3.5 8.5l3 3 6-7",
  out: "M9 2.5h4.5V7M13.5 2.5L7 9M11.5 9.5v3a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 4 4.5h3",
  wallet: "M2.5 5a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 13.5 5v6a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 11zM10.5 8h.01M2.5 6h11",
};
const Icon = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

function QuickAction({ label, d, href, onClick, external, primary }: { label: string; d: string; href?: string; onClick?: () => void; external?: boolean; primary?: boolean }) {
  const circle = `flex size-12 items-center justify-center rounded-full transition-transform duration-150 group-active:scale-90 ${primary ? "bg-accent-solid text-white shadow-[inset_0_1px_0_#FFFFFF1F] group-hover:bg-accent-solid-hover" : "border border-border bg-raised text-text group-hover:bg-raised-2"}`;
  const inner = (
    <>
      <span className={circle}><Icon d={d} /></span>
      <span className="text-[12px] text-muted group-hover:text-text">{label}</span>
    </>
  );
  const cls = "group flex w-16 flex-col items-center gap-2 text-center no-underline";
  if (href && external) return <a href={href} target="_blank" rel="noreferrer" className={cls}>{inner}</a>;
  if (href) return <Link href={href} className={cls}>{inner}</Link>;
  return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

export function BalanceHero({
  role,
  address,
  locked,
  lockedCount,
  needs,
  paid,
  refunded,
  onConnect,
}: {
  role: Role;
  address: string | null;
  locked: bigint;
  lockedCount: number;
  needs: number;
  paid: bigint;
  refunded: bigint;
  onConnect: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [whole, dec] = splitAmount(locked);
  const base = role === "buyer" ? "/buy" : "/supply";
  const copy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease }}
      className="relative overflow-hidden rounded-[28px] border border-border bg-surface"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 -right-24 size-[520px] animate-[tr-drift_30s_linear_infinite] rounded-full bg-[radial-gradient(closest-side,#5B5BF0,transparent)] opacity-30" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -left-24 size-[420px] rounded-full bg-[radial-gradient(closest-side,#8B8BFF,transparent)] opacity-[0.08]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(#FFFFFF05_1px,transparent_1px),linear-gradient(90deg,#FFFFFF05_1px,transparent_1px)] bg-[size:28px_28px] [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />

      <div className="relative flex flex-col gap-7 p-6 lg:p-8">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-[13px] text-muted">
            <span className="flex size-7 items-center justify-center rounded-lg bg-accent-tint text-accent"><LockIcon size={14} /></span>
            {address ? (role === "buyer" ? "You have in escrow" : "Locked for you") : role === "buyer" ? "Buyer app" : "Supplier app"}
          </span>
          {address ? (
            <span className="flex items-center gap-1.5 rounded-full border border-hairline bg-bg/60 py-1 pr-2.5 pl-1 font-mono text-[11.5px] text-muted backdrop-blur">
              <Identicon address={address} size={16} round />
              {shortAddress(address)}
            </span>
          ) : null}
        </div>

        {address ? (
          <div className="flex flex-col gap-2">
            <motion.span key={String(locked)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }} className="flex items-baseline gap-2">
              <span className="font-serif text-[64px] leading-[0.9] tracking-[-0.02em] lg:text-[84px]">
                {whole}
                <span className="text-muted">{dec}</span>
              </span>
              <span className="font-mono text-sm text-muted">TUSDC</span>
            </motion.span>
            <span className="text-[13px] text-subtle">
              across {lockedCount} {lockedCount === 1 ? "order" : "orders"}
              {needs ? <> · <span className="text-amber">{needs} {role === "buyer" ? "need you" : "to do"}</span></> : null}
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <span className="font-serif text-[44px] leading-[0.95] tracking-[-0.02em] lg:text-[60px]">
              {role === "buyer" ? <>Pay suppliers <em className="text-accent-hover">safely</em>.</> : <>Get paid for <em className="text-accent-hover">every</em> delivery.</>}
            </span>
            <span className="max-w-[460px] text-[15px] leading-relaxed text-muted">
              {role === "buyer"
                ? "Lock the payment in escrow. It's released when the goods arrive, or refunded if the order is cancelled."
                : "See the money is locked before you start. Mark progress, add a delivery note, then release the payment once the buyer confirms."}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex gap-3 sm:gap-5">
            {address ? (
              <>
                {role === "buyer" ? <QuickAction label="New order" d={I.plus} href="/buy/new" primary /> : null}
                <QuickAction label="Payments" d={I.swap} href={`${base}/payments`} />
                <QuickAction label={copied ? "Copied" : "Address"} d={copied ? I.check : I.copy} onClick={copy} />
                <QuickAction label="Explorer" d={I.out} href={accountUrl(address)} external />
              </>
            ) : (
              <>
                <QuickAction label="Connect" d={I.wallet} onClick={onConnect} primary />
                {role === "buyer" ? <QuickAction label="New order" d={I.plus} href="/buy/new" /> : null}
                <QuickAction label="Contract" d={I.out} href={`${EXPLORER}/contract/${ESCROW_CONTRACT_ID}`} external />
              </>
            )}
          </div>
          {address ? (
            <dl className="flex gap-6 text-right">
              <div className="flex flex-col gap-1">
                <dt className="text-[12px] text-subtle">{role === "buyer" ? "Paid out" : "Paid to you"}</dt>
                <dd className="tabular text-[15px] font-medium text-green">{formatAmount(paid)} <span className="font-mono text-[10.5px] font-normal text-subtle">TUSDC</span></dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-[12px] text-subtle">Refunded</dt>
                <dd className="tabular text-[15px] font-medium">{formatAmount(refunded)} <span className="font-mono text-[10.5px] font-normal text-subtle">TUSDC</span></dd>
              </div>
            </dl>
          ) : null}
        </div>
      </div>
    </motion.section>
  );
}

/* ───────────── Needs-you carousel ───────────── */

export function NeedsYou({ orders, role, base, nextLabel }: { orders: Order[]; role: Role; base: string; nextLabel: (o: Order) => string }) {
  if (!orders.length) return null;
  return (
    <section aria-label={role === "buyer" ? "Needs you" : "To do"} className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-[15px] font-medium">
        <span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-full bg-amber opacity-60" /><span className="relative size-2 rounded-full bg-amber" /></span>
        {role === "buyer" ? "Needs you" : "To do"}
        <span className="text-subtle">{orders.length}</span>
      </h2>
      <div className="-mx-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-1 [scrollbar-width:none] md:mx-0 md:px-0">
        {orders.map((o, i) => {
          const party = role === "buyer" ? o.supplier : o.buyer;
          return (
            <motion.div key={String(o.id)} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06, duration: 0.4, ease }} className="snap-start">
              <Link
                href={`${base}/orders/${o.id}`}
                className="flex w-[260px] flex-none flex-col gap-4 rounded-[20px] border border-[#F5B94033] bg-[linear-gradient(160deg,#F5B94014,transparent_60%)] p-4 text-text no-underline transition-colors hover:border-[#F5B94066]"
              >
                <span className="flex items-center justify-between">
                  <span className="flex items-center gap-2"><Identicon address={party} size={20} round /><span className="font-mono text-[12px] text-muted">{shortAddress(party)}</span></span>
                  <span className="font-mono text-[11.5px] text-subtle">{o.reference.length > 14 ? `${o.reference.slice(0, 14)}…` : o.reference}</span>
                </span>
                <span className="flex items-baseline gap-1.5">
                  <span className="font-serif text-[34px] leading-none">{splitAmount(o.amount)[0]}<span className="text-muted">{splitAmount(o.amount)[1]}</span></span>
                  <span className="font-mono text-[11px] text-muted">{assetCode(o.token)}</span>
                </span>
                <span className="inline-flex h-9 items-center justify-center rounded-[10px] bg-accent-solid text-[13px] font-medium text-white shadow-[inset_0_1px_0_#FFFFFF1F]">{nextLabel(o)}</span>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

/* ───────────── Live feed (whole contract, public) ───────────── */

export function LiveFeed({ role }: { role: Role }) {
  const data = useRecent(10);
  const base = role === "buyer" ? "/buy" : "/supply";
  const released = (data?.orders ?? []).filter((o) => o.status === "Released" && assetCode(o.token) === "TUSDC").reduce((a, o) => a + o.amount, 0n);

  return (
    <section aria-label="Live on Tradler" className="flex flex-col overflow-hidden rounded-[24px] border border-border bg-surface">
      <header className="flex items-center justify-between border-b border-hairline px-5 py-4">
        <h2 className="flex items-center gap-2 text-[15px] font-medium">
          <span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-50" /><span className="relative size-2 rounded-full bg-accent" /></span>
          Live on Tradler
        </h2>
        <a href={`${EXPLORER}/contract/${ESCROW_CONTRACT_ID}`} target="_blank" rel="noreferrer" className="font-mono text-[11.5px] text-subtle no-underline hover:text-accent">{shortAddress(ESCROW_CONTRACT_ID)} ↗</a>
      </header>

      <div className="grid grid-cols-3 border-b border-hairline">
        {[
          ["Orders", data ? String(data.total) : null],
          ["TUSDC locked now", data ? formatAmount(data.lockedTUSDC) : null],
          ["TUSDC recently released", data ? formatAmount(released) : null],
        ].map(([label, v], i) => (
          <div key={label} className={`flex flex-col gap-1 px-4 py-3.5 ${i < 2 ? "border-r border-hairline" : ""}`}>
            <span className="text-[11.5px] text-subtle">{label}</span>
            {v === null ? <Skeleton className="h-5 w-14" /> : <span className="tabular truncate text-[15px] font-medium">{v}</span>}
          </div>
        ))}
      </div>

      {data === null ? (
        <div className="flex flex-col gap-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : data.orders.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted">No orders yet. Be the first.</p>
      ) : (
        <ul className="flex flex-col">
          <AnimatePresence initial={false}>
            {data.orders.map((o, i) => {
              const s = statusLabel(o, role);
              return (
                <motion.li key={String(o.id)} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04, duration: 0.35, ease }}>
                  <Link href={`${base}/orders/${o.id}`} className="grid grid-cols-[32px_1fr_auto] items-center gap-3 border-t border-hairline px-5 py-3 text-text no-underline first:border-t-0 hover:bg-raised/40">
                    <span className="relative flex">
                      <Identicon address={o.buyer} size={22} round />
                      <span className="absolute -right-1 -bottom-1 rounded-full ring-2 ring-surface"><Identicon address={o.supplier} size={13} round /></span>
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex items-center gap-1.5 font-mono text-[11.5px] text-muted">{shortAddress(o.buyer)} <span className="text-subtle">→</span> {shortAddress(o.supplier)}</span>
                      <StatusDot {...s} />
                    </span>
                    <span className="flex flex-col items-end gap-0.5">
                      <span className="tabular text-[13.5px] font-medium">{formatAmount(o.amount)} <span className="font-mono text-[10.5px] font-normal text-subtle">{assetCode(o.token)}</span></span>
                      <span className="text-[11px] text-subtle">{relativeTime(o.createdAt)}</span>
                    </span>
                  </Link>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

/* ───────────── How it works (compact) ───────────── */

export function HowSteps({ role }: { role: Role }) {
  const steps =
    role === "buyer"
      ? [["Create and lock", "One signature creates the order and locks the payment."], ["Supplier ships", "They see it's paid for, ship, and add a delivery note."], ["You confirm", "Check the goods, then release the payment."], ["Or cancel", "Before they start, cancel any time for a full refund."]]
      : [["See it's paid for", "Only start when an order says Payment locked."], ["Prepare and ship", "Mark each step. Add a tracking ref if you have one."], ["Add a delivery note", "Who received it, where, and the waybill."], ["Release your payment", "Once the buyer confirms, or their review period ends."]];
  return (
    <section aria-label="How it works" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {steps.map(([t, d], i) => (
        <motion.div key={t} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06, duration: 0.4, ease }} className="flex gap-3.5 rounded-[20px] border border-border bg-surface p-4">
          <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-accent-tint font-mono text-[12px] text-accent">0{i + 1}</span>
          <span className="flex flex-col gap-1"><strong className="text-sm font-medium">{t}</strong><span className="text-[13px] leading-normal text-muted">{d}</span></span>
        </motion.div>
      ))}
    </section>
  );
}
