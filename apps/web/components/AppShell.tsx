"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { motion } from "motion/react";
import { useWallet } from "@/lib/wallet";
import { useBalances } from "@/lib/hooks";
import { formatAmount } from "@/lib/format";
import type { Role } from "@/lib/orders";
import { AddressChip, Button, ButtonLink, Logo, LogoMark, RoleTag, Spinner } from "./ui";

type NavItem = { href: string; label: string; icon: React.ReactNode; exact?: boolean };

const icons = {
  orders: <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><rect x="2" y="4.5" width="9" height="9.5" rx="2" /><path d="M5 2h7a2 2 0 0 1 2 2v7.5" /></svg>,
  inbox: <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 9.5h3l1 2h4l1-2h3M2 9.5L3.5 3h9L14 9.5V14H2zM8 4.5V8M6.5 6.5L8 8l1.5-1.5" /></svg>,
  payments: <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M2 5.5h10M9 2.5l3 3-3 3M14 10.5H4M7 7.5l-3 3 3 3" /></svg>,
  plus: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>,
};

function navFor(role: Role): NavItem[] {
  const base = role === "buyer" ? "/buy" : "/supply";
  return [
    { href: base, label: "Orders", icon: role === "buyer" ? icons.orders : icons.inbox, exact: false },
    { href: `${base}/payments`, label: "Payments", icon: icons.payments, exact: true },
  ];
}

function SideLinks({ role, pathname }: { role: Role; pathname: string | null }) {
  const nav = navFor(role);
  const base = nav[0].href;
  const isActive = (n: NavItem) =>
    pathname === null ? false : n.label === "Orders" ? pathname === base || pathname.startsWith(`${base}/orders`) : pathname.startsWith(n.href);
  return (
    <>
      {nav.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={isActive(n) ? "page" : undefined}
          className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium no-underline ${isActive(n) ? "bg-raised text-text [&_svg]:text-accent" : "text-muted hover:text-text"}`}
        >
          {n.icon}
          {n.label}
        </Link>
      ))}
    </>
  );
}

function TabLinks({ role, pathname }: { role: Role; pathname: string | null }) {
  const nav = navFor(role);
  const base = nav[0].href;
  const isActive = (n: NavItem) =>
    pathname === null ? false : n.label === "Orders" ? pathname === base || pathname.startsWith(`${base}/orders`) : pathname.startsWith(n.href);
  return (
    <>
      {nav.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={isActive(n) ? "page" : undefined}
          className={`relative flex h-11 items-center justify-center gap-1.5 rounded-[22px] text-[13px] font-medium no-underline ${isActive(n) ? "text-text [&_svg]:text-accent" : "text-muted"}`}
        >
          {isActive(n) ? <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-[22px] bg-raised-2" transition={{ type: "spring", visualDuration: 0.3, bounce: 0.15 }} /> : null}
          <span className="relative flex items-center gap-1.5">{n.icon}{n.label}</span>
        </Link>
      ))}
    </>
  );
}

function LivePath({ children }: { children: (pathname: string | null) => React.ReactNode }) {
  return <>{children(usePathname())}</>;
}

/** Active-state nav: the path is only known at request time, so it streams in behind Suspense. */
function WithPath({ children }: { children: (pathname: string | null) => React.ReactNode }) {
  return (
    <Suspense fallback={children(null)}>
      <LivePath>{children}</LivePath>
    </Suspense>
  );
}

export function AppShell({ role, children }: { role: Role; children: React.ReactNode }) {
  const { address, openConnect, disconnect, wrongNetwork } = useWallet();
  const { balances } = useBalances(address);
  const roleLabel = role === "buyer" ? "Buying" : "Supplying";

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      {/* Desktop sidebar */}
      <aside className="hidden w-[232px] flex-none flex-col gap-6 border-r border-hairline px-3 py-5 lg:sticky lg:top-0 lg:flex lg:h-dvh">
        <div className="px-2">
          <Logo role={roleLabel} />
        </div>
        {role === "buyer" ? (
          <ButtonLink href="/buy/new" className="mx-1">{icons.plus}New order</ButtonLink>
        ) : null}
        <nav aria-label={roleLabel} className="flex flex-col gap-0.5">
          <WithPath>{(p) => <SideLinks role={role} pathname={p} />}</WithPath>
        </nav>
        <div className="mt-auto flex flex-col gap-2.5 px-1">
          {address ? (
            <>
              <AddressChip address={address} />
              <span className="text-xs text-subtle">
                Wallet ·{" "}
                <span className="tabular text-muted">{balances?.TUSDC !== undefined ? formatAmount(balances.TUSDC) : "—"}</span> TUSDC
              </span>
              <button type="button" onClick={disconnect} className="self-start text-xs text-subtle hover:text-text">Disconnect</button>
            </>
          ) : (
            <>
              <Button onClick={() => openConnect("To see your orders")}>Connect wallet</Button>
              <span className="text-xs leading-normal text-subtle">Look around freely. You connect when you act.</span>
            </>
          )}
          <Link href={role === "buyer" ? "/supply" : "/buy"} className="text-xs text-subtle no-underline hover:text-text">
            Open {role === "buyer" ? "supplier" : "buyer"} app →
          </Link>
        </div>
      </aside>

      {/* Phone / tablet top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-bg/85 px-4 backdrop-blur-md lg:hidden">
        <Link href="/" className="flex items-center gap-2 no-underline" aria-label="Tradler home">
          <LogoMark />
          <RoleTag>{roleLabel}</RoleTag>
        </Link>
        {address ? (
          <span className="flex items-center gap-1">
            <AddressChip address={address} />
            <button type="button" onClick={disconnect} aria-label="Disconnect wallet" className="flex size-10 items-center justify-center rounded-full text-subtle hover:text-text">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3H3.5A1.5 1.5 0 0 0 2 4.5v7A1.5 1.5 0 0 0 3.5 13H6M10.5 11l3-3-3-3M13.5 8H6" /></svg>
            </button>
          </span>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => openConnect("To see your orders")}>Connect</Button>
        )}
      </header>

      <main className="min-w-0 flex-1 px-6 pt-4 pb-[calc(8rem+env(safe-area-inset-bottom))] md:px-8 lg:px-10 lg:pt-8 lg:pb-12">
        {wrongNetwork ? (
          <div role="status" className="mb-5 flex items-center gap-3 rounded-xl bg-amber-tint px-4 py-3 text-[13.5px] leading-normal">
            <span className="flex-none text-amber"><Spinner size={14} /></span>
            <span><span className="font-medium">Your wallet is on another network.</span> <span className="text-muted">Switch it to Testnet and we&apos;ll pick it up automatically.</span></span>
          </div>
        ) : null}
        <div className="mx-auto w-full max-w-[1120px]">{children}</div>
      </main>

      {/* Phone pill tab bar */}
      <nav aria-label={roleLabel} className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex items-center gap-2 lg:hidden">
        <div className="grid h-[52px] flex-1 grid-cols-2 rounded-[26px] border border-border bg-surface/90 p-[3px] backdrop-blur-[16px]">
          <WithPath>{(p) => <TabLinks role={role} pathname={p} />}</WithPath>
        </div>
        {role === "buyer" ? (
          <Link href="/buy/new" aria-label="New order" className="flex size-[52px] flex-none items-center justify-center rounded-full bg-accent-solid text-white shadow-[inset_0_1px_0_#FFFFFF1F] active:scale-95">
            {icons.plus}
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
