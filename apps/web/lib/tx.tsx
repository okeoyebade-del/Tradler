"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { contract } from "@stellar/stellar-sdk";
import { useWallet } from "./wallet";
import { getWriteClient, simulationError } from "./escrow";
import { explainError } from "./orders";
import { shortHash, txUrl } from "./format";

type Stage = "signature" | "submitting" | "done" | "pending" | "failed";
interface Toast {
  id: number;
  stage: Stage;
  title: string;
  line: string;
  hash?: string;
  /** Money reached the supplier: the only success shown in green. */
  released?: boolean;
}

type Client = Awaited<ReturnType<typeof getWriteClient>>;

export interface TxRequest {
  /** Shown above the connect sheet if the wallet isn't connected yet. */
  intent: string;
  /** "Locking", "Releasing"… shown while submitting. */
  verb: string;
  /** Success toast title, e.g. "Payment locked". */
  done: string;
  build: (client: Client, address: string) => Promise<contract.AssembledTransaction<unknown>>;
  /** Set for release_payment, so the success check is green (green is reserved for Released). */
  released?: boolean;
}

interface TxState {
  run: (req: TxRequest) => Promise<{ hash: string; result: unknown } | null>;
  busy: boolean;
}

const Ctx = createContext<TxState | null>(null);

let nextId = 1;

export function TxProvider({ children }: { children: React.ReactNode }) {
  const { requireWallet, signTransaction } = useWallet();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const upsert = (t: Toast) => setToasts((ts) => [...ts.filter((x) => x.id !== t.id), t]);
  const dismiss = (id: number) => setToasts((ts) => ts.filter((x) => x.id !== id));

  const run = useCallback(
    async (req: TxRequest) => {
      if (inFlight.current) return null; // one money action at a time; ignores double taps
      inFlight.current = true;
      setBusy(true);
      let address: string;
      try {
        address = await requireWallet(req.intent);
      } catch {
        inFlight.current = false;
        setBusy(false);
        return null;
      }
      const id = nextId++;
      let hash = "";
      try {
        const client = await getWriteClient(address, signTransaction);
        const tx = await req.build(client, address);
        const sim = tx.result as unknown;
        if (sim && typeof sim === "object" && "isErr" in sim && (sim as { isErr: () => boolean }).isErr()) {
          // The SDK keeps only the error's doc text; the raw simulation error still carries "Error(Contract, #N)".
          throw new Error(`${simulationError(tx)} ${JSON.stringify((sim as { error?: unknown }).error ?? "Contract error")}`);
        }
        upsert({ id, stage: "signature", title: "Waiting for signature", line: "Approve in your wallet." });
        await tx.sign({ signTransaction });
        try {
          const raw = tx.signed?.hash();
          hash = raw ? Array.from(raw as Uint8Array, (b) => b.toString(16).padStart(2, "0")).join("") : "";
        } catch {
          /* hash is only for the explorer link */
        }
        upsert({ id, stage: "submitting", title: `${req.verb}…`, line: "Submitting to Stellar. This takes a few seconds." });
        const sent = await tx.send();
        hash = sent.sendTransactionResponse?.hash ?? hash;
        const status = sent.getTransactionResponse?.status;
        if (status !== "SUCCESS") throw new Error(`Transaction ${status ?? "failed"} on chain`);
        const result = sent.result;
        upsert({ id, stage: "done", title: req.done, line: "Confirmed on Stellar.", hash, released: req.released });
        setTimeout(() => dismiss(id), 7000);
        return { hash, result };
      } catch (e) {
        const text = e instanceof Error ? e.message : String(e);
        if (/^Waited \d+ seconds/.test(text)) {
          upsert({ id, stage: "pending", title: "Still confirming", line: "Stellar hasn't confirmed it yet. Check the transaction before trying again.", hash });
        } else {
          upsert({ id, stage: "failed", title: "Transaction didn't go through", line: explainError(e), hash: /on chain$/.test(text) ? hash : undefined });
        }
        return null;
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [requireWallet, signTransaction],
  );

  return (
    <Ctx.Provider value={{ run, busy }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-24 z-[60] flex flex-col items-center gap-2 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:items-end">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: "spring", visualDuration: 0.35, bounce: 0 }}
              role={t.stage === "failed" ? "alert" : "status"}
              className="pointer-events-auto flex w-full max-w-[360px] gap-3 rounded-[14px] border border-border bg-raised px-4 py-3.5 shadow-[0_12px_32px_#00000066]"
            >
              <span className="mt-0.5 flex-none">
                {t.stage === "done" ? (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke={t.released ? "#4CD490" : "#8B8BFF"} strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
                ) : t.stage === "pending" ? (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#F5B940" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M8 5v3l2 1.5" /></svg>
                ) : t.stage === "failed" ? (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#FF7A7A" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M8 5v3.5M8 11v.2" /></svg>
                ) : (
                  <span className="block size-4 animate-[tr-spin_0.9s_linear_infinite] rounded-full border-[1.5px] border-accent border-r-transparent" />
                )}
              </span>
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium">{t.title}</span>
                <span className="text-[13px] leading-snug text-muted">{t.line}</span>
                {t.hash ? (
                  <a href={txUrl(t.hash)} target="_blank" rel="noreferrer" className="mt-1 font-mono text-[12.5px] text-accent hover:text-accent-hover">
                    View transaction {shortHash(t.hash)} ↗
                  </a>
                ) : null}
              </span>
              {t.stage === "done" || t.stage === "failed" || t.stage === "pending" ? (
                <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="-m-2 flex size-8 flex-none items-center justify-center text-subtle hover:text-text">
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
                </button>
              ) : null}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export function useTx(): TxState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTx must be used inside TxProvider");
  return v;
}
