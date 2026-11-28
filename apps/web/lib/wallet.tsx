"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ISupportedWallet } from "@creit.tech/stellar-wallets-kit/types";
import { NETWORK_PASSPHRASE } from "./config";
import { e2eBridge, e2eKit } from "./e2e-wallet";

type Kit = (typeof import("@creit.tech/stellar-wallets-kit/sdk"))["StellarWalletsKit"];

type SignTx = (xdr: string, opts?: { networkPassphrase?: string; address?: string }) => Promise<{ signedTxXdr: string; signerAddress?: string }>;

interface WalletState {
  address: string | null;
  ready: boolean;
  wrongNetwork: boolean;
  wallets: ISupportedWallet[];
  /** True while we wait for the user to switch their wallet to Testnet; it connects by itself once they do. */
  switching: boolean;
  /** True once the wallet list has been looked up (even if it came back empty). */
  walletsLoaded: boolean;
  /** Non-null while the connect sheet is open; holds the intent line ("To create this order"). */
  intent: string | null;
  connecting: string | null;
  error: string | null;
  /** Resolves with an address, opening the connect sheet first if needed. */
  requireWallet: (intent: string) => Promise<string>;
  openConnect: (intent?: string) => void;
  closeConnect: () => void;
  connectWith: (walletId: string) => Promise<void>;
  disconnect: () => Promise<void>;
  signTransaction: SignTx;
}

const Ctx = createContext<WalletState | null>(null);
const STORAGE_KEY = "tradler.wallet";

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const kit = useRef<Kit | null>(null);
  const [ready, setReady] = useState(false);
  const [address, setAddressState] = useState<string | null>(null);
  // Mirrors `address` so callbacks created before a connect still see the current wallet.
  const addressRef = useRef<string | null>(null);
  const setAddress = useCallback((a: string | null) => {
    addressRef.current = a;
    setAddressState(a);
  }, []);
  const [wallets, setWallets] = useState<ISupportedWallet[]>([]);
  const [intent, setIntent] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wrongNetwork, setWrongNetwork] = useState(false);
  const [walletsLoaded, setWalletsLoaded] = useState(false);
  // A wallet that answered but is on another network: we keep checking and connect it the moment it switches.
  const [pending, setPending] = useState<{ walletId: string; address: string } | null>(null);
  // The connected wallet, if it can report its network; checked in the background so a switch away is noticed.
  const [watching, setWatching] = useState<string | null>(null);
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  const waiters = useRef<{ resolve: (a: string) => void; reject: (e: Error) => void }[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const bridge = e2eBridge();
      if (bridge) {
        // Automated test run: the runner provides the wallets (see lib/e2e-wallet.ts).
        const k = e2eKit(bridge);
        kit.current = k as unknown as Kit;
        setWallets(await k.refreshSupportedWallets());
        setWalletsLoaded(true);
        let saved: string | null = null;
        try {
          saved = localStorage.getItem(STORAGE_KEY);
        } catch {
          /* storage blocked */
        }
        if (saved && bridge.wallets.some((w) => w.id === saved)) {
          k.setWallet(saved);
          setAddress((await k.getAddress()).address);
        }
        setReady(true);
        return;
      }
      // Only wallets that work without extra setup. MetaMask's Stellar snap is left out: it tries to
      // restore a session as soon as it's constructed and times out when the snap isn't installed.
      // Lobstr is left out too: its extension can't be told which network to sign for, so it can't use Testnet.
      const [{ StellarWalletsKit }, { Networks }, varial, albedo, xbull, rabet, hana] = await Promise.all([
        import("@creit.tech/stellar-wallets-kit/sdk"),
        import("@creit.tech/stellar-wallets-kit/types"),
        import("@creit.tech/stellar-wallets-kit/modules/varial"),
        import("@creit.tech/stellar-wallets-kit/modules/albedo"),
        import("@creit.tech/stellar-wallets-kit/modules/xbull"),
        import("@creit.tech/stellar-wallets-kit/modules/rabet"),
        import("@creit.tech/stellar-wallets-kit/modules/hana"),
      ]);
      if (cancelled) return;
      StellarWalletsKit.init({
        modules: [new varial.VarialModule(), new xbull.xBullModule(), new albedo.AlbedoModule(), new rabet.RabetModule(), new hana.HanaModule()],
        network: Networks.TESTNET,
      });
      kit.current = StellarWalletsKit;
      try {
        setWallets(await StellarWalletsKit.refreshSupportedWallets());
      } catch {
        /* list stays empty; the sheet shows a fallback */
      }
      if (!cancelled) setWalletsLoaded(true);
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(STORAGE_KEY);
      } catch {
        /* storage blocked */
      }
      if (saved) {
        try {
          StellarWalletsKit.setWallet(saved);
          const { address: a } = await StellarWalletsKit.getAddress();
          let sameNetwork = true;
          try {
            const net = await StellarWalletsKit.getNetwork();
            sameNetwork = !net?.networkPassphrase || net.networkPassphrase === NETWORK_PASSPHRASE;
          } catch {
            /* wallet can't report its network; signing will catch a mismatch */
          }
          if (!cancelled && a && sameNetwork) {
            setAddress(a);
            setWatching(saved);
          }
          if (!cancelled && a && !sameNetwork) {
            setWrongNetwork(true);
            setPending({ walletId: saved, address: a });
          }
        } catch {
          /* wallet locked or permission revoked; stay disconnected */
        }
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [setAddress]);

  const finishWaiters = useCallback((a: string | null, err?: Error) => {
    const list = waiters.current;
    waiters.current = [];
    for (const w of list) {
      if (a) w.resolve(a);
      else w.reject(err ?? new Error("Wallet not connected"));
    }
  }, []);

  const openConnect = useCallback((i?: string) => {
    setError(null);
    setIntent(i ?? "To see your orders");
  }, []);

  const closeConnect = useCallback(() => {
    setIntent(null);
    setConnecting(null);
    // Only a first-time connect is abandoned; a connected wallet that switched away keeps being watched.
    if (!addressRef.current) setPending(null);
    finishWaiters(null, new Error("Connection cancelled"));
  }, [finishWaiters]);

  const complete = useCallback(
    (walletId: string, a: string, reportsNetwork: boolean) => {
      setWrongNetwork(false);
      setPending(null);
      setAddress(a);
      setWatching(reportsNetwork ? walletId : null);
      try {
        localStorage.setItem(STORAGE_KEY, walletId);
      } catch {
        /* ignore */
      }
      setIntent(null);
      setConnecting(null);
      finishWaiters(a);
    },
    [finishWaiters, setAddress],
  );

  // Waiting for a network switch: check every 1.5 s and connect the moment the wallet is on Testnet.
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(async () => {
      try {
        const net = await kit.current?.getNetwork();
        if (net?.networkPassphrase === NETWORK_PASSPHRASE) complete(pending.walletId, pending.address, true);
      } catch {
        /* wallet locked for a moment; keep checking */
      }
    }, 1500);
    return () => clearInterval(t);
  }, [pending, complete]);

  // While connected, notice if the user switches the wallet away from Testnet.
  useEffect(() => {
    if (!watching || !address) return;
    const t = setInterval(async () => {
      try {
        const net = await kit.current?.getNetwork();
        if (net?.networkPassphrase && net.networkPassphrase !== NETWORK_PASSPHRASE) {
          setWrongNetwork(true);
          setPending({ walletId: watching, address });
        }
      } catch {
        /* ignore */
      }
    }, 5000);
    return () => clearInterval(t);
  }, [watching, address]);

  const connectWith = useCallback(
    async (walletId: string) => {
      const k = kit.current;
      if (!k) return;
      setError(null);
      setConnecting(walletId);
      try {
        k.setWallet(walletId);
        const { address: a } = await k.fetchAddress();
        let reportsNetwork = false;
        try {
          const net = await k.getNetwork();
          reportsNetwork = Boolean(net?.networkPassphrase);
          if (net?.networkPassphrase && net.networkPassphrase !== NETWORK_PASSPHRASE) {
            // Wallets can't be switched from a website, so we wait for the user and connect as soon as they do.
            setWrongNetwork(true);
            setPending({ walletId, address: a });
            setConnecting(null);
            return;
          }
        } catch {
          /* Albedo, xBull, Rabet and Hana don't report a network; we pass Testnet with every signature instead */
        }
        complete(walletId, a, reportsNetwork);
      } catch (e) {
        setConnecting(null);
        setError(e instanceof Error && e.message ? e.message : "Couldn't connect. Open your wallet, approve Tradler, then try again.");
      }
    },
    [complete],
  );

  const disconnect = useCallback(async () => {
    try {
      await kit.current?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setAddress(null);
    setPending(null);
    setWatching(null);
    setWrongNetwork(false);
  }, [setAddress]);

  const requireWallet = useCallback(
    (i: string) => {
      // On the wrong network, signing would fail: show the sheet and carry on once the wallet is on Testnet.
      if (addressRef.current && !pendingRef.current) return Promise.resolve(addressRef.current);
      return new Promise<string>((resolve, reject) => {
        waiters.current.push({ resolve, reject });
        openConnect(i);
      });
    },
    [openConnect],
  );

  // Stable identity: reads the wallet from refs at call time, so a transaction started
  // before connecting (connect-when-you-act) signs with the wallet that was just connected.
  const signTransaction: SignTx = useCallback(async (xdr, opts) => {
    const k = kit.current;
    const a = addressRef.current;
    if (!k || !a) throw new Error("Wallet not connected");
    return k.signTransaction(xdr, { networkPassphrase: opts?.networkPassphrase ?? NETWORK_PASSPHRASE, address: a });
  }, []);

  const switching = pending !== null;
  const value = useMemo<WalletState>(
    () => ({ address, ready, wrongNetwork, switching, wallets, walletsLoaded, intent, connecting, error, requireWallet, openConnect, closeConnect, connectWith, disconnect, signTransaction }),
    [address, ready, wrongNetwork, switching, wallets, walletsLoaded, intent, connecting, error, requireWallet, openConnect, closeConnect, connectWith, disconnect, signTransaction],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet(): WalletState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet must be used inside WalletProvider");
  return v;
}
