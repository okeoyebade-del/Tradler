/** Order model, status labels and contract error messages. */

import { ASSETS } from "./config";

export type StatusTag =
  | "Created"
  | "Funded"
  | "Processing"
  | "Shipped"
  | "Delivered"
  | "Confirmed"
  | "Released"
  | "Cancelled"
  | "Refunded";

export type Role = "buyer" | "supplier";

export interface Order {
  id: bigint;
  reference: string;
  buyer: string;
  supplier: string;
  token: string;
  amount: bigint;
  escrowed: bigint;
  status: StatusTag;
  deliveryDeadline: number;
  reviewPeriod: number;
  createdAt: number;
  fundedAt?: number;
  shippedAt?: number;
  deliveredAt?: number;
  confirmedAt?: number;
  settledAt?: number;
  shipmentRef?: string;
  deliveryNote?: string;
  cancelledBy?: string;
}

type Raw = Record<string, unknown>;
const num = (v: unknown) => (v === undefined || v === null ? undefined : Number(v as bigint));

/** Normalise the contract's Order (snake_case, bigint, enum objects) into our model. */
export function toOrder(raw: Raw): Order {
  const s = raw.status as string | { tag: string };
  return {
    id: BigInt(raw.id as bigint),
    reference: String(raw.reference ?? ""),
    buyer: String(raw.buyer),
    supplier: String(raw.supplier),
    token: String(raw.token),
    amount: BigInt(raw.amount as bigint),
    escrowed: BigInt(raw.escrowed as bigint),
    status: (typeof s === "string" ? s : s.tag) as StatusTag,
    deliveryDeadline: Number(raw.delivery_deadline as bigint),
    reviewPeriod: Number(raw.review_period as bigint),
    createdAt: Number(raw.created_at as bigint),
    fundedAt: num(raw.funded_at),
    shippedAt: num(raw.shipped_at),
    deliveredAt: num(raw.delivered_at),
    confirmedAt: num(raw.confirmed_at),
    settledAt: num(raw.settled_at),
    shipmentRef: (raw.shipment_ref as string | undefined) ?? undefined,
    deliveryNote: (raw.delivery_note as string | undefined) ?? undefined,
    cancelledBy: (raw.cancelled_by as string | undefined) ?? undefined,
  };
}

export type Hue = "neutral" | "indigo" | "amber" | "green";

const nowSec = () => Math.floor(Date.now() / 1000);

/** True when a Delivered order's review period has ended (either side may release). */
export function reviewEnded(o: Order): boolean {
  return o.status === "Delivered" && o.deliveredAt !== undefined && nowSec() >= o.deliveredAt + o.reviewPeriod;
}

export function reviewClosesAt(o: Order): number | undefined {
  return o.deliveredAt !== undefined ? o.deliveredAt + o.reviewPeriod : undefined;
}

export function statusLabel(o: Order, role: Role): { label: string; hue: Hue } {
  switch (o.status) {
    case "Created":
      return { label: "Awaiting payment", hue: "neutral" };
    case "Funded":
      return { label: "Payment locked", hue: "indigo" };
    case "Processing":
      return { label: "Preparing", hue: "indigo" };
    case "Shipped":
      return { label: "Shipped", hue: "indigo" };
    case "Delivered":
      if (reviewEnded(o)) return { label: role === "buyer" ? "Review period ended" : "Ready to release", hue: "amber" };
      return { label: role === "buyer" ? "Review delivery" : "Delivered · awaiting buyer", hue: "amber" };
    case "Confirmed":
      return { label: "Ready to release", hue: "amber" };
    case "Released":
      return { label: role === "buyer" ? "Released" : "Paid", hue: "green" };
    case "Cancelled":
      return { label: "Cancelled", hue: "neutral" };
    case "Refunded":
      return { label: role === "buyer" ? "Refunded" : "Refunded to buyer", hue: "neutral" };
  }
}

export const isLocked = (o: Order) => o.escrowed > 0n;
export const isTerminal = (o: Order) => ["Released", "Cancelled", "Refunded"].includes(o.status);

export function canRelease(o: Order): boolean {
  return o.status === "Confirmed" || reviewEnded(o);
}

/** Does this order need an action from `role` right now? */
export function needsAction(o: Order, role: Role): boolean {
  if (role === "buyer") return o.status === "Created" || o.status === "Delivered" || o.status === "Confirmed";
  return ["Funded", "Processing", "Shipped"].includes(o.status) || canRelease(o);
}

/** Buyer may cancel? Returns null when allowed, otherwise why not. */
export function buyerCancelBlock(o: Order): string | null {
  if (o.status === "Created" || o.status === "Funded") return null;
  if (o.status === "Processing" || o.status === "Shipped") {
    return nowSec() > o.deliveryDeadline ? null : "deadline";
  }
  return "locked";
}

export function supplierCanCancel(o: Order): boolean {
  return ["Created", "Funded", "Processing", "Shipped", "Delivered"].includes(o.status);
}

/** Contract error codes → plain-language messages (contracts-architecture.md §6). */
const ERRORS: Record<number, string> = {
  1: "This wallet isn't part of this order. Connect the buyer's or supplier's wallet and try again.",
  2: "That order doesn't exist.",
  3: "This order has already moved on, so that action isn't available. Refresh to see its latest state.",
  4: "Enter an amount greater than zero.",
  5: "That asset isn't accepted by the escrow contract.",
  6: "You already have an order with that reference. Use a different reference.",
  7: "The reference needs 1 to 64 characters.",
  8: "The delivery deadline has to be in the future. Pick a later date.",
  9: "That review period isn't allowed. Pick between 1 minute and 30 days.",
  10: "That's your own address. Enter the supplier's.",
  11: "This wallet doesn't have enough balance to lock the payment.",
  12: "The escrowed amount doesn't match this order.",
  13: "You can cancel after the delivery deadline if the supplier hasn't delivered.",
  14: "The buyer's review period hasn't ended yet. You can release after it closes.",
  15: "The note needs 1 to 256 characters.",
};
const NAMES: Record<string, number> = {
  Unauthorized: 1, OrderNotFound: 2, InvalidState: 3, InvalidAmount: 4, UnsupportedToken: 5, DuplicateReference: 6,
  InvalidReference: 7, InvalidDeadline: 8, InvalidReviewPeriod: 9, SameParty: 10, InsufficientBalance: 11,
  InsufficientEscrow: 12, DeadlineNotPassed: 13, ReviewPeriodActive: 14, InvalidNote: 15,
};

/** Error codes of the Stellar Asset Contract (the token), which can surface through escrow calls. */
const TOKEN_ERRORS: Record<number, string> = {
  10: "That wallet doesn't have enough of this asset (after Stellar's minimum balance).",
  11: "That wallet isn't authorised to hold this asset.",
  13: "One of the wallets can't hold this asset yet. It needs to add the asset (a trustline) first.",
};

export function explainError(err: unknown): string {
  const text = err instanceof Error ? `${err.message}` : typeof err === "string" ? err : JSON.stringify(err ?? "");
  // A failure inside the token contract carries the token's own error number; check it first so it
  // isn't mistaken for the escrow error with the same number.
  for (const a of Object.values(ASSETS)) {
    const t = new RegExp(`FailedIn\\(${a.contractId}, #(\\d+)\\)`).exec(text);
    if (t && TOKEN_ERRORS[Number(t[1])]) return TOKEN_ERRORS[Number(t[1])];
  }
  const m = text.match(/Error\(Contract, #(\d+)\)/);
  if (m && ERRORS[Number(m[1])]) return ERRORS[Number(m[1])];
  for (const [name, code] of Object.entries(NAMES)) if (new RegExp(`\\b${name}\\b`).test(text)) return ERRORS[code];
  if (/user (rejected|declined|denied)|rejected by (the )?user|request (was )?(rejected|declined)|cancell?ed by (the )?user/i.test(text)) return "Transaction cancelled in wallet.";
  if (/trustline|op_no_trust/i.test(text)) return "Your wallet can't hold this asset yet. Add it in your wallet, then try again.";
  if (/passphrase|wrong network|network mismatch|different network/i.test(text)) return "Your wallet is on a different network. Switch it, then reconnect.";
  if (/tx_bad_seq|txBadSeq/i.test(text)) return "Your wallet's account changed while signing. Try again.";
  if (/tx_insufficient_fee|txInsufficientFee/i.test(text)) return "The network is busy and the fee was too low. Try again.";
  return "Transaction didn't go through. Nothing moved. Try again.";
}
