"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { useRecent } from "@/lib/hooks";
import { ESCROW_CONTRACT_ID, EXPLORER } from "@/lib/config";
import { formatAmount, shortAddress } from "@/lib/format";
import { LogoMark } from "../ui";
import { ProductShot } from "./ProductShot";

const ease = [0.22, 1, 0.36, 1] as const;
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

type Recent = ReturnType<typeof useRecent>;

export function Landing() {
  // One poll for the whole page; the hero line and the ledger share it.
  const recent = useRecent(1);
  return (
    <div className="relative overflow-x-clip">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 opacity-[0.04] mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
      <Nav />
      <Hero recent={recent} />
      <TicketScroll />
      <TermsSheet />
      <Faq />
      <Closing />
      <Footer />
    </div>
  );
}

/* Clause: the numbered two-column frame used down the page, like sections of a contract. */
function Clause({ title, children, id }: { title: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-4 border-t border-hairline">
      <div className="mx-auto max-w-[1280px] px-5 py-20 sm:px-8 lg:py-28">
        <div className="flex min-w-0 flex-col gap-12">
          <motion.h2
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.7, ease }}
            className="max-w-[900px] font-serif text-[clamp(38px,5vw,68px)] leading-[0.98] tracking-[-0.02em]"
          >
            {title}
          </motion.h2>
          {children}
        </div>
      </div>
    </section>
  );
}

function LiveDot() {
  return (
    <span className="relative flex size-1.5 flex-none">
      <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60" />
      <span className="relative size-1.5 rounded-full bg-accent" />
    </span>
  );
}

/* ───────────────────────── Nav ───────────────────────── */

function Nav() {
  const { scrollY } = useScroll();
  const [state, setState] = useState<{ hidden: boolean; solid: boolean }>({ hidden: false, solid: false });
  useMotionValueEvent(scrollY, "change", (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    setState({ hidden: y > 160 && y > prev, solid: y > 8 });
  });
  return (
    <motion.header
      className={`sticky top-0 z-40 border-b transition-colors duration-300 ${state.solid ? "border-hairline bg-bg/80 backdrop-blur-md" : "border-transparent"}`}
      animate={{ y: state.hidden ? "-100%" : "0%" }}
      transition={{ duration: 0.3, ease }}
    >
      <nav aria-label="Main" className="mx-auto flex max-w-[1280px] items-center justify-between px-5 py-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 text-text no-underline">
          <LogoMark size={26} />
          <span className="text-[19px] font-semibold tracking-[-0.04em]">tradler</span>
        </Link>
        <div className="flex items-center gap-7 text-[14px]">
          <a href="#order" className="text-muted no-underline hover:text-text max-md:hidden">How an order moves</a>
          <a href="#terms" className="text-muted no-underline hover:text-text max-md:hidden">Terms</a>
          <a href="#faq" className="text-muted no-underline hover:text-text max-md:hidden">Questions</a>
          <Link href="/buy" className="group inline-flex h-9 items-center gap-2 rounded-[6px] border border-border px-3.5 font-medium text-text no-underline transition-colors hover:border-text">
            Open app
            <span className="transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        </div>
      </nav>
    </motion.header>
  );
}

/* ───────────────────────── Hero ───────────────────────── */

function Hero({ recent }: { recent: Recent }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.35"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [14, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.94, 1]);

  return (
    <header className="relative">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[38%] h-[70%] bg-[radial-gradient(60%_50%_at_50%_30%,#5B5BF01F,transparent_70%)]" />
      <div className="relative mx-auto max-w-[1280px] px-5 pt-14 sm:px-8 lg:pt-24">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}>
          <Link href="#order" className="group inline-flex h-8 items-center gap-2 rounded-full border border-border bg-surface/60 pr-3 pl-2.5 font-mono text-[11.5px] text-muted no-underline backdrop-blur transition-colors hover:border-muted">
            <LiveDot />
            {recent ? `${recent.total} orders on the contract · ${formatAmount(recent.lockedTUSDC)} TUSDC in escrow now` : "Reading the escrow contract…"}
            <span className="text-subtle transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        </motion.div>

        <h1 className="mt-8 max-w-[980px] font-serif text-[clamp(50px,8vw,112px)] leading-[0.92] tracking-[-0.03em]">
          {["Lock the payment.", "Release it on delivery."].map((line, i) => (
            <span key={line} className="block overflow-hidden pb-[0.06em]">
              <motion.span className={`block ${i === 1 ? "text-muted" : ""}`} initial={{ y: "105%" }} animate={{ y: 0 }} transition={{ delay: 0.1 + i * 0.12, duration: 0.9, ease }}>
                {line}
              </motion.span>
            </span>
          ))}
        </h1>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.7, ease }} className="mt-8 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <p className="max-w-[520px] text-[18px] leading-[1.55] text-muted">
            Supplier payments held in an escrow contract on Stellar. Your supplier sees the money before they ship. It&apos;s released once delivery is confirmed, refunded if the order is cancelled.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href="/buy" className="group inline-flex h-12 items-center justify-center gap-2 rounded-[8px] bg-accent-solid px-5 text-[15px] font-medium text-white no-underline shadow-[inset_0_1px_0_#FFFFFF26] transition-colors hover:bg-accent-solid-hover">
              I&apos;m buying <span className="transition-transform group-hover:translate-x-0.5">→</span>
            </Link>
            <Link href="/supply" className="group inline-flex h-12 items-center justify-center gap-2 rounded-[8px] border border-border bg-surface px-5 text-[15px] font-medium text-text no-underline transition-colors hover:border-muted">
              I&apos;m supplying <span className="transition-transform group-hover:translate-x-0.5">→</span>
            </Link>
          </div>
        </motion.div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }} className="mt-4 text-[13px] text-subtle lg:text-right">
          No sign-up. Look around first, connect a wallet when you act.
        </motion.p>

        <div ref={ref} className="mt-14 [perspective:1400px] lg:mt-20">
          <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5, duration: 1, ease }} style={{ rotateX, scale, transformOrigin: "50% 0%" }}>
            <ProductShot />
          </motion.div>
        </div>
      </div>
    </header>
  );
}

/* ───────────────────────── Ticket (scroll-driven) ───────────────────────── */

const STEPS = [
  { stamp: "LOCKED", color: "#8B8BFF", title: "The buyer locks the payment.", body: "One signature creates the order and moves the full amount into the escrow contract. The supplier sees it before they do anything.", when: "Tue 24 Nov, 09:12" },
  { stamp: "PREPARING", color: "#B4B4C6", title: "The supplier starts.", body: "Once they mark it preparing, the buyer can only cancel if the delivery deadline passes before it's marked delivered.", when: "Tue 24 Nov, 14:40" },
  { stamp: "SHIPPED", color: "#B4B4C6", title: "It ships.", body: "A tracking reference goes on the order if there is one. Every step is its own Stellar transaction.", when: "Wed 25 Nov, 08:05" },
  { stamp: "DELIVERED", color: "#F5B940", title: "Delivered, with a note.", body: "The supplier writes who received it, where, and the waybill. The buyer's review period starts now, and the order can no longer be cancelled by the buyer.", when: "Thu 26 Nov, 16:22" },
  { stamp: "RELEASED", color: "#4CD490", title: "Paid, exactly once.", body: "The buyer confirms and either side releases. If the buyer goes quiet, the supplier can release when the review period ends.", when: "Fri 27 Nov, 10:03" },
] as const;

function TicketScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => setStep(Math.min(STEPS.length - 1, Math.max(0, Math.floor(v * STEPS.length)))));

  return (
    <section id="order" className="border-t border-hairline">
      <div ref={ref} className="relative" style={{ height: `${STEPS.length * 70 + 40}vh` }}>
        <div className="sticky top-0 flex h-svh items-center py-6">
          <div className="mx-auto grid w-full max-w-[1280px] grid-cols-1 items-center gap-6 px-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-start lg:gap-16">

            <div className="flex min-w-0 flex-col gap-6 max-lg:order-2">
              <h2 className="font-serif text-[clamp(32px,4vw,56px)] leading-none tracking-[-0.02em] max-lg:hidden">How an order moves</h2>
              <ol className="flex flex-col">
                {STEPS.map((s, i) => (
                  <li key={s.stamp} className={`border-t border-hairline py-4 transition-opacity duration-300 lg:py-5 ${i === step ? "opacity-100" : "opacity-55 max-lg:hidden"}`}>
                    <div className="grid grid-cols-[36px_1fr] gap-2">
                      <span className="pt-0.5 font-mono text-[12px] transition-colors" style={{ color: i <= step ? s.color : "#82829A" }}>0{i + 1}</span>
                      <div className="flex flex-col gap-1.5">
                        <strong className="text-[17px] font-medium">{s.title}</strong>
                        <AnimatePresence initial={false}>
                          {i === step ? (
                            <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="max-w-[440px] overflow-hidden text-[15px] leading-relaxed text-muted">
                              {s.body}
                            </motion.p>
                          ) : null}
                        </AnimatePresence>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="flex gap-1.5 lg:hidden" aria-hidden="true">
                {STEPS.map((s, i) => <span key={s.stamp} className="h-0.5 flex-1 rounded-full transition-colors" style={{ background: i <= step ? s.color : "#24242D" }} />)}
              </div>
            </div>

            <Ticket step={step} />
          </div>
        </div>
      </div>
    </section>
  );
}

const STAMP_POS = [
  { right: 6, top: 2, rotate: -9 },
  { right: 34, top: 40, rotate: 6 },
  { right: 2, top: 72, rotate: -4 },
  { right: 26, top: 14, rotate: 8 },
  { right: 4, top: 50, rotate: -6 },
];

function Ticket({ step }: { step: number }) {
  const rows: [string, React.ReactNode][] = [
    ["Buyer", <span key="b">Lagos Fabrication<span className="font-mono text-[12.5px] text-muted max-sm:hidden"> · GBBQ…SH5G</span></span>],
    ["Supplier", <span key="s">Ade Metalworks<span className="font-mono text-[12.5px] text-muted max-sm:hidden"> · GCXU…QVGK</span></span>],
    ["Deliver by", "Mon 30 Nov, 18:00"],
    ["Review period", "72 hours"],
    ["Tracking", step >= 2 ? <span key="t" className="font-mono text-[12.5px]">KT-88412</span> : <span key="t" className="text-subtle">none yet</span>],
  ];
  return (
    <div className="relative mx-auto w-full max-w-[440px] max-lg:order-1">
      <div className="relative rounded-[10px] border border-border bg-surface shadow-[0_40px_80px_-40px_#000]">
        <div className="flex items-start justify-between p-5 pb-4 sm:p-6 sm:pb-5">
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[10.5px] tracking-[0.14em] text-subtle">PURCHASE ORDER</span>
            <span className="font-mono text-[22px] font-medium tracking-[-0.01em]">PO-2041</span>
          </div>
          <LogoMark size={22} />
        </div>
        <dl className="grid grid-cols-[100px_minmax(0,1fr)] gap-y-2.5 px-5 pb-5 text-[13px] sm:px-6 sm:pb-6 max-lg:[@media(max-height:740px)]:hidden">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-subtle">{k}</dt>
              <dd className="truncate text-right">{v}</dd>
            </div>
          ))}
        </dl>

        {/* perforation */}
        <div className="relative h-0" aria-hidden="true">
          <span className="absolute -top-3 -left-px h-6 w-3 rounded-r-full border border-l-0 border-border bg-bg" />
          <span className="absolute -top-3 -right-px h-6 w-3 rounded-l-full border border-r-0 border-border bg-bg" />
          <span className="absolute inset-x-5 top-0 border-t border-dashed border-border" />
        </div>

        <div className="relative flex min-h-[176px] flex-col justify-between gap-5 p-5 pt-7 sm:min-h-[196px] sm:p-6 sm:pt-8">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] text-subtle">{step === 4 ? "Paid to the supplier" : "Held in escrow"}</span>
            <span className="flex items-baseline gap-2">
              <span className="font-serif text-[52px] leading-none tracking-[-0.02em]">2,450<span className="text-muted">.00</span></span>
              <span className="font-mono text-[12px] text-muted">TUSDC</span>
            </span>
          </div>
          <AnimatePresence mode="wait">
            <motion.span key={step} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="font-mono text-[11px] text-subtle">
              {STEPS[step].stamp.toLowerCase()} · {STEPS[step].when}
            </motion.span>
          </AnimatePresence>

          <div aria-hidden="true" className="pointer-events-none absolute top-5 right-4 h-[110px] w-[180px] sm:top-6 sm:right-5">
            {STEPS.map((s, i) =>
              i <= step ? (
                <motion.span
                  key={s.stamp}
                  initial={{ opacity: 0, scale: 1.7, rotate: STAMP_POS[i].rotate - 10 }}
                  animate={{ opacity: i === step ? 1 : 0.14, scale: 1, rotate: STAMP_POS[i].rotate }}
                  transition={{ type: "spring", stiffness: 420, damping: 22 }}
                  className="absolute rounded-[4px] border-2 px-2.5 py-1 font-mono text-[14px] font-semibold tracking-[0.12em] mix-blend-screen"
                  style={{ color: s.color, borderColor: s.color, right: STAMP_POS[i].right, top: STAMP_POS[i].top }}
                >
                  {s.stamp}
                </motion.span>
              ) : null,
            )}
          </div>
        </div>
      </div>
      <div className="mt-3 min-h-[68px] max-lg:hidden">
        <AnimatePresence>
          {step >= 3 ? (
            <motion.p key="note" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-[8px] border-l-2 border-amber bg-surface px-4 py-3 text-[13px] leading-relaxed text-muted">
              &ldquo;12 bales delivered to Gate B, Ikeja warehouse. Signed by Musa Bello. Waybill KT-88412.&rdquo;
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ───────────────────────── Terms sheet ───────────────────────── */

const TERMS: [string, string][] = [
  ["You lock the full amount with one signature. It sits in the contract, not with us.", "You see the payment is locked before you buy materials or ship anything."],
  ["Changed your mind before they start? Cancel, and it comes straight back.", "Can't fill the order? Decline it any time before the buyer confirms. They're refunded in the same transaction."],
  ["If they miss the delivery deadline and haven't marked it delivered, you can still cancel, even mid-shipment.", "Add a short delivery note on-chain: who received it, where, and the waybill."],
  ["You read the note and check the goods within your review period. If you don't respond by then, the supplier can release the payment.", "If the buyer goes quiet, you can release the payment yourself once the review period ends."],
];

function TermsSheet() {
  return (
    <Clause id="terms" title="Two sides, one set of terms. Both can read them.">
      <div className="grid grid-cols-1 md:grid-cols-2">
        {(["If you're buying", "If you're supplying"] as const).map((h, col) => (
          <div key={h} className={`flex flex-col ${col === 0 ? "md:border-r md:border-hairline md:pr-10" : "max-md:mt-14 md:pl-10"}`}>
            <h3 className="pb-4 text-[13px] font-medium text-muted">{h}</h3>
            {TERMS.map((pair, i) => (
              <motion.p
                key={i}
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ delay: i * 0.05 + col * 0.08, duration: 0.5, ease }}
                className="grid grid-cols-[28px_1fr] gap-2 border-t border-hairline py-5 text-[16px] leading-[1.55]"
              >
                <span className="pt-0.5 font-mono text-[12px] text-subtle">{String.fromCharCode(97 + i)}.</span>
                {pair[col]}
              </motion.p>
            ))}
            <Link href={col === 0 ? "/buy" : "/supply"} className="group mt-1 inline-flex items-center gap-2 self-start border-t border-hairline pt-5 text-[15px] font-medium text-accent no-underline">
              Open the {col === 0 ? "buyer" : "supplier"} app <span className="transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </div>
        ))}
      </div>
    </Clause>
  );
}

/* ───────────────────────── FAQ ───────────────────────── */

const FAQ: [string, string][] = [
  ["Do I need a wallet to look around?", "No. Open the buyer or supplier app and look at everything first. You only connect a Stellar wallet, like Freighter or xBull, when you create, lock, ship or release an order."],
  ["Who holds the money while an order is open?", "The escrow contract does, not Tradler and not the supplier. It can only send the money to that order's supplier when it's released, or back to that order's buyer if the order is cancelled."],
  ["What if the supplier never delivers?", "Before they start, you can cancel any time and get the full amount back. After they start, you can still cancel once the delivery deadline passes, as long as they haven't marked it delivered. Once it's marked delivered you can't cancel: you have the review period to check, and after it ends the supplier can release the payment. Escrow protects the payment, not the goods, so agree clear terms with your supplier."],
  ["What if the buyer never confirms delivery?", "Once the supplier marks the order delivered, the buyer has a review period, which they choose when they create the order. If it ends without a response, the supplier can release the payment themselves."],
  ["Which currencies can I pay in?", "TUSDC, a dollar stablecoin, and XLM, Stellar's own currency. Each order is in one of them, and the supplier is paid in the same one."],
  ["What does it cost?", "Tradler takes no cut. Each step is a Stellar transaction with a small network fee, paid in XLM from your wallet."],
];

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Clause id="faq" title="Questions buyers and suppliers ask first.">
      <div className="flex flex-col border-b border-hairline">
        {FAQ.map(([q, a], i) => {
          const on = open === i;
          return (
            <div key={q} className="border-t border-hairline">
              <h3>
                <button
                  type="button"
                  aria-expanded={on}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpen(on ? null : i)}
                  className="group grid w-full grid-cols-[1fr_36px] items-center gap-6 py-6 text-left"
                >
                  <span className={`text-[18px] leading-snug transition-colors sm:text-[20px] ${on ? "text-text" : "text-muted group-hover:text-text"}`}>{q}</span>
                  <span className={`flex size-9 items-center justify-center rounded-[6px] border transition-colors ${on ? "border-text text-text" : "border-border text-muted group-hover:border-muted"}`}>
                    <motion.svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" animate={{ rotate: on ? 45 : 0 }} transition={{ duration: 0.25, ease }} aria-hidden="true">
                      <path d="M7 2v10M2 7h10" />
                    </motion.svg>
                  </span>
                </button>
              </h3>
              <AnimatePresence initial={false}>
                {on ? (
                  <motion.div id={`faq-${i}`} role="region" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease }} className="overflow-hidden">
                    <p className="max-w-[680px] pb-7 text-[16px] leading-[1.65] text-muted">{a}</p>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </Clause>
  );
}

/* ───────────────────────── Closing ───────────────────────── */

function Closing() {
  return (
    <section className="relative overflow-hidden border-t border-hairline">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_60%_at_50%_100%,#5B5BF01A,transparent_70%)]" />
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-60px" }}
        transition={{ duration: 0.7, ease }}
        className="relative mx-auto flex max-w-[1280px] flex-col items-center gap-6 px-5 py-24 text-center sm:px-8 lg:py-32"
      >
        <h2 className="max-w-[760px] font-serif text-[clamp(40px,5.5vw,72px)] leading-[0.98] tracking-[-0.02em]">Pay your next supplier through escrow.</h2>
        <p className="max-w-[480px] text-[17px] leading-relaxed text-muted">Pick your side and look around. You only connect a wallet when you create, lock, ship or release.</p>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <Link href="/buy" className="group inline-flex h-12 items-center justify-center gap-2 rounded-[8px] bg-accent-solid px-5 text-[15px] font-medium text-white no-underline shadow-[inset_0_1px_0_#FFFFFF26] transition-colors hover:bg-accent-solid-hover">
            I&apos;m buying <span className="transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
          <Link href="/supply" className="group inline-flex h-12 items-center justify-center gap-2 rounded-[8px] border border-border bg-surface px-5 text-[15px] font-medium text-text no-underline transition-colors hover:border-muted">
            I&apos;m supplying <span className="transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        </div>
      </motion.div>
    </section>
  );
}

/* ───────────────────────── Footer ───────────────────────── */

const FOOTER: { title: string; links: [string, string, boolean?][] }[] = [
  { title: "Buyers", links: [["Open the buyer app", "/buy"], ["Create an order", "/buy/new"], ["Payment history", "/buy/payments"]] },
  { title: "Suppliers", links: [["Open the supplier app", "/supply"], ["Payments received", "/supply/payments"]] },
  { title: "Learn", links: [["How an order moves", "#order"], ["Terms for both sides", "#terms"], ["Questions", "#faq"]] },
  {
    title: "On Stellar",
    links: [
      ["Escrow contract", `${EXPLORER}/contract/${ESCROW_CONTRACT_ID}`, true],
      ["Get Freighter", "https://www.freighter.app", true],
      ["About Stellar", "https://stellar.org", true],
    ],
  },
];

function Footer() {
  return (
    <footer className="border-t border-hairline">
      <div className="mx-auto grid max-w-[1280px] grid-cols-2 gap-x-8 gap-y-12 px-5 pt-16 pb-12 sm:px-8 lg:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))]">
        <div className="col-span-2 flex flex-col gap-5 lg:col-span-1">
          <Link href="/" className="flex items-center gap-2.5 text-text no-underline">
            <LogoMark size={26} />
            <span className="text-[19px] font-semibold tracking-[-0.04em]">tradler</span>
          </Link>
          <p className="max-w-[280px] text-[14px] leading-relaxed text-muted">Supplier payments held in escrow on Stellar. Released on delivery, refunded on cancel.</p>
          <span className="flex items-center gap-2 font-mono text-[11.5px] text-subtle">
            <span className="size-1.5 rounded-full bg-accent" />
            Contract {shortAddress(ESCROW_CONTRACT_ID)}
          </span>
        </div>
        {FOOTER.map((col) => (
          <div key={col.title} className="flex flex-col gap-4">
            <h3 className="text-[13px] text-subtle">{col.title}</h3>
            <ul className="flex flex-col gap-3">
              {col.links.map(([label, href, ext]) => (
                <li key={label}>
                  {ext ? (
                    <a href={href} target="_blank" rel="noreferrer" className="text-[14px] text-text no-underline hover:text-accent">{label} <span className="text-subtle">↗</span></a>
                  ) : href.startsWith("#") ? (
                    <a href={href} className="text-[14px] text-text no-underline hover:text-accent">{label}</a>
                  ) : (
                    <Link href={href} className="text-[14px] text-text no-underline hover:text-accent">{label}</Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 border-t border-hairline px-5 py-5 text-[12.5px] text-subtle sm:px-8">
        <span>© 2026 Tradler</span>
        <span>Non-custodial. Tradler never holds your funds.</span>
      </div>

    </footer>
  );
}
