"use client";

import Link from "next/link";
import { use, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useWallet } from "@/lib/wallet";
import { useTx } from "@/lib/tx";
import { useNow, useOrder } from "@/lib/hooks";
import { ESCROW_CONTRACT_ID, EXPLORER } from "@/lib/config";
import { assetCode, formatAmount, formatDateTime, formatDuration, shortAddress, txUrl, shortHash } from "@/lib/format";
import { buyerCancelBlock, canRelease, reviewClosesAt, reviewEnded, statusLabel, supplierCanCancel, type Order, type Role } from "@/lib/orders";
import { Tracker } from "./Tracker";
import { MoneyFlow } from "./MoneyFlow";
import { HoldButton } from "./HoldButton";
import { AddressChip, BigAmount, Button, Card, Skeleton, StatusPill } from "./ui";

export function OrderDetail({ role, params }: { role: Role; params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const orderId = /^\d+$/.test(id) ? BigInt(id) : null;
  const { order, error, reload } = useOrder(orderId);
  const { address } = useWallet();
  const base = role === "buyer" ? "/buy" : "/supply";
  useNow(30_000);

  // A failed poll keeps the last good order on screen; only a never-loaded order counts as missing.
  if (orderId === null || (error && !order)) {
    return (
      <div className="flex flex-col items-start gap-4 py-12">
        <h1 className="text-xl font-semibold">Order not found</h1>
        <p className="text-sm text-muted">{error ?? "That isn't a valid order number."}</p>
        <Link href={base} className="text-sm text-accent">← Back to orders</Link>
      </div>
    );
  }
  if (!order) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-16 w-72" />
        <Skeleton className="h-48" />
      </div>
    );
  }

  const code = assetCode(order.token);
  const s = statusLabel(order, role);
  const mine = role === "buyer" ? order.buyer : order.supplier;
  const other = role === "buyer" ? order.supplier : order.buyer;
  const wrongParty = address !== null && address !== mine;

  return (
    <div className="flex flex-col gap-6">
      <Link href={base} className="text-[13px] text-muted no-underline hover:text-text">← Orders</Link>

      {wrongParty ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-neutral-tint p-4 text-sm">
          {address === other ? (
            <>
              <span>You&apos;re the {role === "buyer" ? "supplier" : "buyer"} on this order.</span>
              <Link href={`${role === "buyer" ? "/supply" : "/buy"}/orders/${order.id}`} className="font-medium text-accent">Open in {role === "buyer" ? "supplier" : "buyer"} app →</Link>
            </>
          ) : (
            <span>This wallet isn&apos;t part of this order. You can view it, but not act on it.</span>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-6">
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-mono text-xl font-medium">{order.reference}</h1>
              <motion.span key={s.label} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.18 }}>
                <StatusPill {...s} />
              </motion.span>
            </div>
            <span className="hidden lg:block"><BigAmount value={order.amount} code={code} size={64} /></span>
            <span className="lg:hidden"><BigAmount value={order.amount} code={code} size={48} /></span>
            <NextLine order={order} role={role} />
          </header>

          {!wrongParty ? <ActionCard order={order} role={role} onDone={reload} /> : null}

          <Card className="p-6">
            <h2 className="mb-5 text-base font-medium">Updates</h2>
            <Tracker order={order} role={role} viewer={address} />
          </Card>
        </div>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 lg:max-w-[360px] lg:pt-11">
          <MoneyFlow order={order} code={code} viewer={address} />
          <Card className="p-5">
            <h2 className="mb-3.5 text-sm font-medium">Details</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-[13px]">
              <dt className="text-subtle">Buyer</dt><dd className="text-right"><AddressChip address={order.buyer} /></dd>
              <dt className="text-subtle">Supplier</dt><dd className="text-right"><AddressChip address={order.supplier} /></dd>
              <dt className="text-subtle">Asset</dt><dd className="text-right font-mono">{code}</dd>
              <dt className="text-subtle">Deliver by</dt><dd className="text-right">{formatDateTime(order.deliveryDeadline)}</dd>
              <dt className="text-subtle">Review period</dt><dd className="text-right">{formatDuration(order.reviewPeriod)}</dd>
              {order.shipmentRef ? (<><dt className="text-subtle">Tracking</dt><dd className="text-right font-mono">{order.shipmentRef}</dd></>) : null}
              <dt className="text-subtle">On-chain ID</dt><dd className="text-right font-mono">#{String(order.id)}</dd>
            </dl>
          </Card>
          <a href={`${EXPLORER}/contract/${ESCROW_CONTRACT_ID}`} target="_blank" rel="noreferrer" className="text-center font-mono text-[12.5px] text-accent">Escrow contract {shortAddress(ESCROW_CONTRACT_ID)} ↗</a>
        </aside>
      </div>
    </div>
  );
}

function NextLine({ order: o, role }: { order: Order; role: Role }) {
  const other = shortAddress(role === "buyer" ? o.supplier : o.buyer);
  const now = useNow(30_000);
  let text = "";
  let amber = false;
  switch (o.status) {
    case "Created": text = role === "buyer" ? "Lock the payment to send this order." : "The buyer hasn't locked payment. Don't start yet."; break;
    case "Funded":
    case "Processing":
      text = now > o.deliveryDeadline ? (role === "buyer" ? "The delivery deadline passed. You can cancel for a full refund." : "The deadline passed. The buyer can now cancel.") : role === "buyer" ? `${other} delivers by ${formatDateTime(o.deliveryDeadline)}.` : `Deliver by ${formatDateTime(o.deliveryDeadline)}.`;
      amber = now > o.deliveryDeadline;
      break;
    case "Shipped": text = role === "buyer" ? `On its way. Due by ${formatDateTime(o.deliveryDeadline)}.` : "Mark it delivered, with a note, when it arrives."; break;
    case "Delivered":
      amber = true;
      text = reviewEnded(o) ? (role === "buyer" ? `Review period ended. ${other} can release the payment now.` : "The review period ended. You can release now.") : role === "buyer" ? `Review closes ${formatDateTime(reviewClosesAt(o))}.` : `The buyer reviews until ${formatDateTime(reviewClosesAt(o))}.`;
      break;
    case "Confirmed": amber = true; text = role === "buyer" ? `You or ${other} can release the payment.` : "The buyer confirmed. Release the payment to your wallet."; break;
    case "Released": text = role === "buyer" ? `Paid to ${other}. This order is closed.` : "Paid to your wallet. This order is closed."; break;
    case "Cancelled": text = "Cancelled before payment. Nothing moved."; break;
    case "Refunded": text = "Cancelled and refunded to the buyer in one transaction."; break;
  }
  return <p className={`text-sm ${amber ? "text-amber" : "text-muted"}`}>{text}</p>;
}

function utf8Len(s: string) {
  return new TextEncoder().encode(s).length;
}

function ActionCard({ order: o, role, onDone }: { order: Order; role: Role; onDone: () => void }) {
  const { run, busy } = useTx();
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");
  const code = assetCode(o.token);
  const amt = `${formatAmount(o.amount)} ${code}`;
  const id = o.id;

  const act = async (intent: string, verb: string, done: string, method: string, args: (addr: string) => Record<string, unknown>, released = false) => {
    const res = await run({ intent, verb, done, released, build: (client, addr) => client[method](args(addr)) });
    if (res) {
      setLastHash(res.hash);
      onDone();
    }
    return res;
  };

  const release = () => act("To release this payment", "Releasing", `${amt} released`, "release_payment", (a) => ({ caller: a, order_id: id }), true);
  const refund = (reason: string) => act("To cancel this order", o.escrowed > 0n ? "Refunding" : "Cancelling", o.escrowed > 0n ? `${amt} refunded` : "Order cancelled", "cancel_order", (a) => ({ caller: a, order_id: id, reason }));

  let body: React.ReactNode = null;

  if (o.status === "Released" || o.status === "Refunded" || o.status === "Cancelled") {
    const green = o.status === "Released";
    body = (
      <div className="flex items-center gap-4">
        <svg width="44" height="44" viewBox="0 0 80 80" aria-hidden="true">
          <motion.circle cx="40" cy="40" r="36" fill="none" stroke={green ? "#4CD490" : "#8E8EA0"} strokeWidth="3" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4 }} transform="rotate(-90 40 40)" />
          <motion.path d={green ? "M26 41l9 9 19-20" : "M30 30l20 20M50 30L30 50"} fill="none" stroke={green ? "#4CD490" : "#8E8EA0"} strokeWidth="3.5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.35, duration: 0.25 }} />
        </svg>
        <span className="flex flex-col gap-1">
          <span className="font-serif text-3xl leading-none">{green ? (role === "buyer" ? "Payment released" : "You've been paid") : o.status === "Refunded" ? "Refunded" : "Cancelled"}</span>
          <span className="text-sm text-muted">{green ? `${amt} paid to ${role === "buyer" ? shortAddress(o.supplier) : "your wallet"}.` : o.status === "Refunded" ? `${amt} returned to the buyer.` : "Nothing moved."}</span>
        </span>
      </div>
    );
  } else if (role === "buyer") {
    const block = buyerCancelBlock(o);
    if (o.status === "Created") {
      body = (
        <Section title="Lock the payment" text={`${amt} moves from your wallet into escrow. The supplier can start once it's locked.`}>
          <div className="flex flex-wrap gap-2.5">
            <Button size="lg" disabled={busy} onClick={() => act("To lock this payment", "Locking", "Payment locked", "fund_order", (a) => ({ buyer: a, order_id: id }))}>Lock {amt}</Button>
            <Button size="lg" variant="ghost" disabled={busy} onClick={() => refund("changed_plans")}>Cancel order</Button>
          </div>
        </Section>
      );
    } else if (o.status === "Delivered" || o.status === "Confirmed") {
      body = (
        <div className="flex flex-col gap-4">
          {o.deliveryNote ? (
            <div className="flex flex-col gap-2">
              <h2 className="text-base font-medium">{shortAddress(o.supplier)} marked this delivered</h2>
              <blockquote className="border-l-2 border-amber py-0.5 pl-4 text-[15px] leading-relaxed">&ldquo;{o.deliveryNote}&rdquo;</blockquote>
            </div>
          ) : null}
          {o.status === "Delivered" ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <Button size="lg" disabled={busy} onClick={() => act("To confirm delivery", "Confirming", "Delivery confirmed", "confirm_delivery", (a) => ({ buyer: a, order_id: id }))}>Confirm delivery</Button>
              <span className="text-[13px] text-muted">Once delivered, you can&apos;t cancel. If something&apos;s wrong, ask the supplier to cancel, which refunds you in full.</span>
            </div>
          ) : null}
          {canRelease(o) ? <div className="max-w-sm"><HoldButton label={`Hold to release ${amt}`} disabled={busy} onConfirm={release} /></div> : null}
        </div>
      );
    } else {
      body = (
        <Section title={o.status === "Funded" ? "Payment locked" : o.status === "Processing" ? "Supplier is preparing your order" : "On its way"} text={block === null ? "You can cancel this order and get the full amount back in the same transaction." : `You can cancel after ${formatDateTime(o.deliveryDeadline)} if it hasn't been delivered.`}>
          {block === null ? <div className="max-w-sm"><HoldButton danger label="Hold to cancel & refund" disabled={busy} onConfirm={() => refund(o.status === "Funded" ? "changed_plans" : "deadline_missed")} /></div> : null}
        </Section>
      );
    }
  } else {
    // supplier
    if (o.status === "Created") {
      body = <Section title="Don't start yet" text="The buyer hasn't locked payment. You'll see Payment locked when the money is in escrow."><Button variant="danger" disabled={busy} onClick={() => refund("declined")}>Decline order</Button></Section>;
    } else if (o.status === "Funded" || o.status === "Processing") {
      body = (
        <div className="flex flex-col gap-5">
          {o.status === "Funded" ? (
            <Section title="Payment locked for you" text={`${amt} is in escrow. Mark it preparing when you start.`}>
              <Button disabled={busy} onClick={() => act("To update this order", "Updating", "Marked preparing", "mark_processing", (a) => ({ supplier: a, order_id: id }))}>Mark preparing</Button>
            </Section>
          ) : null}
          <div className="flex flex-col gap-3 border-t border-hairline pt-5">
            <h2 className="text-base font-medium">Mark shipped</h2>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
              Tracking reference (optional)
              <input value={tracking} maxLength={64} onChange={(e) => setTracking(e.target.value)} placeholder="e.g. DHL-77193" className="h-11 rounded-[10px] border border-input-border bg-raised px-3 font-mono text-sm text-text outline-none focus:border-accent focus:shadow-[0_0_0_3px_#7B7BFF24]" />
            </label>
            {utf8Len(tracking.trim()) > 64 ? <span className="text-[12.5px] text-red">Too long for the contract. Use up to 64 bytes.</span> : null}
            <div><Button disabled={busy || utf8Len(tracking.trim()) > 64} onClick={() => act("To update this order", "Updating", "Marked shipped", "mark_shipped", (a) => ({ supplier: a, order_id: id, shipment_ref: tracking.trim() || undefined }))}>Mark shipped</Button></div>
          </div>
        </div>
      );
    } else if (o.status === "Shipped") {
      const n = utf8Len(note.trim());
      body = (
        <div className="flex flex-col gap-3">
          <h2 className="text-base font-medium">Mark delivered</h2>
          <p className="text-[13px] text-muted">The buyer reads this before confirming. It&apos;s written on-chain.</p>
          <label className="sr-only" htmlFor="note">Delivery note</label>
          <textarea id="note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was delivered, where, and who received it" className="resize-none rounded-xl border border-input-border bg-raised p-3 text-[15px] leading-normal text-text outline-none focus:border-accent focus:shadow-[0_0_0_3px_#7B7BFF24]" />
          <span className={`flex justify-between text-[12.5px] ${n > 256 ? "text-red" : "text-subtle"}`}><span>{n > 256 ? "Too long for the contract. Shorten the note." : "Who received it, where, and the waybill"}</span><span className="font-mono">{n}/256</span></span>
          <div><Button disabled={busy || n === 0 || n > 256} onClick={() => act("To update this order", "Updating", "Marked delivered", "mark_delivered", (a) => ({ supplier: a, order_id: id, note: note.trim() }))}>Mark delivered</Button></div>
        </div>
      );
    } else if (o.status === "Delivered" || o.status === "Confirmed") {
      body = canRelease(o) ? (
        <Section title="Ready to release" text={o.status === "Confirmed" ? "The buyer confirmed delivery. Release the payment to your wallet." : "The buyer's review period ended without a confirmation. You can release now."}>
          <div className="max-w-sm"><HoldButton label={`Hold to release ${amt}`} disabled={busy} onConfirm={release} /></div>
        </Section>
      ) : (
        <Section title="Delivered · awaiting buyer" text={`The buyer has until ${formatDateTime(reviewClosesAt(o))} to confirm. After that, you can release it.`} />
      );
    }
    if (supplierCanCancel(o) && o.status !== "Created" && o.escrowed > 0n) {
      body = (
        <>
          {body}
          <details className="mt-5 border-t border-hairline pt-4">
            <summary className="cursor-pointer text-[13.5px] font-medium text-red">Can&apos;t fulfil this order?</summary>
            <p className="my-3 text-[13px] text-muted">Declining cancels the order and returns {amt} to the buyer in the same transaction. This can&apos;t be undone.</p>
            <div className="max-w-sm"><HoldButton danger label="Hold to refund the buyer" disabled={busy} onConfirm={() => refund("cannot_deliver")} /></div>
          </details>
        </>
      );
    }
  }

  return (
    <Card className="p-6">
      <AnimatePresence mode="wait">
        <motion.div key={o.status} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
          {body}
        </motion.div>
      </AnimatePresence>
      {lastHash ? (
        <a href={txUrl(lastHash)} target="_blank" rel="noreferrer" className="mt-4 inline-block font-mono text-[12.5px] text-accent">Last transaction {shortHash(lastHash)} ↗</a>
      ) : null}
    </Card>
  );
}

function Section({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-base font-medium">{title}</h2>
      <p className="text-sm leading-relaxed text-muted">{text}</p>
      {children}
    </div>
  );
}
