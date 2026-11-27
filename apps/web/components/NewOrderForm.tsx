"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { useWallet } from "@/lib/wallet";
import { useTx } from "@/lib/tx";
import { useBalances, useMounted } from "@/lib/hooks";
import { ASSETS, REVIEW_PRESETS, type AssetCode } from "@/lib/config";
import { formatAmount, formatDateLong, shortAddress, splitAmount, toStroops } from "@/lib/format";
import { Button, Card, Identicon, LockIcon, Skeleton } from "./ui";

const DAY = 86400;
const DEADLINES = [3, 7, 14] as const;

function newRef() {
  const d = new Date();
  const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `PO-${stamp}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function NewOrderForm() {
  // Reference and deadline depend on the visitor's clock, so render in the browser only.
  if (!useMounted()) {
    return (
      <div className="flex flex-col gap-3 lg:max-w-[560px]">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}
      </div>
    );
  }
  return <OrderForm />;
}

function OrderForm() {
  const router = useRouter();
  const { address } = useWallet();
  const { run, busy } = useTx();
  const { balances } = useBalances(address);

  const [supplier, setSupplier] = useState("");
  const [asset, setAsset] = useState<AssetCode>("TUSDC");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState(newRef);
  const [days, setDays] = useState<number>(7);
  const [review, setReview] = useState<number>(REVIEW_PRESETS[1].seconds);

  const stroops = toStroops(amount);
  const deadline = useMemo(() => {
    const d = new Date(Date.now() + days * DAY * 1000);
    d.setHours(18, 0, 0, 0);
    return Math.floor(d.getTime() / 1000);
  }, [days]);

  const supplierTrim = supplier.trim();
  const supplierValid = StrKey.isValidEd25519PublicKey(supplierTrim);
  const balance = balances?.[asset];
  const supplierAcct = useBalances(supplierValid ? supplierTrim : null);

  const problems: string[] = [];
  if (!supplierValid) problems.push(supplierTrim ? "That isn't a Stellar address. It starts with G and has 56 characters." : "Add a supplier address");
  else if (address && supplierTrim === address) problems.push("That's your own address. Enter the supplier's.");
  if (!stroops || stroops <= 0n) problems.push(amount ? "Enter an amount greater than zero, up to 7 decimals." : "Add an amount");
  if (!reference.trim() || reference.length > 64) problems.push("The reference needs 1 to 64 characters.");
  // XLM: keep some back for Stellar's minimum balance (reserves) and fees, or the transfer fails.
  const XLM_KEEP = 20_000_000n; // 2 XLM
  const spendable = balance === undefined ? undefined : asset === "XLM" ? (balance > XLM_KEEP ? balance - XLM_KEEP : 0n) : balance;
  const insufficient = Boolean(address && stroops && spendable !== undefined && spendable < stroops);
  const noTrustline = Boolean(address && balances && asset === "TUSDC" && balance === undefined);
  const supplierMissing = supplierAcct.exists === false;
  const supplierNoTrust = Boolean(supplierAcct.exists && supplierAcct.balances && asset === "TUSDC" && supplierAcct.balances.TUSDC === undefined);
  const ready = problems.length === 0;

  const submit = async (lock: boolean) => {
    if (!ready || !stroops) return;
    const res = await run({
      intent: lock ? "To create this order" : "To create this order",
      verb: lock ? "Locking" : "Creating",
      done: lock ? "Payment locked" : "Order created",
      build: (client, addr) =>
        client[lock ? "create_and_fund" : "create_order"]({
          buyer: addr,
          supplier: supplierTrim,
          token: ASSETS[asset].contractId,
          amount: stroops,
          reference: reference.trim(),
          delivery_deadline: BigInt(deadline),
          review_period: BigInt(review),
        }),
    });
    if (!res) return;
    const r = res.result as { unwrap?: () => bigint } | bigint;
    const id = typeof r === "bigint" ? r : r?.unwrap?.();
    router.push(id !== undefined ? `/buy/orders/${id}` : "/buy");
  };

  const [whole, dec] = stroops ? splitAmount(stroops) : ["0", ".00"];
  const input = "h-11 w-full rounded-[10px] border border-input-border bg-raised px-3 text-text outline-none focus:border-accent focus:shadow-[0_0_0_3px_#7B7BFF24]";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <Link href="/buy" className="text-[13px] text-muted no-underline hover:text-text">← Orders</Link>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">New order</h1>
        <p className="text-sm text-muted">Everything here is written to the escrow contract.</p>
      </header>

      <div className="flex flex-wrap items-start gap-6">
        <form className="flex min-w-0 flex-[999_1_520px] flex-col gap-3 lg:max-w-[560px]" onSubmit={(e) => (e.preventDefault(), submit(true))}>
          <Card className="flex flex-col gap-2 p-5 lg:p-6">
            <label htmlFor="supplier" className="text-[13px] font-medium text-muted">Supplier&apos;s Stellar address</label>
            <input id="supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="G…" autoComplete="off" spellCheck={false} className={`${input} font-mono text-[13px]`} />
            {supplierValid ? (
              <span className="flex items-center gap-2 text-[12.5px] text-accent"><Identicon address={supplierTrim} size={16} />{shortAddress(supplierTrim)} · valid address</span>
            ) : supplierTrim ? (
              <span className="text-[12.5px] text-red">That isn&apos;t a Stellar address. It starts with G and has 56 characters.</span>
            ) : null}
          </Card>

          <Card className="flex flex-col gap-4 p-5 lg:p-6">
            <div className="flex flex-col gap-2">
              <label htmlFor="amount" className="text-[13px] font-medium text-muted">Amount</label>
              <span className="flex h-11 items-center rounded-[10px] border border-input-border bg-raised px-3 focus-within:border-accent focus-within:shadow-[0_0_0_3px_#7B7BFF24]">
                <input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="0.00" className="tabular min-w-0 flex-1 bg-transparent text-[15px] font-medium text-text outline-none" />
                <span className="font-mono text-xs tracking-[0.04em] text-muted">{asset}</span>
              </span>
              <span className="text-[12.5px] text-subtle">
                {address ? (balance !== undefined ? <>Balance <span className="tabular text-muted">{formatAmount(balance)}</span> {asset}</> : noTrustline ? "This wallet can't hold TUSDC yet. Add the TUSDC asset in your wallet first." : "Loading balance…") : "Connect when you're ready to lock. You'll see your balance then."}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium text-muted">Asset</span>
              <div role="radiogroup" aria-label="Asset" className="grid h-9 w-56 grid-cols-2 rounded-[10px] bg-raised p-[3px]">
                {(["TUSDC", "XLM"] as const).map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={asset === c} onClick={() => setAsset(c)} className={`rounded-lg font-mono text-[13px] tracking-[0.04em] ${asset === c ? "bg-raised-2 text-text" : "text-muted"}`}>{c}</button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="ref" className="text-[13px] font-medium text-muted">Order reference</label>
              <input id="ref" value={reference} maxLength={64} onChange={(e) => setReference(e.target.value)} className={`${input} font-mono text-sm`} />
              <span className="text-[12.5px] text-subtle">Unique across your orders, up to 64 characters.</span>
            </div>
          </Card>

          <Card className="flex flex-col gap-3 p-5 lg:p-6">
            <span className="text-[13px] font-medium text-muted">Delivery deadline</span>
            <div role="radiogroup" aria-label="Delivery deadline" className="flex flex-wrap gap-2">
              {DEADLINES.map((d) => (
                <button key={d} type="button" role="radio" aria-checked={days === d} onClick={() => setDays(d)} className={`h-11 rounded-full px-4 text-sm font-medium ${days === d ? "bg-raised-2 text-text" : "border border-border text-muted hover:text-text"}`}>{d} days</button>
              ))}
            </div>
            <span className="text-sm">{formatDateLong(deadline)}, 18:00</span>
            <span className="text-[12.5px] leading-normal text-subtle">If it isn&apos;t marked delivered by then, you can cancel for a full refund, even after the supplier starts.</span>
          </Card>

          <Card className="flex flex-col gap-3 p-5 lg:p-6">
            <span className="text-[13px] font-medium text-muted">Review period</span>
            <div role="radiogroup" aria-label="Review period" className="grid h-11 grid-cols-3 rounded-xl bg-raised p-[3px]">
              {REVIEW_PRESETS.map((p) => (
                <button key={p.seconds} type="button" role="radio" aria-checked={review === p.seconds} onClick={() => setReview(p.seconds)} className={`rounded-[9px] text-[13.5px] font-medium ${review === p.seconds ? "bg-raised-2 text-text" : "text-muted"}`}>{p.label}</button>
              ))}
            </div>
            <span className="text-[12.5px] text-subtle">How long you have to check the goods after delivery. After that, the supplier can release the payment.</span>
          </Card>
        </form>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 lg:sticky lg:top-8 lg:max-w-[380px]">
          <Card className="flex flex-col gap-4 p-6">
            <span className="text-[13px] text-muted">You lock</span>
            <span className="flex items-baseline gap-1.5">
              <span className="font-serif text-[44px] leading-none">{whole}<span className="text-muted">{dec}</span></span>
              <span className="font-mono text-xs text-muted">{asset}</span>
            </span>
            <p className="text-sm leading-relaxed text-muted">
              It stays in escrow until you confirm delivery or the review period ends. Then you or the supplier can release it{supplierValid ? <> to <span className="font-mono text-text">{shortAddress(supplierTrim)}</span></> : null}. You can cancel for a full refund until they start preparing or ship it.
            </p>
            {insufficient ? (
              <p role="alert" className="rounded-xl bg-red-tint p-3 text-[13px]">
                Not enough {asset}. You need {formatAmount(stroops!)} {asset}; this wallet can use {formatAmount(spendable!)} {asset}
                {asset === "XLM" ? " after keeping 2 XLM for Stellar's minimum balance and fees" : ""}.
              </p>
            ) : null}
            {noTrustline ? <p role="alert" className="rounded-xl bg-red-tint p-3 text-[13px]">This wallet can&apos;t hold TUSDC yet. Add the TUSDC asset in your wallet first.</p> : null}
            {supplierMissing ? (
              <p className="rounded-xl bg-amber-tint p-3 text-[13px]">That supplier address isn&apos;t an active Stellar account yet. They need to fund it before they can be paid.</p>
            ) : supplierNoTrust ? (
              <p className="rounded-xl bg-amber-tint p-3 text-[13px]">The supplier&apos;s wallet can&apos;t receive TUSDC yet. Ask them to add the TUSDC asset, or the payment can&apos;t be released to them.</p>
            ) : null}
            <Button size="lg" className="w-full" disabled={!ready || busy || insufficient || noTrustline} onClick={() => submit(true)}>
              <LockIcon />
              Create &amp; lock {stroops ? formatAmount(stroops) : ""} {asset}
            </Button>
            <Button variant="ghost" className="w-full" disabled={!ready || busy} onClick={() => submit(false)}>Create without locking</Button>
            {!ready ? <span className="text-[12.5px] text-subtle">{problems[0]}</span> : null}
          </Card>
        </aside>
      </div>
    </div>
  );
}
