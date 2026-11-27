"use client";

import Link from "next/link";
import { useWallet } from "@/lib/wallet";
import { useOrders } from "@/lib/hooks";
import { assetCode, formatAmount, formatDateTime, shortAddress, splitAmount } from "@/lib/format";
import type { Order, Role } from "@/lib/orders";
import { Button, Card, Skeleton } from "./ui";

interface Entry {
  key: string;
  order: Order;
  kind: "Locked" | "Released" | "Refunded";
  at: number;
}

export function Payments({ role }: { role: Role }) {
  const { address, ready, openConnect } = useWallet();
  const { orders } = useOrders(role, address);
  const base = role === "buyer" ? "/buy" : "/supply";

  if (!ready) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32" />
      </div>
    );
  }

  if (!address) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Payments</h1>
        <p className="text-sm text-muted">Connect a wallet to see every lock, release and refund.</p>
        <Button onClick={() => openConnect("To see your payments")}>Connect wallet</Button>
      </div>
    );
  }

  const entries: Entry[] = [];
  for (const o of orders ?? []) {
    if (o.fundedAt) entries.push({ key: `${o.id}-l`, order: o, kind: "Locked", at: o.fundedAt });
    if (o.status === "Released" && o.settledAt) entries.push({ key: `${o.id}-r`, order: o, kind: "Released", at: o.settledAt });
    if (o.status === "Refunded" && o.settledAt) entries.push({ key: `${o.id}-f`, order: o, kind: "Refunded", at: o.settledAt });
  }
  entries.sort((a, b) => b.at - a.at);

  const sum = (k: Entry["kind"]) => entries.filter((e) => e.kind === k && assetCode(e.order.token) === "TUSDC").reduce((a, e) => a + e.order.amount, 0n);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{role === "buyer" ? "Payment history" : "Payments received"}</h1>
        <p className="text-sm text-muted">Every lock, release and refund, read from the escrow contract.</p>
      </header>

      <Card className="grid grid-cols-1 sm:grid-cols-3">
        {(
          [
            [role === "buyer" ? "Locked into escrow" : "Locked for you", sum("Locked"), ""],
            [role === "buyer" ? "Released to suppliers" : "Paid to you", sum("Released"), "text-green"],
            [role === "buyer" ? "Refunded to you" : "Refunded to buyers", sum("Refunded"), ""],
          ] as const
        ).map(([label, v, tone], i) => {
          const [w, d] = splitAmount(v);
          return (
            <div key={label} className={`flex flex-col gap-2 p-6 ${i < 2 ? "border-b border-hairline sm:border-r sm:border-b-0" : ""}`}>
              <span className="text-[13px] text-muted">{label}</span>
              <span className="flex items-baseline gap-1.5"><span className={`font-serif text-[44px] leading-none ${tone}`}>{w}<span className="text-muted">{d}</span></span><span className="font-mono text-xs text-muted">TUSDC</span></span>
            </div>
          );
        })}
      </Card>

      <Card className="overflow-hidden">
        {orders === null ? (
          <div className="flex flex-col gap-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : entries.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <h2 className="text-lg font-semibold">No payments yet</h2>
            <p className="mt-2 text-sm text-muted">Locks, releases and refunds will appear here.</p>
          </div>
        ) : (
          <ul>
            {entries.map((e) => {
              const party = role === "buyer" ? e.order.supplier : e.order.buyer;
              const incoming = (role === "buyer" && e.kind === "Refunded") || (role === "supplier" && e.kind === "Released");
              const sign = role === "buyer" && e.kind === "Locked" ? "−" : incoming ? "+" : "";
              return (
                <li key={e.key}>
                  <Link href={`${base}/orders/${e.order.id}`} className="grid grid-cols-[36px_1fr_auto] items-center gap-4 border-t border-hairline px-5 py-3.5 text-text no-underline first:border-t-0 hover:bg-raised/50 sm:grid-cols-[36px_1.6fr_1fr_auto]">
                    <span className={`flex size-8 items-center justify-center rounded-[10px] ${e.kind === "Released" ? "bg-green-tint text-green" : e.kind === "Refunded" ? "bg-neutral-tint text-neutral" : "bg-accent-tint text-accent"}`}>
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                        <path d={e.kind === "Released" ? "M3 8h10M9 4l4 4-4 4" : e.kind === "Refunded" ? "M6 4L3 7l3 3M3 7h6.5a3.5 3.5 0 0 1 0 7H7" : "M4.5 7h7a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12.5v-4A1.5 1.5 0 0 1 4.5 7zM5.5 7V5a2.5 2.5 0 0 1 5 0v2"} />
                      </svg>
                    </span>
                    <span className="flex flex-col gap-0.5"><span className="text-sm font-medium">{e.kind} · {shortAddress(party)}</span><span className="font-mono text-[12.5px] text-muted">{e.order.reference}</span></span>
                    <span className="hidden text-[13px] text-subtle sm:block">{formatDateTime(e.at)}</span>
                    <span className={`tabular text-right text-sm font-medium whitespace-nowrap ${e.kind === "Released" ? "text-green" : ""}`}>{sign}{formatAmount(e.order.amount)} <span className="font-mono text-xs font-normal text-muted">{assetCode(e.order.token)}</span></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
