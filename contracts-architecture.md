# Tradler — Escrow Contract Architecture

> Status: **Planning, decisions final**. Nothing here is implemented yet.

This document specifies the Soroban smart contract that holds buyer funds in escrow until delivery is confirmed. The dApp, API and repo layout are covered in [architecture.md](architecture.md).

---

## 1. Design principles

1. **The contract is the source of truth.** Order state, balances and who may act all live on-chain. Supabase is only a cache and index.
2. **One contract, many orders.** A single deployed escrow contract holds every order, each keyed by a `u64` id. That's cheaper, simpler to verify, and gives one contract ID to submit.
3. **Funds can only move to two places.** Escrowed tokens can only go to the order's `supplier` (release) or its `buyer` (refund). No function can send them anywhere else. The contract has **no upgrade function**, so this can never change after deployment.
4. **Explicit state machine.** Every mutating function checks the current status first and moves to exactly one next status. Terminal states are final.
5. **Checks → effects → interactions.** Validate, write the new state, then call the token contract.
6. **Everything emits an event.** Each state change publishes an event. These events, together with the transaction hash, are the verifiable record on Stellar Testnet.

---

## 2. Tooling and assets

| Item | Choice |
|---|---|
| Language | Rust (`#![no_std]`) |
| SDK | `soroban-sdk`, latest stable when we start (pin the exact version in `Cargo.toml`) |
| Build target | `wasm32v1-none` via `stellar contract build` |
| CLI | `stellar` CLI (deploy, invoke, bindings) |
| Payment assets | Stellar Asset Contracts (SACs), using the `token::Client` interface |
| Tests | `soroban-sdk` `testutils` |
| Client bindings | `stellar contract bindings typescript` → `packages/escrow-client` |

### Supported Testnet assets (decided)

| Asset | Role | Why |
|---|---|---|
| **TUSDC** | **Primary demo asset** | A stable "dollar" unit reads like a real supplier invoice. We issue it ourselves, so we can top up any participant instantly, without relying on outside faucets |
| **XLM (native SAC)** | Secondary, also allowlisted | Everyone already has it from friendbot. Useful as a fallback if a participant can't add a trustline |

TUSDC is a classic asset issued from a team-controlled testnet account and wrapped with `stellar contract asset deploy`. The XLM SAC id comes from `stellar contract id asset --asset native --network testnet`.

---

## 3. Data model

### 3.1 `OrderStatus`

```rust
#[contracttype]
pub enum OrderStatus {
    Created,     // order exists, no funds locked
    Funded,      // full amount locked in escrow
    Processing,  // supplier accepted / preparing goods
    Shipped,     // supplier dispatched goods
    Delivered,   // supplier submitted delivery confirmation (delivery note)
    Confirmed,   // buyer confirmed delivery → release unlocked
    Released,    // TERMINAL — funds paid to supplier
    Cancelled,   // TERMINAL — cancelled before funding, nothing to return
    Refunded,    // TERMINAL — cancelled after funding, full amount returned to buyer
}
```

`Cancelled` and `Refunded` are both cancellations. The difference is whether money was locked. One look at the status tells you whether a refund happened.

### 3.2 `Order`

```rust
#[contracttype]
pub struct Order {
    pub id: u64,
    pub reference: String,              // buyer-supplied, unique per buyer, 1–64 bytes
    pub buyer: Address,
    pub supplier: Address,
    pub token: Address,                 // must be on the allowlist at creation
    pub amount: i128,                   // agreed price, token's smallest unit (7 dp)
    pub escrowed: i128,                 // currently held for this order (0 or amount)
    pub status: OrderStatus,
    pub delivery_deadline: u64,         // ledger timestamp (seconds)
    pub review_period: u64,             // seconds buyer has to confirm after Delivered
    pub created_at: u64,
    pub funded_at: Option<u64>,
    pub shipped_at: Option<u64>,
    pub delivered_at: Option<u64>,
    pub confirmed_at: Option<u64>,
    pub settled_at: Option<u64>,        // release, refund or unfunded-cancel time
    pub shipment_ref: Option<String>,   // optional tracking number, ≤ 64 bytes
    pub delivery_note: Option<String>,  // supplier's delivery confirmation, 1–256 bytes
    pub cancelled_by: Option<Address>,
}
```

`escrowed` is tracked separately from `amount`. A release or refund requires `escrowed == amount` and sets `escrowed = 0` **before** transferring, which makes paying twice impossible.

### 3.3 Storage layout

| Key (`DataKey`) | Storage type | Value | Notes |
|---|---|---|---|
| `Admin` | Instance | `Address` | Manages the token allowlist only. No power over orders or funds |
| `Tokens` | Instance | `Map<Address, bool>` | Asset allowlist |
| `ReviewBounds` | Instance | `(u64, u64)` | Min/max allowed `review_period`, set once in the constructor |
| `NextId` | Instance | `u64` | Order counter, starts at 1 |
| `Locked(token)` | Persistent | `i128` | Total escrowed per token, for invariant checks |
| `Order(id)` | Persistent | `Order` | |
| `Ref(buyer, reference)` | Persistent | `u64` | Enforces unique references and allows lookup |
| `BuyerOrders(buyer)` | Persistent | `Vec<u64>` | Dashboard listing without the API |
| `SupplierOrders(supplier)` | Persistent | `Vec<u64>` | Same, for suppliers |

**TTL policy:** every write to an `Order`/`Ref`/index entry calls `extend_ttl` (threshold about 30 days, extend to about 90 days in ledgers). Each mutating call also extends instance storage. Views paginate the index `Vec`s (`start`, `limit`).

---

## 4. Public interface

Soroban has no `msg.sender`, so each mutating function takes the acting `Address` explicitly and calls `require_auth()` on it.

### 4.1 Lifecycle functions

| Function | Who signs | Allowed from | Moves to | Effect |
|---|---|---|---|---|
| `__constructor(admin, tokens: Vec<Address>, min_review: u64, max_review: u64)` | deployer | (deploy) | — | Initialise config |
| `create_order(buyer, supplier, token, amount, reference, delivery_deadline, review_period) -> u64` | buyer | — | `Created` | Validate, store, index, emit |
| `fund_order(buyer, id)` | buyer | `Created` | `Funded` | `token.transfer(buyer → contract, amount)` |
| `create_and_fund(<same args as create_order>) -> u64` | buyer | — | `Funded` | Both steps with **one signature**. This is the UI's default button |
| `mark_processing(supplier, id)` | supplier | `Funded` | `Processing` | Fulfilment update |
| `mark_shipped(supplier, id, shipment_ref: Option<String>)` | supplier | `Funded`, `Processing` | `Shipped` | Fulfilment update |
| `mark_delivered(supplier, id, note: String)` | supplier | `Shipped` | `Delivered` | Supplier's delivery confirmation, stored on-chain for the buyer to review |
| `confirm_delivery(buyer, id)` | buyer | `Delivered` | `Confirmed` | Buyer accepts delivery |
| `release_payment(caller, id)` | buyer **or** supplier | `Confirmed`, or `Delivered` after the review period (§5.3) | `Released` | `token.transfer(contract → supplier, amount)` |
| `cancel_order(caller, id, reason: Symbol)` | buyer or supplier (rules in §5.2) | see §5.2 | `Cancelled` (unfunded) / `Refunded` (funded) | If funded, **refunds the buyer in the same transaction** |

### 4.2 Admin functions

| Function | Effect |
|---|---|
| `add_token(token)` / `remove_token(token)` | Edit the allowlist. Removal only blocks **new** orders. Existing orders keep their stored token and settle normally |
| `transfer_admin(new_admin)` | Hand over allowlist management |

There is **no** `upgrade`, no `set_review_period`, and no admin path to orders or funds.

### 4.3 Read-only views

- `get_order(id) -> Order`
- `get_order_by_ref(buyer, reference) -> Order`
- `get_buyer_orders(buyer, start, limit) -> Vec<Order>`
- `get_supplier_orders(supplier, start, limit) -> Vec<Order>`
- `order_count() -> u64`
- `is_supported_token(token) -> bool`, `get_config() -> Config`
- `total_locked(token) -> i128`

---

## 5. Rules

### 5.1 Validation on `create_order` / `create_and_fund`

- `buyer.require_auth()`
- `buyer != supplier` → else `SameParty`
- `amount > 0` → else `InvalidAmount`
- `token` on the allowlist → else `UnsupportedToken`
- `1 ≤ len(reference) ≤ 64` → else `InvalidReference`
- `Ref(buyer, reference)` not already set → else `DuplicateReference`
- `delivery_deadline > now` → else `InvalidDeadline`
- `min_review ≤ review_period ≤ max_review` → else `InvalidReviewPeriod`

### 5.2 Cancellation matrix

| Current status | Buyer may cancel? | Supplier may cancel? | Result |
|---|---|---|---|
| `Created` | ✅ always | ✅ always (decline) | `Cancelled`, nothing to return |
| `Funded` | ✅ always | ✅ always (decline) | `Refunded` |
| `Processing` | ✅ only if `now > delivery_deadline` | ✅ always | `Refunded` |
| `Shipped` | ✅ only if `now > delivery_deadline` | ✅ always | `Refunded` |
| `Delivered` | ❌ (confirm, or let the review period run out) | ✅ always (voluntary refund) | `Refunded` |
| `Confirmed` | ❌ | ❌ | — |
| `Released` / `Cancelled` / `Refunded` | ❌ `InvalidState` | ❌ `InvalidState` | — |

Once the supplier has started work (`Processing` or later), the buyer can only walk away if the supplier missed the agreed deadline. The supplier can always give the money back.

### 5.3 Release conditions

`release_payment` succeeds only if **all** of these hold:

1. `caller` is the order's buyer or supplier, and `caller.require_auth()` passes → else `Unauthorized`
2. One of:
   - `status == Confirmed`, **or**
   - `status == Delivered` **and** `now ≥ delivered_at + review_period` (the buyer went silent, so delivery counts as accepted)
   → else `InvalidState` / `ReviewPeriodActive`
3. `escrowed == amount` → else `InsufficientEscrow`

Effects run in this order: set `status = Released`, `escrowed = 0`, `settled_at = now`, decrease `Locked(token)`. Only then call `token.transfer(contract, supplier, amount)` and emit `payment_released`.

Status is checked first and never reset, so a second call always fails with `InvalidState`. That's how duplicate payouts are prevented.

### 5.4 Cancellation and refund

- `caller.require_auth()`. The caller must be the buyer or supplier and allowed by §5.2.
- **Unfunded** (`escrowed == 0`): set `Cancelled`, `cancelled_by`, `settled_at`, and emit `order_cancelled`. No transfer.
- **Funded** (`escrowed == amount`): set `Refunded`, `escrowed = 0`, `cancelled_by`, `settled_at`, and decrease `Locked(token)`. Then call `token.transfer(contract → order.buyer, amount)` and emit **both** `order_cancelled` and `order_refunded`.
- The refund always goes to the stored `order.buyer`, never to the caller, and is always the full `amount`.
- Any second cancel fails with `InvalidState`, because both outcomes are terminal.

### 5.5 Funding

- Check `token.balance(buyer) >= amount` first, so the error is a clean `InsufficientBalance` instead of a generic token-contract failure.
- `token.transfer(buyer, contract, amount)` moves the full amount. There's no partial funding: an order is either fully funded or not funded.
- Set `escrowed = amount`, `funded_at = now`, and increase `Locked(token)`.
- A buyer with no TUSDC trustline makes the token transfer fail, and the transaction reverts. The dApp checks for a trustline before submitting.

### 5.6 Review period bounds

`review_period` is chosen **per order** by the buyer and stored on the order, so it can never change after creation. The supplier can see it before starting work. If they think it's too long, they can decline (cancel → refund).

| Constructor arg | Testnet value | Why |
|---|---|---|
| `min_review` | 60 s | Allows quick live demos of the timeout release |
| `max_review` | 2,592,000 s (30 days) | Caps how long a buyer can hold funds after delivery |

UI presets: **72 hours (default)**, 24 hours, and **5 minutes (demo)**.

---

## 6. Errors

```rust
#[contracterror]
#[repr(u32)]
pub enum EscrowError {
    Unauthorized        = 1,  // caller is not a permitted party for this action
    OrderNotFound       = 2,
    InvalidState        = 3,  // action not allowed from current status (covers duplicates)
    InvalidAmount       = 4,
    UnsupportedToken    = 5,
    DuplicateReference  = 6,
    InvalidReference    = 7,
    InvalidDeadline     = 8,
    InvalidReviewPeriod = 9,
    SameParty           = 10,
    InsufficientBalance = 11, // buyer can't cover the amount
    InsufficientEscrow  = 12, // escrowed != amount at settlement (should be unreachable)
    DeadlineNotPassed   = 13, // buyer tried to cancel in-progress order early
    ReviewPeriodActive  = 14, // timeout release attempted too early
    InvalidNote         = 15, // empty or too-long delivery note / shipment ref
}
```

The dApp maps each code to a plain-language message (see architecture.md §7).

---

## 7. Events

Topics are `(Symbol, u64 order_id)`. Data carries the fields an indexer needs, so it doesn't have to re-read state. We use `#[contractevent]` if the pinned SDK version supports it, otherwise `env.events().publish`.

| Event | Data |
|---|---|
| `order_created` | buyer, supplier, token, amount, reference, delivery_deadline, review_period |
| `order_funded` | buyer, token, amount |
| `status_updated` | supplier, new_status, optional text (shipment ref / delivery note) |
| `delivery_confirmed` | buyer |
| `payment_released` | supplier, token, amount, released_by, via_timeout: bool |
| `order_cancelled` | cancelled_by, reason, was_funded: bool |
| `order_refunded` | buyer, token, amount (emitted in the same tx as `order_cancelled` when funded) |
| `token_added` / `token_removed` / `admin_changed` | admin ops |

Every RPC event includes its `txHash`. That hash is what we record, show and link to the explorer.

---

## 8. Invariants (asserted in tests)

1. For each token, `token.balance(contract) >= Locked(token)`, and the two are equal unless someone sends tokens directly.
2. `Locked(token)` equals the sum of `escrowed` over that token's orders.
3. `escrowed ∈ {0, amount}`.
4. `escrowed > 0` ⇔ `status ∈ {Funded, Processing, Shipped, Delivered, Confirmed}`.
5. Terminal states (`Released`, `Cancelled`, `Refunded`) allow no further transitions.
6. A release always pays `order.supplier`, and a refund always pays `order.buyer`, always exactly `order.amount`.
7. Each order is released or refunded at most once, never both.

---

## 9. State diagram

```mermaid
stateDiagram-v2
    [*] --> Created: create_order (buyer)
    [*] --> Funded: create_and_fund (buyer)
    Created --> Funded: fund_order (buyer)
    Created --> Cancelled: cancel_order (buyer|supplier)
    Funded --> Processing: mark_processing (supplier)
    Funded --> Shipped: mark_shipped (supplier)
    Processing --> Shipped: mark_shipped (supplier)
    Shipped --> Delivered: mark_delivered + note (supplier)
    Delivered --> Confirmed: confirm_delivery (buyer)
    Confirmed --> Released: release_payment (buyer|supplier)
    Delivered --> Released: release_payment after review period
    Funded --> Refunded: cancel_order (buyer|supplier)
    Processing --> Refunded: cancel_order (supplier, or buyer after deadline)
    Shipped --> Refunded: cancel_order (supplier, or buyer after deadline)
    Delivered --> Refunded: cancel_order (supplier only)
    Released --> [*]
    Cancelled --> [*]
    Refunded --> [*]
```

---

## 10. Contract test plan

Tests live in `contracts/escrow/src/test/`. Authorization tests use `env.mock_auths(&[...])` with explicit signers, not `mock_all_auths`, so that unauthorized calls genuinely fail. We then assert `env.auths()` to check exactly who signed.

| # | Scenario | Expected |
|---|---|---|
| C01 | Create order with valid inputs | `Created`, indexes updated, event emitted |
| C02 | Duplicate reference (same buyer) | `DuplicateReference` |
| C03 | Same reference, different buyer | succeeds |
| C04 | Zero/negative amount, unsupported token, buyer == supplier, past deadline, review period out of bounds | respective errors |
| C05 | Fund order | buyer −amount, contract +amount, `Funded` |
| C06 | Fund with insufficient balance | `InsufficientBalance`, state unchanged |
| C07 | Fund twice | `InvalidState` |
| C08 | Non-buyer signs `fund_order` | auth failure |
| C09 | `create_and_fund` | `Funded` in one call, both events emitted |
| C10 | Supplier path Funded→Processing→Shipped→Delivered | statuses, timestamps, note set |
| C11 | Empty or > 256-byte delivery note | `InvalidNote` |
| C12 | Buyer tries `mark_shipped` | `Unauthorized` |
| C13 | Ship an unfunded order | `InvalidState` |
| C14 | Confirm then release | supplier +amount exactly, `Released`, `Locked` decremented |
| C15 | **Release by stranger** | `Unauthorized`, no transfer |
| C16 | **Release before confirmation** (Funded/Shipped, or Delivered within review) | `InvalidState` / `ReviewPeriodActive` |
| C17 | **Release twice** | second call `InvalidState`, supplier balance unchanged |
| C18 | Release via timeout after review period (ledger time advanced) | `Released`, `via_timeout = true` |
| C19 | Cancel unfunded (by buyer; by supplier) | `Cancelled`, no transfer |
| C20 | **Cancel funded** | `Refunded`, buyer gets exact amount back, both events in same tx |
| C21 | Supplier cancels at `Delivered` | `Refunded` to buyer |
| C22 | Buyer cancels `Shipped` before deadline | `DeadlineNotPassed` |
| C23 | Buyer cancels `Shipped` after deadline | `Refunded` |
| C24 | Buyer cancels `Delivered` / anyone cancels `Confirmed` | `InvalidState` |
| C25 | Cancel twice | `InvalidState` |
| C26 | **Release a cancelled / refunded order** | `InvalidState` |
| C27 | Stranger cancels | `Unauthorized` |
| C28 | Admin tries to act on an order (cancel/release) | `Unauthorized` |
| C29 | Remove token → existing order still settles; new order rejected | as stated |
| C30 | Multi-order invariant check (randomised sequence of ops across many orders and both tokens) | invariants §8 hold after every step |
| C31 | Pagination of buyer/supplier views | correct slices |

Run with `cargo test` and save the output to `docs/evidence/contract-tests.txt`. Optionally add `cargo llvm-cov` for a coverage number.

---

## 11. Deployment (testnet)

```bash
# 1. Build
stellar contract build                       # → target/wasm32v1-none/release/tradler_escrow.wasm

# 2. Identities
stellar keys generate deployer --network testnet --fund
stellar keys generate tusdc-issuer --network testnet --fund

# 3. Assets
stellar contract id asset --asset native --network testnet                 # XLM SAC id
stellar contract asset deploy --asset TUSDC:<ISSUER_G...> --source tusdc-issuer --network testnet

# 4. Deploy with constructor args
stellar contract deploy \
  --wasm target/wasm32v1-none/release/tradler_escrow.wasm \
  --source deployer --network testnet \
  -- --admin deployer --tokens '["<TUSDC_SAC>","<XLM_SAC>"]' \
     --min_review 60 --max_review 2592000

# 5. Generate TS bindings
stellar contract bindings typescript --network testnet \
  --contract-id <ESCROW_ID> --output-dir packages/escrow-client --overwrite
```

All of this is wrapped in `scripts/deploy.sh`, which writes the IDs to `deployments/testnet.json`.

**No upgrade function, so fixes mean redeploying.** During development each fix is a fresh deploy with a new contract ID; that's cheap on testnet. **Freeze the contract before the testnet campaign (M6).** All evidence must point at that one final contract ID.

**Testnet resets:** Stellar wipes Testnet periodically. Keep `deploy.sh` fully reproducible, and collect submission evidence (hashes, screenshots, video) soon after the campaign.

---

## 12. Security checklist

- [ ] Every mutating fn calls `require_auth` on the acting party, and that party is checked against the stored order (not just "someone signed").
- [ ] Status checked before any other effect, and status written **before** the token transfer.
- [ ] Release and refund destinations come from storage, never from arguments.
- [ ] Amounts come from storage, never from arguments (except at creation).
- [ ] `i128` arithmetic uses `checked_add` / `checked_sub` on `Locked`.
- [ ] Token address stored per order, so allowlist changes can't redirect existing funds.
- [ ] No upgrade function, and no admin path to orders or funds.
- [ ] `review_period` bounded and fixed per order at creation.
- [ ] TTL extended on every touch so active orders never get archived.
- [ ] Length limits enforced on `reference` (64), `shipment_ref` (64) and `delivery_note` (256).
