"use client";

import { motion, useReducedMotion } from "motion/react";
import { formatAmount, shortAddress } from "@/lib/format";
import type { Order } from "@/lib/orders";
import { Identicon, LockIcon } from "./ui";

type Where = "buyer" | "escrow" | "supplier" | "refunded" | "none";

function whereIsMoney(o: Order): Where {
  if (o.status === "Released") return "supplier";
  if (o.status === "Refunded") return "refunded";
  if (o.status === "Cancelled") return "none";
  if (o.escrowed > 0n) return "escrow";
  return "buyer";
}

const COPY: Record<Where, string> = {
  buyer: "Still in the buyer's wallet. Nothing is locked yet.",
  escrow: "Locked in the escrow contract. It can only go to the supplier, or back to the buyer.",
  supplier: "Paid to the supplier. This order is settled.",
  refunded: "Returned to the buyer. This order is settled.",
  none: "Cancelled before any payment was locked.",
};

function Party({ addr, label, active, tone, viewer }: { addr: string; label: string; active: boolean; tone: string; viewer?: string | null }) {
  return (
    <span className="flex w-[72px] flex-col items-center gap-1.5">
      <motion.span
        className="flex size-12 items-center justify-center rounded-2xl border bg-raised"
        animate={{ borderColor: active ? tone : "#2A2A35", boxShadow: active ? `0 0 0 4px ${tone}22` : "0 0 0 0px #0000" }}
      >
        <Identicon address={addr} size={22} />
      </motion.span>
      <span className="text-[11.5px] text-subtle">{viewer === addr ? "You" : label}</span>
      <span className="font-mono text-[10.5px] text-muted">{shortAddress(addr)}</span>
    </span>
  );
}

/** Buyer → Escrow → Supplier, with the money shown where it is right now. */
export function MoneyFlow({ order: o, code, viewer }: { order: Order; code: string; viewer?: string | null }) {
  const where = whereIsMoney(o);
  const still = useReducedMotion();
  const pos = where === "supplier" ? 2 : where === "escrow" ? 1 : where === "none" ? -1 : 0;
  const tone = where === "supplier" ? "#4CD490" : where === "escrow" ? "#8B8BFF" : "#9A9AAD";

  return (
    <div className="relative flex flex-col gap-5 overflow-hidden rounded-[20px] border border-border bg-surface p-5">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 size-56 -translate-x-1/2 rounded-full opacity-25" style={{ background: `radial-gradient(closest-side, ${tone}, transparent)` }} />
      <div className="relative flex items-baseline justify-between">
        <span className="text-[13px] text-muted">Where the money is</span>
        <span className="tabular text-sm font-medium">
          {formatAmount(o.amount)} <span className="font-mono text-[11px] text-muted">{code}</span>
        </span>
      </div>

      <div className="relative flex items-start justify-between">
        <Party addr={o.buyer} label="Buyer" active={pos === 0} tone={tone} viewer={viewer} />
        <span className="relative mt-6 h-0.5 flex-1 rounded bg-raised-2">
          <motion.span className="absolute inset-y-0 left-0 rounded bg-accent" initial={false} animate={{ width: pos >= 1 ? "100%" : "0%" }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} />
          {where === "escrow" && !still ? (
            <motion.span className="absolute -top-[3px] size-2 rounded-full bg-accent" animate={{ left: ["0%", "100%"], opacity: [0, 1, 0] }} transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }} />
          ) : null}
        </span>
        <span className="flex w-[72px] flex-col items-center gap-1.5">
          <motion.span
            className="flex size-12 items-center justify-center rounded-2xl border"
            animate={{
              borderColor: pos === 1 ? "#7B7BFF88" : "#2A2A35",
              backgroundColor: pos === 1 ? "#7B7BFF1F" : "#1B1B22",
              color: pos === 1 ? "#8B8BFF" : "#82829A",
              scale: pos === 1 && !still ? [1, 1.06, 1] : 1,
            }}
            transition={{ scale: { duration: 2.4, repeat: pos === 1 && !still ? Infinity : 0 } }}
          >
            <LockIcon size={20} />
          </motion.span>
          <span className="text-[11.5px] text-subtle">Escrow</span>
          <span className="tabular text-[10.5px] text-muted">{formatAmount(o.escrowed)}</span>
        </span>
        <span className="relative mt-6 h-0.5 flex-1 rounded bg-raised-2">
          <motion.span className="absolute inset-y-0 left-0 rounded bg-green" initial={false} animate={{ width: pos === 2 ? "100%" : "0%" }} transition={{ duration: 0.7, delay: 0.2, ease: [0.22, 1, 0.36, 1] }} />
        </span>
        <Party addr={o.supplier} label="Supplier" active={pos === 2} tone={tone} viewer={viewer} />
      </div>

      <p className="relative text-[13px] leading-relaxed text-muted">{COPY[where]}</p>
    </div>
  );
}
