# Tradler — System Architecture

> Status: **Planning, decisions final** (see §14). Nothing here is implemented yet.
> Contract-level detail (state machine, auth rules, errors, events, tests) lives in [contracts-architecture.md](contracts-architecture.md).

---

## 1. What we're building

Tradler is a supplier payment platform. Buyer funds sit in a Soroban escrow contract on **Stellar Testnet** until delivery is confirmed, and then they're released to the supplier. Eligible cancellations return the funds to the buyer.

**Core flow:** Create Order → Fund Escrow → (Supplier fulfils) → Confirm Delivery → Release Payment
**Alternate flow:** Cancel → Refund

### In scope
- One Soroban escrow contract on Testnet
- One **Next.js app** containing the Buyer dashboard, the Supplier dashboard, and the API (route handlers)
- Wallet connect and signing (Freighter plus others through a wallet kit)
- A **Supabase** (Postgres) database, accessed **only** by the route handlers, that records verified transaction hashes and history
- Automated contract tests, an E2E report, docs, and a demo

### Out of scope (from the brief)
Mainnet, real money and fiat, bank or mobile-money rails, logistics APIs or GPS, KYC/AML, automated dispute resolution, lending, inventory, native mobile apps, multi-chain, production-scale ops.

---

## 2. System context

```mermaid
flowchart LR
    B[Buyer<br/>browser + wallet] --> UI
    S[Supplier<br/>browser + wallet] --> UI
    subgraph App["Next.js app (one deployment on Vercel)"]
      UI[Pages / React UI<br/>+ tx pipeline]
      API[Route handlers<br/>/api/*]
    end
    UI -->|simulate / send / poll<br/>signed by wallet| RPC[(Soroban RPC<br/>Testnet)]
    RPC --> C[[Escrow Contract]]
    C --> T[[Token SACs<br/>XLM / TUSDC]]
    UI -->|"report tx hash / read history"| API
    API -->|verify tx, read events,<br/>read get_order| RPC
    API -->|service-role key| DB[(Supabase<br/>Postgres)]
    UI -.->|explorer links| EXP[stellar.expert]
```

**Who does what**

| Piece | Does | Never does |
|---|---|---|
| **Escrow contract** | Holds funds, enforces every rule, emits events | — |
| **Browser (UI)** | Builds transactions, asks the wallet to sign, submits them to RPC | Hold private keys (the wallet does that) |
| **Route handlers** | Verify transactions on-chain, store hashes and history, serve dashboard lists | Sign or submit user transactions, hold user keys, move funds |
| **Supabase** | Cache of orders and verified event history | Act as the source of truth for status or balances |

**Trust boundary:** only the contract decides who can move money. If the API or database is wrong or down, funds stay safe, and the UI falls back to reading the contract directly.

---

## 3. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Contract | Rust + `soroban-sdk` | Required (Soroban) |
| App | **Next.js (App Router) + TypeScript + Tailwind + shadcn/ui** | UI and API in one codebase, one deploy |
| API | **Next.js Route Handlers** (`app/api/**/route.ts`, `runtime = 'nodejs'`) | Replaces a separate backend. The Node runtime is needed for `@stellar/stellar-sdk` |
| Wallets | **Stellar Wallets Kit** (`@creit.tech/stellar-wallets-kit`) | Freighter, xBull, Albedo, LOBSTR, Hana behind one API |
| Chain client | `@stellar/stellar-sdk` + generated contract bindings | Type-safe calls, used by both browser and route handlers |
| Data fetching | TanStack Query | Caching, polling, refetch after each transaction |
| DB | **Supabase (Postgres)** via `@supabase/supabase-js`, used only in route handlers with the service-role key | Serverless functions can't keep data between requests. Free tier, a dashboard to inspect data, SQL migrations through the Supabase CLI |
| Scheduled sync | **Vercel Cron** → `/api/sync` | Safety net that picks up transactions made outside the UI |
| Hosting | **Vercel** (app + API + cron) + **Supabase** | Two services in total |
| Testing | `cargo test`, Vitest, scenario scripts on Testnet, manual UI checklist | |

The browser never connects to Supabase. Every table has **Row Level Security enabled with no public policies**, so even a leaked anon key can read or write nothing. All access goes through route handlers that use the service-role key, which only exists server-side.

---

## 4. Repository layout

```
tradler/
├── contracts/
│   └── escrow/                     # Soroban contract (Rust)
│       ├── src/{lib.rs, types.rs, errors.rs, events.rs, storage.rs}
│       └── src/test/
├── packages/
│   ├── escrow-client/              # generated TS bindings
│   └── shared/                     # status enum + labels, error-code map, amount formatting, explorer links
├── apps/
│   └── web/                        # the Next.js app (UI + API)
│       ├── app/
│       │   ├── page.tsx                    # landing / connect
│       │   ├── buyer/…                     # buyer pages
│       │   ├── supplier/…                  # supplier pages
│       │   ├── history/page.tsx
│       │   └── api/
│       │       ├── tx/route.ts             # POST: report + verify a tx hash
│       │       ├── orders/route.ts         # GET: list by buyer/supplier
│       │       ├── orders/[id]/route.ts    # GET: one order + events
│       │       ├── orders/[id]/metadata/route.ts  # POST: optional title/description
│       │       ├── history/route.ts        # GET: payment history for an address
│       │       └── sync/route.ts           # GET: pull new contract events (cron + lazy)
│       ├── lib/
│       │   ├── wallet/             # wallet kit setup, network guard
│       │   ├── tx/                 # simulate → sign → send → poll pipeline (browser)
│       │   ├── chain/              # server-side RPC helpers: verifyTx, readOrder, fetchEvents
│       │   └── db/                 # Supabase server client + typed queries (server-only)
│       └── vercel.json             # cron schedule
├── supabase/
│   └── migrations/                 # SQL schema (tables, indexes, RLS on)
├── scripts/
│   ├── deploy.sh                   # build + deploy + bindings → deployments/testnet.json
│   ├── setup-assets.ts             # create TUSDC, fund + trustline test accounts
│   └── scenarios/                  # scripted testnet E2E runs
├── deployments/testnet.json
└── docs/
    ├── architecture.md · contracts-architecture.md
    ├── lifecycle-and-auth.md       # deliverable
    ├── setup.md                    # deliverable
    ├── e2e-report.md               # deliverable
    └── evidence/
```

Server-only modules (`lib/db`, `lib/chain`) import `server-only`, so they can't end up in the browser bundle by accident.

---

## 5. Roles and identity

- **Role belongs to an order, not to an account.** For any given order, a wallet is the buyer or the supplier. One wallet can buy on some orders and supply on others.
- The **Buyer dashboard** shows orders where `buyer == connectedAddress`. The **Supplier dashboard** shows orders where `supplier == connectedAddress`. A toggle switches between them.
- **No logins, sessions or passwords.** The wallet address is the identity, and the contract checks every signature.
- **The API needs no auth for its main job.** `POST /api/tx` only stores what it can verify on-chain itself (§8.3), so a fake or forged report gets rejected.
- **No off-chain order metadata in v1.** The on-chain reference, amount, asset, deadline and delivery note are enough to run and demo the flow, and the API stays auth-free. If we add descriptions later, that endpoint will require a wallet-signed message (SEP-53 `signMessage`) from the order's buyer.

---

## 6. Order lifecycle, end to end

### 6.1 Happy path

```mermaid
sequenceDiagram
    actor Buyer
    actor Supplier
    participant UI as Next.js UI
    participant API as /api routes
    participant C as Escrow Contract
    participant T as Token SAC

    Buyer->>UI: Connect wallet
    Buyer->>UI: New order (supplier, asset, amount, ref, deadline, review period)
    UI->>C: simulate → sign → send create_and_fund (one signature)
    C->>T: transfer buyer → contract
    UI->>API: POST /api/tx {hash}
    API->>C: verify tx + read order → store

    Supplier->>UI: Connect wallet → sees funded order
    Supplier->>C: mark_processing / mark_shipped
    Supplier->>C: mark_delivered(delivery_note)
    UI->>API: POST /api/tx {hash} (after each)

    Buyer->>UI: Read delivery note
    Buyer->>C: confirm_delivery
    Supplier->>C: release_payment (or buyer does)
    C->>T: transfer contract → supplier
    UI->>API: POST /api/tx {hash}
    UI-->>Buyer: "Paid to supplier" + explorer link
    UI-->>Supplier: "Payment received" + explorer link
```

"Create order" (no funding) followed later by "Fund" is still available. It's the path for the insufficient-balance scenario, and for buyers who want to create first and fund later.

### 6.2 Cancel and refund (one transaction)

```mermaid
sequenceDiagram
    actor Buyer
    participant UI
    participant API
    participant C as Escrow Contract
    participant T as Token SAC
    Buyer->>UI: Cancel order (eligible per matrix)
    UI->>C: cancel_order(reason)
    alt order was funded
        C->>T: transfer contract → buyer (exact amount)
        C-->>C: emit order_cancelled + order_refunded
    else not funded
        C-->>C: emit order_cancelled
    end
    UI->>API: POST /api/tx
    UI-->>Buyer: "Refunded" (or "Cancelled") + tx link
```

Cancelling a funded order refunds it in the same transaction. Funds can't get stuck in a "refund pending" state, and the user signs only once. The cancellation and the refund are still separate, verifiable records, because they're two distinct events in that transaction.

### 6.3 Status → UI label mapping

Kept in `packages/shared`, used by every page:

| On-chain status | Buyer sees | Supplier sees | Funds |
|---|---|---|---|
| `Created` | Awaiting your funding | Awaiting buyer funding (don't ship) | Not locked |
| `Funded` | Funded, in escrow | **Funded, safe to fulfil** | 🔒 Locked |
| `Processing` | Supplier preparing | Processing | 🔒 Locked |
| `Shipped` | In transit | Shipped | 🔒 Locked |
| `Delivered` | **Delivery submitted, review & confirm** (countdown) | Awaiting buyer confirmation (countdown) | 🔒 Locked |
| `Confirmed` | Confirmed, release pending | **Confirmed, claim payment** | 🔒 Locked |
| `Released` | Paid to supplier ✅ | Payment received ✅ | → Supplier |
| `Cancelled` | Cancelled (was never funded) | Cancelled | Never locked |
| `Refunded` | Cancelled & refunded ✅ | Cancelled, refunded to buyer | → Buyer |

The order page shows a timeline, and each step links to its transaction on stellar.expert.

---

## 7. Transaction pipeline (browser)

All contract writes go through `lib/tx/submit.ts`. The **browser** submits, because the user's wallet must sign. Route handlers only verify.

1. **Pre-checks:** wallet connected, Testnet passphrase, role matches, status allows the action, balance ≥ amount, trustline exists.
2. **Build** the invocation with the generated client.
3. **Simulate** on RPC. If simulation returns a contract error, map the code to a friendly message and **stop before asking for a signature**.
4. **Assemble** with the footprint and fees from simulation.
5. **Sign** in the wallet.
6. **Send** with `sendTransaction`.
7. **Poll** `getTransaction(hash)` until `SUCCESS` or `FAILED` (about 30s timeout).
8. **Report**: `POST /api/tx { hash }`, fire-and-forget. If the report is lost, `/api/sync` picks the transaction up later anyway.
9. **Refresh** with a TanStack Query invalidation, so both dashboards update.

**Error → message map (examples)**

| Contract error | UI message |
|---|---|
| `Unauthorized` | "Only the buyer or supplier on this order can do this." |
| `InvalidState` | "This order is already {status}, so that action isn't available." |
| `InsufficientBalance` | "You need {amount} {asset} to fund this order. Your balance: {bal}." |
| `DuplicateReference` | "You already have an order with reference {ref}." |
| `DeadlineNotPassed` | "You can cancel after {deadline} if the supplier hasn't delivered." |
| `ReviewPeriodActive` | "The buyer has until {time} to review the delivery." |
| Wallet rejected | "Transaction cancelled in wallet." |
| tx `FAILED` / timeout | "Transaction failed on Stellar Testnet. Hash: {link}" |

These checks are for UX only. **Real enforcement is the contract.**

---

## 8. API (Next.js route handlers)

### 8.1 Why we still need a server side
- **Transaction hashes.** A contract can't know its own tx hash, so something has to store them.
- **History beyond the RPC retention window.** Public Testnet RPC only keeps a few days of events and transactions, so we save them while they're fresh.
- **Fast dashboard lists and payment history** without the browser fetching every order from RPC.

### 8.2 Routes

| Route | Method | Auth | Purpose |
|---|---|---|---|
| `/api/tx` | POST `{hash}` | none (verified on-chain) | Verify a tx and ingest its events (§8.3) |
| `/api/orders?buyer=G…` / `?supplier=G…` | GET | none | Dashboard lists from DB, plus a live `get_order` refresh for non-terminal orders |
| `/api/orders/[id]` | GET | none | Order (fresh from chain) + event timeline with hashes |
| `/api/history?address=G…` | GET | none | Releases and refunds involving this address, with amounts and tx links |
| `/api/sync` | GET | `CRON_SECRET` header for cron. Lazy calls are rate-limited | Pull new contract events since the last cursor (§8.4) |
| `/api/orders/[id]/metadata` | POST | wallet-signed message | *(Optional)* title/description |

All handlers set `export const runtime = 'nodejs'` and validate input with Zod. That covers hash format, G-address format and numeric ids.

### 8.3 `POST /api/tx`: verify before storing

```
1. rpc.getTransaction(hash)
     NOT_FOUND → 202 "pending" (client may retry)
     FAILED    → store in tx_attempts as FAILED (evidence of rejected txs), return 200
     SUCCESS   → continue
2. Decode envelope: must be InvokeHostFunction on ESCROW_CONTRACT_ID, otherwise 400
3. Extract contract events from the tx result meta (only events emitted by our contract)
4. Upsert each event → order_events  (unique on tx_hash + event_index, so it's idempotent)
5. For each order id touched: simulate get_order(id) → upsert orders
6. Return the updated order(s)
```

Everything stored is derived from the chain, so anyone may call this endpoint. The worst a malicious caller can do is make us ingest a real transaction slightly early.

### 8.4 `/api/sync`: safety net
- Calls `getEvents({ contractIds: [ESCROW_ID], cursor })` from the stored cursor and ingests the results exactly as in §8.3, steps 3–5. Each RPC event includes its `txHash`.
- **Triggered by:**
  - **Vercel Cron.** On the Hobby plan, cron runs at most once a day, which is still well inside the RPC retention window. A Pro plan, or a free external pinger such as cron-job.org, can run it every few minutes.
  - **Lazy sync.** When a dashboard loads, it calls `/api/sync` at most once per 30s, guarded by a DB timestamp.
- This catches transactions that never went through our UI, such as CLI calls, scenario scripts and attack tests. Those still appear in history.
- **Reconcile mode** (`/api/sync?reconcile=1`, cron secret only): loops `id = 1..order_count()` and re-reads every order. It repairs the `orders` cache if events were ever missed.

### 8.5 Database tables (Supabase, defined in `supabase/migrations/*.sql`)

Generate TypeScript types with `supabase gen types typescript` so the queries in `lib/db` are typed.

| Table | Key columns | Purpose |
|---|---|---|
| `orders` | `order_id` PK, buyer, supplier, token, amount, reference, status, escrowed, deadlines, timestamps, `delivery_note`, `updated_ledger` | Cache of on-chain `Order` |
| `order_events` | `id`, `order_id`, `type`, `tx_hash`, `event_index`, `ledger`, `closed_at`, `actor`, `amount`, `raw_json`; UNIQUE(`tx_hash`,`event_index`) | Verifiable history |
| `tx_attempts` | `tx_hash` PK, `order_id?`, `function`, `source`, `status` (SUCCESS/FAILED), `error_code?`, `ledger` | All reported transactions, including on-chain failures |
| `sync_state` | singleton: `cursor`, `last_ledger`, `last_run_at` | Sync bookkeeping |
| `order_metadata` *(optional)* | `order_id`, `title`, `description` | Off-chain extras |

Money amounts are stored as `numeric`/text (the contract's `i128` in stroops), never as floats.

### 8.6 Fallback when the API is down
Dashboards detect API failure and read directly from the contract, using `get_buyer_orders`, `get_supplier_orders` and `get_order` from the browser. Status and actions keep working. Only the hash timeline is missing until the API is back.

---

## 9. Pages

| Route | Who | Contents |
|---|---|---|
| `/` | all | Landing, connect wallet, choose Buyer or Supplier |
| `/buyer` | buyer | Stats (open, in escrow, paid, refunded), order table with status filters |
| `/buyer/orders/new` | buyer | Form: supplier address, asset (TUSDC default, XLM), amount, reference, delivery deadline, review period (72h default / 24h / 5 min demo). Primary button "Create & fund", secondary "Create only" |
| `/buyer/orders/[id]` | buyer | Timeline, escrow status, delivery note, review countdown, actions (Fund, Confirm delivery, Release, Cancel), tx links |
| `/supplier` | supplier | Assigned orders, with a clear **funded / not funded** badge |
| `/supplier/orders/[id]` | supplier | Details and amount, actions (Processing, Shipped, Submit delivery note, Claim payment, Decline/Cancel) |
| `/history` | both | Payment history: releases and refunds with amounts, dates, explorer links |

**UI rules**
- Show an action only when the connected role and current status allow it. A disabled button with a tooltip explains why something isn't available.
- Every hash links to `https://stellar.expert/explorer/testnet/tx/{hash}`, and the contract to `…/contract/{id}`.
- Show a network badge, and block actions if the wallet isn't on Testnet.
- Mobile-first layout: cards on small screens, tables on wider ones.

Pages are client components wherever they need the wallet. Data loads through TanStack Query hooks that call `/api/*` and fall back to the chain if the API fails.

---

## 10. Security and correctness summary

| Requirement | Enforced by |
|---|---|
| Only authorized parties act | Contract `require_auth`, checked against the stored buyer/supplier |
| No unauthorized release | Contract: caller ∈ {buyer, supplier} and status gate |
| No duplicate payout | Contract: terminal `Released` + `escrowed = 0` before transfer |
| Insufficient funding handled | Contract `InsufficientBalance`, plus UI balance/trustline pre-check |
| Cancelled orders can't be released | Contract status gate |
| Refund amount and recipient correct | Contract pays the stored `order.buyer` exactly `amount`, atomically with the cancel |
| Admin can't touch funds | No upgrade function. Admin only manages the token allowlist |
| Failed/invalid tx rejected | Simulation + contract errors. On-chain failures recorded in `tx_attempts` |
| API can't be poisoned | `/api/tx` stores only data it re-derives from RPC itself |
| Secrets | `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` exist only as server env vars. RLS on, so there's no browser path to the DB. No user keys anywhere on the server |

The only other secret keys are the testnet-only deployer and TUSDC-issuer keys. Setup scripts use them from `.env`, they're never committed, and the app never uses them.

---

## 11. Testing and evidence strategy

### 11.1 Layers
1. **Contract tests** (`cargo test`): the full matrix in contracts doc §10. Output saved to `docs/evidence/contract-tests.txt`.
2. **TS unit tests** (Vitest): status/error mapping, amount formatting, the `/api/tx` verifier against recorded real-tx fixtures (including a forged hash, a tx to another contract and a FAILED tx).
3. **On-chain scenario scripts** (`scripts/scenarios/*.ts`): real Testnet transactions with generated keypairs. Each writes `{scenario, expected, actual, pass, txHashes}` to JSON, which feeds `e2e-report.md`.
4. **UI E2E**: a manual checklist with real wallets (Freighter), screen-recorded.

### 11.2 Scenario catalogue

| ID | Scenario | Expected result |
|---|---|---|
| E01 | Buyer connects wallet | Address and network shown |
| E02 | Create order (supplier, amount, ref) | `Created`, values match on-chain |
| E03 | Fund order | `Funded`, contract balance += amount, hash recorded |
| E04 | Funds secured | Contract SAC balance and `total_locked` reflect the order. Supplier balance unchanged |
| E05 | Supplier sees assigned, funded order | Appears in supplier dashboard with "Funded" badge |
| E06 | Supplier updates fulfilment | Processing → Shipped → Delivered (with note) |
| E07 | Buyer confirms → release | Supplier balance += exact amount, `Released` |
| E08 | Stranger tries release | Rejected (`Unauthorized`), no balance change |
| E09 | Second release attempt | Rejected (`InvalidState`) |
| E10 | Fund with insufficient balance | Rejected (`InsufficientBalance`), stays `Created` |
| E11 | Cancel unfunded order | `Cancelled`, nothing to refund |
| E12 | Buyer cancels funded order | `Refunded`, buyer balance restored exactly, one tx with both events |
| E13 | Supplier declines funded order | `Refunded` to buyer |
| E14 | Buyer cancels after missed deadline | Allowed → `Refunded` |
| E15 | Release a refunded order | Rejected (`InvalidState`) |
| E16 | Invalid inputs (dup ref, zero amount, bad address) | Rejected, with a clear message |
| E17 | Timeout release (5-min review period, buyer silent) | `Released`, `via_timeout = true` |
| E18 | CLI-made tx (bypassing UI) | Appears in history after `/api/sync` |

### 11.3 Testnet campaign targets

| Target | Plan |
|---|---|
| ≥ 10 orders created | Aim for **15–20**: scripted runs plus real participants through the UI |
| ≥ 5 funded | ~12 |
| ≥ 5 releases | ~8 |
| ≥ 3 cancel/refund scenarios | E11–E14 (4+) |
| ≥ 10 buyer and supplier participants | ~6 buyers and ~6 suppliers. Each gets Freighter, friendbot XLM and TUSDC from the setup script, plus a printed task card |
| Independently verifiable | `docs/evidence/transactions.md` lists every hash with its stellar.expert link, grouped by order |

Scripted orders and orders from real people are labelled separately in the report.

---

## 12. Environments and config

`deployments/testnet.json` (generated by `deploy.sh`):
```json
{
  "network": "testnet",
  "rpcUrl": "https://soroban-testnet.stellar.org",
  "networkPassphrase": "Test SDF Network ; September 2015",
  "escrowContractId": "C…",
  "deployTxHash": "…",
  "tokens": { "XLM": "C…", "TUSDC": "C…" },
  "tusdcIssuer": "G…"
}
```

| Env var | Where | Used by |
|---|---|---|
| `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_NETWORK_PASSPHRASE`, `NEXT_PUBLIC_ESCROW_ID`, `NEXT_PUBLIC_TOKENS` | public | Browser + server |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | server only | Route handlers |
| `CRON_SECRET` | server only | `/api/sync` cron auth |
| `DEPLOYER_SECRET`, `TUSDC_ISSUER_SECRET` | local `.env` only | Scripts, never the app |

---

## 13. Milestones

| # | Milestone | Done when |
|---|---|---|
| M0 | Repo scaffold | Workspaces, CI (cargo test + lint + typecheck) green |
| M1 | Contract + tests | All C-tests pass, invariants hold |
| M2 | Testnet deploy | Contract ID + TUSDC live, bindings generated, `deploy.sh` reproducible. Redeploy freely until M6 |
| M3 | Buyer flow | Create, fund, view, confirm, release, cancel, refund against Testnet (reading from chain only) |
| M4 | Supplier flow | Assigned orders, fulfilment updates, delivery note, claim payment |
| M5 | API + DB | `/api/tx`, `/api/sync`, lists, history. Hash timeline shown, chain fallback works |
| M6 | Testnet campaign | **Contract frozen first.** Scenario scripts + ≥10 participants, targets in §11.3 met, all against the final contract ID |
| M7 | Docs + demo | Lifecycle/auth doc, setup guide, E2E report, screenshots, video, public repo |

M3 and M4 work without the API (chain reads only), so the frontend doesn't wait on M5.

---

## 14. Decisions (final)

| # | Decision | Choice | Why this is the best option |
|---|---|---|---|
| 1 | Payment asset | **TUSDC primary, XLM also allowlisted** | A dollar-like unit fits supplier invoices. We control the TUSDC faucet, so the 10+ participants never wait on outside faucets. XLM is the fallback for anyone without a trustline |
| 2 | Cancel + refund | **One transaction.** `cancel_order` refunds funded orders immediately and emits both `order_cancelled` and `order_refunded` | No "refund pending" state where money could get stuck. One signature for the user. Still two distinct, verifiable records. One less function and one less error path to secure |
| 3 | Review period | **Keep it, per order.** Buyer picks it at creation (72h default, 5 min for demos). The contract bounds it to 60s–30 days | Without it, a buyer could lock a supplier's payment forever by never confirming. Per-order means no admin has to change it, the supplier sees it before starting work, and demos can show the timeout path live |
| 4 | `upgrade` function | **None. The contract is immutable** | Makes "no one, including the admin, can touch escrowed funds" literally true, which is the strongest claim for reviewers. During development we just redeploy (cheap on testnet), then freeze before the campaign |
| 5 | Database | **Supabase**, accessed only from Next.js route handlers | Free, has a dashboard for inspecting data, RLS locks out the browser |
| 6 | `create_and_fund` | **Include, as the default button.** Keep separate `create_order` + `fund_order` too | One signature for the common case. The two-step path is still needed for "create now, fund later" and the insufficient-funding test |
| 7 | Off-chain order metadata | **Skip in v1** | On-chain fields cover the brief. Keeps the API auth-free. Can be added later behind a signed message |
| 8 | Who can call `release_payment` | **Buyer or supplier** once the order is confirmed or the review period has run out | The supplier is the one who wants the money, so they can pull it. The rules are the same either way, and strangers are rejected |
