"use client";

import { useEffect, useState } from "react";
import { animate, AnimatePresence, motion, useMotionValue, useTransform } from "motion/react";
import { Identicon, LockIcon, LogoMark } from "../ui";

const ease = [0.22, 1, 0.36, 1] as const;

// Example data shown in the product preview (the real app reads orders from the contract).
const ADDR = {
  kano: "GDKANOTEXTILESXQ7Z4M2LJ5VYB3W6PHN8RSC4E2FQ9TUAKX1DLBM",
  ikeja: "GBIKEJAPLASTICS7N3VQ2X8M4KJ6RLW9TY5ZEP1H3SC7ADUFXB0Q",
  ade: "GCADEMETALWORKS4P9R2T6Y8U1I3O5L7K9J2H4G6F8D1S3A5ZXCV",
  sun: "GASUNGRIDSUPPLY8Q2W4E6R8T1Y3U5I7O9P2A4S6D8F1G3H5J7KL",
  abuja: "GDABUJAFURNISH3M5N7B9V2C4X6Z8L1K3J5H7G9F2D4S6A8QW",
};

const NEEDS = [
  { name: "Kano Textiles", addr: ADDR.kano, ref: "PO-2038", amt: ["1,180", ".00"], cta: "Review delivery" },
  { name: "Ikeja Plastics", addr: ADDR.ikeja, ref: "PO-2036", amt: ["640", ".00"], cta: "Release 640.00" },
];

const ROWS = [
  { ref: "PO-2041", name: "Ade Metalworks", addr: ADDR.ade, amt: "2,450.00", status: "Shipped", dot: "bg-accent", next: "Waiting for delivery" },
  { ref: "PO-2038", name: "Kano Textiles", addr: ADDR.kano, amt: "1,180.00", status: "Delivered", dot: "bg-amber", next: "Review delivery", action: true },
  { ref: "PO-2036", name: "Ikeja Plastics", addr: ADDR.ikeja, amt: "640.00", status: "Ready to release", dot: "bg-amber", next: "Release 640.00", action: true },
  { ref: "PO-2031", name: "Sun Grid Supply", addr: ADDR.sun, amt: "3,900.00", status: "Payment locked", dot: "bg-accent", next: "Supplier to start" },
  { ref: "PO-2029", name: "Abuja Furnishings", addr: ADDR.abuja, amt: "1,960.00", status: "Released", dot: "bg-green", next: "Done" },
];

const TOASTS = [
  { tone: "text-accent bg-accent-tint", title: "Payment locked", sub: "2,450.00 TUSDC · PO-2041" },
  { tone: "text-amber bg-amber-tint", title: "Kano Textiles marked PO-2038 delivered", sub: "Review closes 29 Nov, 09:42" },
  { tone: "text-green bg-green-tint", title: "Released to Abuja Furnishings", sub: "1,960.00 TUSDC · PO-2029" },
];

function CountUp({ to }: { to: number }) {
  const v = useMotionValue(0);
  const whole = useTransform(v, (n) => Math.round(n).toLocaleString("en-US"));
  useEffect(() => {
    const c = animate(v, to, { duration: 1.8, ease, delay: 0.6 });
    return () => c.stop();
  }, [v, to]);
  return <motion.span>{whole}</motion.span>;
}

export function ProductShot() {
  const [toast, setToast] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setToast((i) => (i + 1) % TOASTS.length), 3400);
    return () => clearInterval(t);
  }, []);
  const t = TOASTS[toast];

  return (
    <div aria-hidden="true" className="relative select-none">
      <div className="overflow-hidden rounded-[14px] border border-border bg-bg shadow-[0_0_0_1px_#FFFFFF08,0_60px_120px_-40px_#000]">
        {/* window bar */}
        <div className="flex h-10 items-center gap-2 border-b border-hairline bg-surface px-4">
          <span className="size-2.5 rounded-full bg-raised-2" />
          <span className="size-2.5 rounded-full bg-raised-2" />
          <span className="size-2.5 rounded-full bg-raised-2" />
          <span className="mx-auto flex h-6 items-center gap-1.5 rounded-[6px] bg-raised px-3 font-mono text-[11px] text-subtle">
            <LockIcon size={10} /> tradler.xyz/buy
          </span>
          <span className="w-[42px]" />
        </div>

        <div className="relative grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)]">
          {/* sidebar */}
          <aside className="flex flex-col gap-5 border-r border-hairline p-4 max-md:hidden">
            <span className="flex items-center gap-2">
              <LogoMark size={22} />
              <span className="text-[15px] font-semibold tracking-[-0.04em]">tradler</span>
              <span className="rounded-[5px] border border-border bg-raised px-1.5 text-[10px] text-muted">Buying</span>
            </span>
            <span className="flex h-8 items-center justify-center gap-1.5 rounded-[8px] bg-accent-solid text-[12px] font-medium text-white">+ New order</span>
            <span className="flex flex-col gap-0.5 text-[12.5px]">
              <span className="flex h-8 items-center rounded-[7px] bg-raised px-2.5 font-medium">Orders</span>
              <span className="flex h-8 items-center px-2.5 text-muted">Payments</span>
            </span>
            <span className="mt-auto flex items-center gap-2 rounded-full border border-hairline bg-raised py-1 pr-2 pl-1 font-mono text-[10.5px] text-muted">
              <Identicon address="GBBQCWWJPY7BTHUEKKMFEQO32YRCFS7UANBEV3DUPHDEPOL7B4ROSH5G" size={16} round />
              GBBQ…SH5G
            </span>
          </aside>

          {/* main */}
          <div className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-4 rounded-[14px] border border-border bg-surface p-5">
              <div className="flex flex-col gap-2">
                <span className="flex items-center gap-1.5 text-[12px] text-muted"><span className="text-accent"><LockIcon size={12} /></span>You have in escrow</span>
                <span className="flex items-baseline gap-1.5">
                  <span className="font-serif text-[44px] leading-none tracking-[-0.02em] sm:text-[56px]"><CountUp to={8170} /><span className="text-muted">.00</span></span>
                  <span className="font-mono text-[11px] text-muted">TUSDC</span>
                </span>
                <span className="text-[11.5px] text-subtle">across 4 orders · <span className="text-amber">2 need you</span></span>
              </div>
              <div className="flex gap-6 text-right text-[11.5px] max-sm:hidden">
                <span className="flex flex-col gap-1"><span className="text-subtle">Paid out</span><span className="tabular text-[14px] font-medium text-green">1,960.00</span></span>
                <span className="flex flex-col gap-1"><span className="text-subtle">Refunded</span><span className="tabular text-[14px] font-medium">0.00</span></span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {NEEDS.map((n, i) => (
                <motion.div
                  key={n.ref}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.9 + i * 0.12, duration: 0.5, ease }}
                  className={`flex items-center justify-between gap-3 rounded-[12px] border border-[#F5B94033] bg-[linear-gradient(160deg,#F5B94012,transparent_60%)] p-3.5 ${i === 1 ? "max-sm:hidden" : ""}`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Identicon address={n.addr} size={26} round />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[12.5px] font-medium">{n.name}</span>
                      <span className="font-mono text-[10.5px] text-subtle">{n.ref} · {n.amt[0]}{n.amt[1]}</span>
                    </span>
                  </span>
                  <span className="flex h-7 flex-none items-center rounded-[7px] bg-accent-solid px-2.5 text-[11px] font-medium text-white">{n.cta}</span>
                </motion.div>
              ))}
            </div>

            <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
              <div className="flex gap-4 border-b border-hairline px-4 text-[11.5px]">
                <span className="relative py-2.5 font-medium">All 5<span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-accent" /></span>
                <span className="py-2.5 text-muted">Needs you <span className="text-amber">2</span></span>
                <span className="py-2.5 text-muted max-sm:hidden">In escrow 4</span>
                <span className="py-2.5 text-muted max-sm:hidden">Done 1</span>
              </div>
              {ROWS.map((r, i) => (
                <motion.div
                  key={r.ref}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 1.1 + i * 0.06 }}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-hairline px-4 py-2.5 text-[12px] first:border-t-0 sm:grid-cols-[72px_minmax(0,1.3fr)_90px_minmax(0,1fr)_minmax(0,1fr)]"
                >
                  <span className="font-mono text-[11.5px] text-muted max-sm:hidden">{r.ref}</span>
                  <span className="flex min-w-0 items-center gap-2"><Identicon address={r.addr} size={16} round /><span className="truncate">{r.name}</span></span>
                  <span className="tabular text-right font-medium">{r.amt}</span>
                  <span className="flex items-center gap-1.5 text-muted max-sm:hidden"><span className={`size-1.5 rounded-full ${r.dot}`} />{r.status}</span>
                  <span className="max-sm:hidden">
                    {r.action ? <span className="inline-flex h-6 items-center rounded-[6px] bg-accent-solid px-2 text-[10.5px] font-medium text-white">{r.next}</span> : <span className="text-subtle">{r.next}</span>}
                  </span>
                </motion.div>
              ))}
            </div>
          </div>

          {/* live toast */}
          <div className="absolute top-4 right-4 z-10 max-sm:hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={toast}
                initial={{ opacity: 0, y: -10, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.35, ease }}
                className="flex items-center gap-2.5 rounded-[12px] border border-border bg-raised/95 py-2.5 pr-4 pl-2.5 shadow-[0_16px_40px_-12px_#000] backdrop-blur"
              >
                <span className={`flex size-7 items-center justify-center rounded-[8px] ${t.tone}`}><LockIcon size={13} /></span>
                <span className="flex flex-col">
                  <span className="text-[12px] font-medium">{t.title}</span>
                  <span className="font-mono text-[10.5px] text-muted">{t.sub}</span>
                </span>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
      {/* fade the bottom into the page, like a product shot */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-[linear-gradient(transparent,#0B0B0F)]" />
    </div>
  );
}
