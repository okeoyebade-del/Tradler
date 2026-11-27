"use client";

import { contract } from "@stellar/stellar-sdk";
import { ESCROW_CONTRACT_ID, HORIZON_URL, NETWORK_PASSPHRASE, RPC_URL, ASSETS, type AssetCode } from "./config";
import { toOrder, type Order } from "./orders";
import { ESCROW_SPEC } from "./escrow-spec";

const spec = new contract.Spec(ESCROW_SPEC);

type Signer = contract.ClientOptions["signTransaction"];
// The client's methods come from the contract's on-chain spec, so they're untyped here.
type EscrowClient = contract.Client & Record<string, (args?: Record<string, unknown>) => Promise<contract.AssembledTransaction<unknown>>>;

let readClient: Promise<EscrowClient> | null = null;

/** A read-only client (simulations only, no signer). Cached. */
function getReadClient(): Promise<EscrowClient> {
  if (!readClient) {
    readClient = Promise.resolve(
      new contract.Client(spec, { contractId: ESCROW_CONTRACT_ID, networkPassphrase: NETWORK_PASSPHRASE, rpcUrl: RPC_URL }) as EscrowClient,
    );
    readClient.catch(() => (readClient = null));
  }
  return readClient;
}

/** A client that signs with the connected wallet. */
export async function getWriteClient(publicKey: string, signTransaction: Signer): Promise<EscrowClient> {
  return new contract.Client(spec, {
    contractId: ESCROW_CONTRACT_ID,
    networkPassphrase: NETWORK_PASSPHRASE,
    rpcUrl: RPC_URL,
    publicKey,
    signTransaction,
  }) as EscrowClient;
}

/**
 * Text describing why a simulation failed: the raw host error ("Error(Contract, #N)") plus one
 * "FailedIn(<contract id>, #N)" per error event, so a failure inside a token contract can be told
 * apart from the escrow error with the same number.
 */
export function simulationError(tx: contract.AssembledTransaction<unknown>): string {
  const sim = tx.simulation as { error?: unknown; events?: unknown[] } | undefined;
  let out = typeof sim?.error === "string" ? sim.error : "";
  for (const ev of sim?.events ?? []) {
    try {
      const j = JSON.parse(JSON.stringify(ev)) as { event?: { contract_id?: string; body?: { v0?: { topics?: { symbol?: string; error?: { contract?: number } }[] } } } };
      const topics = j.event?.body?.v0?.topics ?? [];
      const code = topics[1]?.error?.contract;
      if (topics[0]?.symbol === "error" && code !== undefined && j.event?.contract_id) out += ` FailedIn(${j.event.contract_id}, #${code})`;
    } catch {
      /* unknown event shape; the raw error is still included */
    }
  }
  return out;
}

async function read<T>(method: string, args: Record<string, unknown>): Promise<T> {
  const client = await getReadClient();
  const tx = await client[method](args);
  const res = tx.result as unknown;
  if (res && typeof res === "object" && "isErr" in res && typeof (res as { isErr: () => boolean }).isErr === "function") {
    const r = res as { isErr: () => boolean; unwrap: () => T; error?: unknown };
    if (r.isErr()) {
      throw new Error(`${simulationError(tx)} ${JSON.stringify(r.error ?? "contract error")}`);
    }
    return r.unwrap();
  }
  return res as T;
}

export async function fetchOrder(id: bigint): Promise<Order> {
  return toOrder(await read<Record<string, unknown>>("get_order", { order_id: id }));
}

export async function fetchOrders(role: "buyer" | "supplier", address: string): Promise<Order[]> {
  const method = role === "buyer" ? "get_buyer_orders" : "get_supplier_orders";
  const key = role === "buyer" ? "buyer" : "supplier";
  const out: Order[] = [];
  for (let start = 0; start < 500; start += 50) {
    const page = await read<Record<string, unknown>[]>(method, { [key]: address, start, limit: 50 });
    out.push(...page.map(toOrder));
    if (page.length < 50) break;
  }
  return out.sort((a, b) => Number(b.id - a.id));
}

/** Classic balances from Horizon (also tells us whether a TUSDC trustline exists). */
export async function fetchBalances(address: string): Promise<{ balances: Partial<Record<AssetCode, bigint>>; exists: boolean }> {
  const res = await fetch(`${HORIZON_URL}/accounts/${address}`);
  if (res.status === 404) return { balances: {}, exists: false };
  if (!res.ok) throw new Error("Couldn't load balances");
  const data = (await res.json()) as { balances: { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string }[] };
  const balances: Partial<Record<AssetCode, bigint>> = {};
  for (const b of data.balances) {
    const stroops = BigInt(b.balance.replace(".", ""));
    if (b.asset_type === "native") balances.XLM = stroops;
    if (b.asset_code === "TUSDC" && b.asset_issuer === ASSETS.TUSDC.issuer) balances.TUSDC = stroops;
  }
  return { balances, exists: true };
}

/** Most recent orders on the whole contract, newest first (public data, no wallet needed). */
export async function fetchRecent(limit = 12): Promise<{ total: number; lockedTUSDC: bigint; orders: Order[] }> {
  const [count, locked] = await Promise.all([
    read<bigint | number>("order_count", {}),
    read<bigint | number>("total_locked", { token: ASSETS.TUSDC.contractId }),
  ]);
  const total = Number(count);
  const ids: bigint[] = [];
  for (let id = total; id >= 1 && ids.length < limit; id--) ids.push(BigInt(id));
  const settled = await Promise.allSettled(ids.map((id) => fetchOrder(id)));
  const orders = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  return { total, lockedTUSDC: BigInt(locked), orders };
}
