"use client";

import { motion } from "motion/react";
import { formatAmount, formatDateTime, shortAddress, assetCode } from "@/lib/format";
import { reviewClosesAt, reviewEnded, type Order, type Role } from "@/lib/orders";

type StepState = "done" | "current" | "upcoming";
interface Step {
  title: string;
  detail?: string;
  at?: number;
  state: StepState;
  hue?: "indigo" | "amber" | "green" | "neutral";
}

/** The six-step order timeline (design-architecture.md §6). */
export function buildSteps(o: Order, role: Role, viewer?: string | null): Step[] {
  const code = assetCode(o.token);
  const amt = `${formatAmount(o.amount)} ${code}`;
  const other = role === "buyer" ? shortAddress(o.supplier) : shortAddress(o.buyer);
  const cancelled = o.status === "Cancelled" || o.status === "Refunded";
  const order = ["Created", "Funded", "Processing", "Shipped", "Delivered", "Confirmed", "Released"];
  const idx = order.indexOf(o.status);
  const reached = (s: string) => idx >= order.indexOf(s);

  const steps: Step[] = [
    reached("Funded") || (cancelled && o.fundedAt)
      ? { title: "Payment locked", detail: `${amt} in escrow`, at: o.fundedAt, state: "done" }
      : { title: "Awaiting payment", detail: role === "buyer" ? `Lock ${amt} to send this order.` : "The buyer hasn't locked payment. Don't start yet.", state: cancelled ? "upcoming" : "current", hue: role === "buyer" ? "amber" : "neutral" },
    reached("Shipped")
      ? { title: "Order prepared", detail: o.status !== "Processing" && !o.shippedAt ? undefined : undefined, state: "done" }
      : o.status === "Processing"
        ? { title: "Preparing order", detail: role === "buyer" ? `${other} is preparing it.` : "Mark it shipped when it leaves you.", state: "current", hue: "indigo" }
        : o.status === "Funded"
          ? { title: "Waiting for supplier", detail: role === "buyer" ? `${other} can start now.` : "The money is there. Mark it preparing when you start.", state: "current", hue: "indigo" }
          : { title: "Prepare order", state: "upcoming" },
    reached("Shipped")
      ? { title: "Shipped", detail: o.shipmentRef ? `Tracking ${o.shipmentRef}` : undefined, at: o.shippedAt, state: "done" }
      : { title: "Ship order", state: "upcoming" },
    reached("Delivered")
      ? { title: "Marked delivered", detail: "Delivery note added", at: o.deliveredAt, state: "done" }
      : o.status === "Shipped"
        ? { title: "In transit", detail: role === "buyer" ? `Due by ${formatDateTime(o.deliveryDeadline)}` : "Mark it delivered, with a note, when it arrives.", state: "current", hue: "indigo" }
        : { title: "Deliver", state: "upcoming" },
    reached("Confirmed")
      ? // On a timeout release the contract stamps confirmed_at at release time; don't call that a confirmation.
        o.status === "Released" && o.confirmedAt !== undefined && o.confirmedAt === o.settledAt
        ? { title: "Review period ended", detail: "The buyer didn't respond in time.", at: o.confirmedAt, state: "done" }
        : { title: "Delivery confirmed", at: o.confirmedAt, state: "done" }
      : o.status === "Delivered"
        ? reviewEnded(o)
          ? { title: "Review period ended", detail: role === "buyer" ? `${other} can release the payment now.` : "You can release now.", state: "done" }
          : { title: "Reviewing delivery", detail: `Review closes ${formatDateTime(reviewClosesAt(o))}`, state: "current", hue: "amber" }
        : { title: "Confirm delivery", state: "upcoming" },
    o.status === "Released"
      ? { title: role === "buyer" ? "Payment released" : "Paid", detail: `${amt} to ${role === "buyer" ? other : "your wallet"}`, at: o.settledAt, state: "done", hue: "green" }
      : o.status === "Confirmed" || reviewEnded(o)
        ? { title: "Ready to release", detail: role === "buyer" ? `You or ${other} can release ${amt}.` : `Release ${amt} to your wallet.`, state: "current", hue: "amber" }
        : { title: "Release payment", state: "upcoming" },
  ];

  if (cancelled) {
    // Status alone can't say how far a cancelled order got, so rebuild its history from the timestamps.
    const kept: Step[] = [];
    if (o.fundedAt) kept.push({ title: "Payment locked", detail: `${amt} in escrow`, at: o.fundedAt, state: "done" });
    if (o.shippedAt) kept.push({ title: "Shipped", detail: o.shipmentRef ? `Tracking ${o.shipmentRef}` : undefined, at: o.shippedAt, state: "done" });
    if (o.deliveredAt) kept.push({ title: "Marked delivered", detail: "Delivery note added", at: o.deliveredAt, state: "done" });
    const by = viewer && o.cancelledBy === viewer ? "you" : o.cancelledBy === o.buyer ? "the buyer" : "the supplier";
    kept.push(
      o.status === "Refunded"
        ? { title: role === "buyer" ? "Refunded" : "Refunded to buyer", detail: `Cancelled by ${by}. ${amt} returned in the same transaction.`, at: o.settledAt, state: "done", hue: "neutral" }
        : { title: "Order cancelled", detail: `Cancelled by ${by}. Nothing moved.`, at: o.settledAt, state: "done", hue: "neutral" },
    );
    return kept;
  }
  return steps;
}

const DOT: Record<string, string> = { indigo: "bg-accent", amber: "bg-amber", green: "bg-green", neutral: "bg-neutral-dot" };
const TINT: Record<string, string> = { indigo: "bg-accent-tint text-accent", amber: "bg-amber-tint text-amber", green: "bg-green-tint text-green", neutral: "bg-neutral-tint text-neutral" };

export function Tracker({ order, role, viewer }: { order: Order; role: Role; viewer?: string | null }) {
  const steps = buildSteps(order, role, viewer);
  return (
    <ol aria-label="Order progress" className="flex flex-col">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const doneColor = s.hue === "green" ? DOT.green : s.hue === "neutral" ? DOT.neutral : DOT.indigo;
        return (
          <motion.li
            key={`${s.title}-${i}`}
            aria-current={s.state === "current" ? "step" : undefined}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04, duration: 0.25 }}
            className="grid grid-cols-[24px_1fr_auto] gap-3.5"
          >
            <span className="flex flex-col items-center">
              {s.state === "done" ? (
                <span className={`mt-px flex size-5 items-center justify-center rounded-full ${doneColor}`}>
                  <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="#0B0B0F" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
                  <span className="sr-only">Done: </span>
                </span>
              ) : s.state === "current" ? (
                <span className={`flex size-6 items-center justify-center rounded-full ${TINT[s.hue ?? "indigo"]} ${s.hue === "amber" ? "animate-[tr-halo_2.4s_ease-in-out_infinite]" : ""}`}>
                  <span className={`size-2 rounded-full ${DOT[s.hue ?? "indigo"]}`} />
                  <span className="sr-only">Current step: </span>
                </span>
              ) : (
                <span className="my-1.5 size-2 rounded-full border-[1.5px] border-border"><span className="sr-only">Not started: </span></span>
              )}
              {!last ? (
                <motion.span
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: i * 0.05 + 0.1, duration: 0.3 }}
                  style={{ originY: 0 }}
                  className={`min-h-4 w-[1.5px] flex-1 ${s.state === "done" ? doneColor : "bg-border"}`}
                />
              ) : null}
            </span>
            <span className="flex flex-col gap-0.5 pb-5">
              <span className={`text-sm font-medium ${s.state === "upcoming" ? "text-muted" : s.state === "current" && s.hue === "amber" ? "text-amber" : ""}`}>{s.title}</span>
              {s.detail ? <span className="text-[13px] text-subtle">{s.detail}</span> : null}
            </span>
            <span className="pt-0.5 text-xs text-subtle">{s.at ? formatDateTime(s.at) : s.state === "current" ? "Now" : ""}</span>
          </motion.li>
        );
      })}
    </ol>
  );
}
