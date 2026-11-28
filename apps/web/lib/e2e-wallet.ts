// Test wallets for the automated end-to-end run and the recorded demo.
// Only used when the app is built with NEXT_PUBLIC_E2E=1 AND the test runner has injected
// window.__tradlerE2E. Signing happens in the test runner with testnet test keys; no key
// ever reaches the page. Normal builds never include this path.
import type { ISupportedWallet } from "@creit.tech/stellar-wallets-kit/types";
import { NETWORK_PASSPHRASE } from "./config";

export interface E2EBridge {
  wallets: { id: string; name: string; address: string }[];
  sign: (walletId: string, xdr: string, networkPassphrase: string) => Promise<string>;
}

declare global {
  interface Window {
    __tradlerE2E?: E2EBridge;
  }
}

export function e2eBridge(): E2EBridge | null {
  if (process.env.NEXT_PUBLIC_E2E !== "1" || typeof window === "undefined") return null;
  return window.__tradlerE2E ?? null;
}

const ICON =
  "data:image/svg+xml;utf8," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><rect width="28" height="28" rx="7" fill="#5B5BF0"/><path d="M9 14.5l3.2 3.2L19 11" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>');

/** A stand-in for StellarWalletsKit's static API, backed by the test runner. */
export function e2eKit(b: E2EBridge) {
  let selected = "";
  const address = () => {
    const w = b.wallets.find((x) => x.id === selected);
    if (!w) throw new Error("Wallet not connected");
    return { address: w.address };
  };
  return {
    setWallet: (id: string) => void (selected = id),
    getAddress: async () => address(),
    fetchAddress: async () => address(),
    getNetwork: async () => ({ network: "TESTNET", networkPassphrase: NETWORK_PASSPHRASE }),
    signTransaction: async (xdr: string, opts?: { networkPassphrase?: string }) => ({
      signedTxXdr: await b.sign(selected, xdr, opts?.networkPassphrase ?? NETWORK_PASSPHRASE),
      signerAddress: address().address,
    }),
    disconnect: async () => void (selected = ""),
    refreshSupportedWallets: async (): Promise<ISupportedWallet[]> =>
      b.wallets.map((w) => ({ id: w.id, name: w.name, type: "HOT_WALLET", isAvailable: true, isPlatformWrapper: false, icon: ICON, url: "" })),
  };
}
