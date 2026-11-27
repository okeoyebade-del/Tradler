"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { useWallet } from "@/lib/wallet";
import { useOrders } from "@/lib/hooks";
import { assetCode, formatAmount, relativeTime, shortAddress } from "@/lib/format";
import { canRelease, isLocked, isTerminal, needsAction, reviewEnded, statusLabel, type Order, type Role } from "@/lib/orders";
import { Amount, ButtonLink, Card, Identicon, Skeleton, StatusDot } from "./ui";
import { BalanceHero, HowSteps, LiveFeed, NeedsYou } from "./DashboardParts";

type Filter = "all" | "action" | "escrow" | "done";

function nextStep(o: Order, role: Role): { label: string; action: boolean } {
  const amt = `${formatAmount(o.amount)} ${assetCode(o.token)}`;
  if (role === "buyer") {
    switch (o.status) {
      case "Created": return { label: `Lock ${amt}`, action: true };
      case "Funded": return { label: "Supplier to start", action: false };
      case "Processing": return { label: "Supplier preparing", action: false };
      case "Shipped": return { label: "Waiting for delivery", action: false };
      case "Delivered": return reviewEnded(o) ? { label: `Release ${amt}`, action: true } : { label: "Review delivery", action: true };
      case "Confirmed": return { label: `Release ${amt}`, action: true };
      default: return { label: "Done", action: false };
    }
  }
  switch (o.status) {
    case "Created": return { label: "Don't start yet", action: false };
    case "Funded": return { label: "Mark preparing", action: true };
    case "Processing": return { label: "Mark shipped", action: true };
    case "Shipped": return { label: "Mark delivered", action: true };
    case "Delivered": return canRelease(o) ? { label: `Release ${amt}`, action: true } : { label: "Buyer reviewing", action: false };
    case "Confirmed": return { label: `Release ${amt}`, action: true };
    default: return { label: "Done", action: false };
  }
}

const sumBy = (os: Order[], code: string, pick: (o: Order) => bigint) =>
  os.filter((o) => assetCode(o.token) === code).reduce((a, o) => a + pick(o), 0n);

export function Dashboard({ role }: { role: Role }) {
  const { address, ready, openConnect } = useWallet();
  const { orders, error } = useOrders(role, address);
  const [filter, setFilter] = useState<Filter>("all");
  const base = role === "buyer" ? "/buy" : "/supply";

  const stats = useMemo(() => {
    const os = orders ?? [];
    return {
      locked: sumBy(os.filter(isLocked), "TUSDC", (o) => o.escrowed),
      // Count the same orders the TUSDC total adds up, so "X TUSDC across N orders" is consistent.
      lockedCount: os.filter((o) => isLocked(o) && assetCode(o.token) === "TUSDC").length,
      needs: os.filter((o) => needsAction(o, role)),
      released: sumBy(os.filter((o) => o.status === "Released"), "TUSDC", (o) => o.amount),
      releasedCount: os.filter((o) => o.status === "Released").length,
      refunded: sumBy(os.filter((o) => o.status === "Refunded"), "TUSDC", (o) => o.amount),
      refundedCount: os.filter((o) => o.status === "Refunded").length,
    };
  }, [orders, role]);

  const connect = () => openConnect(role === "buyer" ? "To see your orders" : "To see orders sent to you");
  if (!ready) return <DashboardSkeleton />;

  const hero = (
    <BalanceHero
      role={role}
      address={address}
      locked={stats.locked}
      lockedCount={stats.lockedCount}
      needs={stats.needs.length}
      paid={stats.released}
      refunded={stats.refunded}
      onConnect={connect}
    />
  );

  if (!address) {
    return (
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 xl:col-start-1">{hero}</div>
        <div className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1"><LiveFeed role={role} /></div>
        <div className="min-w-0 xl:col-start-1"><HowSteps role={role} /></div>
      </div>
    );
  }

  const list = (orders ?? []).filter((o) =>
    filter === "all" ? true : filter === "action" ? needsAction(o, role) : filter === "escrow" ? isLocked(o) : isTerminal(o),
  );

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-6">
      {hero}

      <NeedsYou orders={stats.needs} role={role} base={base} nextLabel={(o) => nextStep(o, role).label} />

      {error ? <p role="alert" className="rounded-xl bg-red-tint p-3 text-sm">{error}</p> : null}

      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-medium">{role === "buyer" ? "Your orders" : "Orders sent to you"}</h2>
        {role === "buyer" ? <ButtonLink href="/buy/new" size="sm" variant="secondary" className="hidden lg:inline-flex">New order</ButtonLink> : null}
      </div>
      <Card className="overflow-hidden">
        <div role="group" aria-label="Filter orders" className="flex gap-1 overflow-x-auto border-b border-hairline px-3">
          {(
            [
              ["all", "All", (orders ?? []).length],
              ["action", role === "buyer" ? "Needs you" : "To do", stats.needs.length],
              ["escrow", "In escrow", stats.lockedCount],
              ["done", "Done", (orders ?? []).filter(isTerminal).length],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`relative h-12 flex-none px-2.5 text-[13.5px] font-medium ${filter === key ? "text-text" : "text-muted hover:text-text"}`}
            >
              {label} <span className={key === "action" && count ? "text-amber" : "text-subtle"}>{count}</span>
              {filter === key ? <motion.span layoutId={`filter-${role}`} className="absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-accent" /> : null}
            </button>
          ))}
        </div>

        {orders === null ? (
          <div className="flex flex-col gap-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : list.length === 0 ? (
          <Empty role={role} filtered={filter !== "all"} />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-[12.5px] text-subtle">
                    <th scope="col" className="px-5 py-3 font-medium">Order</th>
                    <th scope="col" className="px-5 py-3 font-medium">{role === "buyer" ? "Supplier" : "Buyer"}</th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">Amount</th>
                    <th scope="col" className="px-5 py-3 font-medium">Status</th>
                    <th scope="col" className="px-5 py-3 font-medium">Next step</th>
                    <th scope="col" className="px-5 py-3 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((o, i) => {
                    const s = statusLabel(o, role);
                    const n = nextStep(o, role);
                    const party = role === "buyer" ? o.supplier : o.buyer;
                    return (
                      <motion.tr key={String(o.id)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 6) * 0.03 }} className="h-14 border-t border-hairline hover:bg-raised/50">
                        <td className="px-5"><Link href={`${base}/orders/${o.id}`} className="font-mono text-[13px] no-underline hover:text-accent">{o.reference}</Link></td>
                        <td className="px-5"><span className="inline-flex items-center gap-2 font-mono text-[12.5px] text-muted"><Identicon address={party} size={16} />{shortAddress(party)}</span></td>
                        <td className="px-5 text-right"><Amount value={o.amount} code={assetCode(o.token)} /></td>
                        <td className="px-5"><StatusDot {...s} /></td>
                        <td className="px-5">
                          {n.action ? (
                            <Link href={`${base}/orders/${o.id}`} className="inline-flex h-8 items-center rounded-[10px] bg-accent-solid px-3 text-[13px] font-medium text-white no-underline hover:bg-accent-solid-hover">{n.label}</Link>
                          ) : (
                            <span className="text-[13px] text-muted">{n.label}</span>
                          )}
                        </td>
                        <td className="px-5 text-[13px] whitespace-nowrap text-subtle">{relativeTime(o.createdAt)}</td>
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* Phone cards */}
            <ul className="flex flex-col gap-2 p-3 md:hidden">
              {list.map((o) => {
                const s = statusLabel(o, role);
                const party = role === "buyer" ? o.supplier : o.buyer;
                return (
                  <li key={String(o.id)}>
                    <Link href={`${base}/orders/${o.id}`} className="grid grid-cols-[40px_1fr_auto] items-center gap-3 rounded-2xl border border-border bg-bg p-3.5 text-text no-underline">
                      <span className="flex size-10 items-center justify-center rounded-xl bg-raised"><Identicon address={party} size={22} /></span>
                      <span className="flex min-w-0 flex-col gap-1"><span className="truncate font-mono text-[13px]">{o.reference}</span><StatusDot {...s} /></span>
                      <span className="flex flex-col items-end gap-1"><Amount value={o.amount} code="" /><span className="font-mono text-[11.5px] text-subtle">{assetCode(o.token)}</span></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>
      </div>
      <LiveFeed role={role} />
    </div>
  );
}

function Empty({ role, filtered }: { role: Role; filtered: boolean }) {
  if (filtered) return <p className="p-8 text-center text-sm text-muted">Nothing here right now.</p>;
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <h2 className="text-lg font-semibold">{role === "buyer" ? "No orders yet" : "Nothing to ship yet"}</h2>
      <p className="max-w-sm text-sm leading-relaxed text-muted">
        {role === "buyer" ? "Create an order and lock the payment. Your supplier sees it right away." : "When a buyer locks a payment for you, it shows up here. Share your wallet address with your buyers."}
      </p>
      {role === "buyer" ? <ButtonLink href="/buy/new">New order</ButtonLink> : null}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-[300px] rounded-[28px]" />
      <Skeleton className="h-64" />
    </div>
  );
}
