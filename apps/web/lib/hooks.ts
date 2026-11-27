"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fetchBalances, fetchOrder, fetchOrders, fetchRecent } from "./escrow";
import type { AssetCode } from "./config";
import type { Order, Role } from "./orders";

const POLL_MS = 12_000;

function usePolling(fn: () => Promise<void>, deps: unknown[], enabled = true) {
  const saved = useRef(fn);
  useEffect(() => {
    saved.current = fn;
  });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const tick = () => alive && saved.current().catch(() => undefined);
    tick();
    const t = setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled]);
}

export function useOrders(role: Role, address: string | null) {
  const [state, setState] = useState<{ key: string; orders: Order[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = `${role}:${address}`;
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!address) return;
    const mine = ++seq.current;
    try {
      const orders = await fetchOrders(role, address);
      if (mine !== seq.current) return; // a newer load started; drop this older answer
      setState({ key: `${role}:${address}`, orders });
      setError(null);
    } catch {
      setError("Couldn't load orders from the contract. Retrying…");
    }
  }, [role, address]);
  usePolling(load, [load], Boolean(address));
  // Only show orders that belong to the wallet currently connected.
  const orders = address && state?.key === key ? state.orders : null;
  return { orders, error, reload: load };
}

export function useOrder(id: bigint | null) {
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (id === null) return;
    const mine = ++seq.current;
    try {
      const o = await fetchOrder(id);
      if (mine !== seq.current) return; // a newer load started; drop this older answer
      setOrder(o);
      setError(null);
    } catch {
      if (mine !== seq.current) return;
      setError("We couldn't find that order on the escrow contract.");
    }
  }, [id]);
  usePolling(load, [load], id !== null);
  return { order, error, reload: load };
}

export function useBalances(address: string | null) {
  const [state, setState] = useState<{ key: string; balances: Partial<Record<AssetCode, bigint>>; exists: boolean } | null>(null);
  const load = useCallback(async () => {
    if (!address) return;
    try {
      const r = await fetchBalances(address);
      setState({ key: address, ...r });
    } catch {
      /* keep last known */
    }
  }, [address]);
  usePolling(load, [load], Boolean(address));
  const mine = address && state?.key === address ? state : null;
  return { balances: mine ? mine.balances : null, exists: mine ? mine.exists : null, reload: load };
}

/** Latest orders across the whole escrow contract. Public, so it works before a wallet connects. */
export function useRecent(limit = 12) {
  const [data, setData] = useState<{ total: number; lockedTUSDC: bigint; orders: Order[] } | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await fetchRecent(limit));
    } catch {
      /* keep last known */
    }
  }, [limit]);
  usePolling(load, [load], true);
  return data;
}

/** Re-renders every `ms` so countdowns stay fresh. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const noopSubscribe = () => () => {};
/** False during prerender and hydration, true once running in the browser. */
export function useMounted() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}
