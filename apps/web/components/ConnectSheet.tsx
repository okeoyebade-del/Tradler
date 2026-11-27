"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { useWallet } from "@/lib/wallet";
import { Spinner } from "./ui";

/** Connect-on-act: a bottom sheet on phones, a centred modal on desktop. */
export function ConnectSheet() {
  const { intent, wallets, walletsLoaded, connecting, error, switching, connectWith, closeConnect } = useWallet();
  const open = intent !== null;
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const returnTo = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Move focus into the dialog once it has mounted.
    const t = setTimeout(() => panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return closeConnect();
      if (e.key !== "Tab" || !panel.current) return;
      // Keep Tab inside the dialog.
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      returnTo?.focus?.();
    };
  }, [open, closeConnect]);

  const sorted = [...wallets].sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable));

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center">
          <motion.div
            className="absolute inset-0 bg-[#050508A3] backdrop-blur-[8px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={closeConnect}
          />
          <motion.section
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="connect-title"
            className="relative flex max-h-[88dvh] w-full flex-col gap-5 overflow-y-auto rounded-t-3xl border-t border-border bg-surface px-5 pt-2.5 pb-[max(1.75rem,env(safe-area-inset-bottom))] lg:w-[440px] lg:rounded-[20px] lg:border lg:p-7"
            initial={{ y: "100%", opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", visualDuration: 0.35, bounce: 0 }}
          >
            <span aria-hidden="true" className="mx-auto h-1 w-9 rounded-full bg-border lg:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[12.5px] font-medium text-accent">{intent}</span>
                <h2 id="connect-title" className="text-xl font-semibold tracking-[-0.02em]">Connect a Stellar wallet</h2>
                <p className="text-sm leading-normal text-muted">Tradler never holds your keys. You sign every action in your wallet.</p>
              </div>
              <button type="button" data-autofocus aria-label="Close" onClick={closeConnect} className="flex size-11 flex-none items-center justify-center rounded-xl bg-raised text-muted hover:text-text">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
              </button>
            </div>

            {switching ? (
              <div role="status" className="flex gap-3 rounded-xl bg-amber-tint p-3.5 text-[13.5px] leading-normal text-text">
                <span className="mt-0.5 flex-none text-amber"><Spinner size={14} /></span>
                <span className="flex flex-col gap-1">
                  <span className="font-medium">Switch your wallet to Testnet</span>
                  <span className="text-muted">Your wallet is on another network. In Freighter, open the extension, tap the network at the top and pick <span className="text-text">Test Net</span>. We&apos;ll connect as soon as you switch.</span>
                </span>
              </div>
            ) : null}

            {error ? (
              <div role="alert" className="flex gap-3 rounded-xl bg-red-tint p-3.5 text-[13.5px] leading-normal text-text">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#FF7A7A" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" className="mt-0.5 flex-none"><path d="M8 2l6.5 11.5h-13zM8 6.5v3M8 11.8v.2" /></svg>
                <span>{error}</span>
              </div>
            ) : null}

            <ul className="flex flex-col">
              {sorted.length === 0 && !walletsLoaded ? (
                <li className="flex items-center gap-3 py-4 text-sm text-muted"><Spinner /> Looking for wallets…</li>
              ) : sorted.length === 0 ? (
                <li className="py-4 text-sm leading-relaxed text-muted">
                  We couldn&apos;t find a Stellar wallet in this browser.{" "}
                  <a href="https://www.freighter.app" target="_blank" rel="noreferrer" className="text-accent">Install Freighter ↗</a>, then reload this page.
                </li>
              ) : (
                sorted.map((w) => (
                  <li key={w.id}>
                    {w.isAvailable ? (
                      <button
                        type="button"
                        onClick={() => connectWith(w.id)}
                        disabled={connecting !== null}
                        className="grid h-14 w-full grid-cols-[28px_1fr_auto_16px] items-center gap-3 border-t border-hairline text-left text-[15px] font-medium text-text hover:bg-raised/60 disabled:opacity-60"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={w.icon} alt="" width={28} height={28} className="size-7 rounded-lg" />
                        <span>{w.name === "Varial" ? "Freighter (Varial)" : w.name}</span>
                        <span className="text-[12.5px] font-medium text-accent">{connecting === w.id ? <Spinner size={14} /> : "Detected"}</span>
                        <Chevron />
                      </button>
                    ) : (
                      <a href={w.url} target="_blank" rel="noreferrer" className="grid h-14 w-full grid-cols-[28px_1fr_auto_16px] items-center gap-3 border-t border-hairline text-[15px] font-medium text-text no-underline opacity-70 hover:opacity-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={w.icon} alt="" width={28} height={28} className="size-7 rounded-lg" />
                        <span>{w.name === "Varial" ? "Freighter (Varial)" : w.name}</span>
                        <span className="text-[12.5px] text-subtle">Not installed · Get</span>
                        <Chevron />
                      </a>
                    )}
                  </li>
                ))
              )}
            </ul>
            <p className="text-[12.5px] leading-normal text-subtle">After connecting, you go straight back to what you were doing.</p>
          </motion.section>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#82829A" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M6 4l4 4-4 4" /></svg>
  );
}
