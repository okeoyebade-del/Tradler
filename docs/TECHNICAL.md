# Tradler: technical documentation

Tradler is a supplier payment escrow on Stellar. A buyer locks payment in a Soroban smart contract when they place an order. The money is released to the supplier once delivery is confirmed (or the buyer's review period runs out), and refunded to the buyer if the order is cancelled. Tradler never holds the funds: the contract does, and only the buyer and supplier of an order can move them.

| | |
|---|---|
| Contract | `contracts/escrow` (Rust, soroban-sdk 29) |
| Deployed (Testnet) | [`CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76`](https://stellar.expert/explorer/testnet/contract/CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76) |
| Assets | TUSDC (test USDC, Stellar Asset Contract) and XLM |
| Web app | `apps/web` (Next.js). It reads from and writes to the contract directly; there is no backend or database |

## 1. Architecture

```
 Buyer wallet ─┐                                   ┌─ Supplier wallet
 (Freighter…)  │   signed transactions             │
               ▼                                   ▼
        ┌──────────────── Tradler web app ────────────────┐
        │  /buy (buyer)        /supply (supplier)          │
        │  builds + simulates calls, wallet signs them     │
        └───────────────────────┬─────────────────────────┘
                                │ Soroban RPC
                                ▼
                 ┌──── Escrow contract (Soroban) ────┐
                 │ orders, status, escrowed amounts  │
                 │ holds the locked tokens           │
                 └──────────────┬────────────────────┘
                                │ token transfers
                                ▼
                   TUSDC / XLM Stellar Asset Contracts
```

- **Non-custodial.** Locked tokens sit in the contract's own balance. Neither the Tradler team nor the contract admin can withdraw them.
- **Single source of truth.** Every order, status change, note and settlement is contract state, so the app can be rebuilt or hosted anywhere and still show the same data.
- **Immutable.** The contract has no upgrade function. A fix ships as a new deployment; existing orders keep the rules they were created under.

## 2. Escrow lifecycle

```
             fund_order / create_and_fund
 Created ───────────────────────────────▶ Funded ──mark_processing──▶ Processing
    │                                       │  ╲                           │
    │ cancel                                │   ╲ mark_shipped             │ mark_shipped
    ▼                                       │    ╲                         ▼
 Cancelled                                  │     ╲──────────────────▶  Shipped
 (no money moved)                           │                              │
                                            │ cancel (rules in §4)         │ mark_delivered (note)
                                            ▼                              ▼
                                        Refunded ◀──── cancel ─────── Delivered
                                   (full amount back                  │        │
                                    to the buyer)        confirm_delivery    review period ends
                                                                      ▼        │
                                                                  Confirmed    │
                                                                      │        │
                                                     release_payment  ▼        ▼
                                                                    Released
                                                         (full amount to the supplier)
```

| Step | Function | Who signs | Effect |
|---|---|---|---|
| Create | `create_order` | buyer | Stores the order as `Created`. No money moves. |
| Fund | `fund_order` | buyer | Transfers the full amount from the buyer to the contract. `Funded`. |
| Create and fund | `create_and_fund` | buyer | Both in one transaction. If the transfer fails, the order is not created either. |
| Start | `mark_processing` | supplier | `Funded` → `Processing`. |
| Ship | `mark_shipped(shipment_ref?)` | supplier | `Funded` or `Processing` → `Shipped`. Optional tracking reference (≤ 64 bytes). |
| Deliver | `mark_delivered(note)` | supplier | `Shipped` → `Delivered`. Delivery confirmation note (1–256 bytes). Starts the review period. |
| Confirm | `confirm_delivery` | buyer | `Delivered` → `Confirmed`. |
| Release | `release_payment` | buyer or supplier | Sends the full escrowed amount to the supplier. `Released`. |
| Cancel | `cancel_order(reason)` | buyer or supplier | Unfunded: `Cancelled`. Funded: full refund to the buyer in the same call, `Refunded`. |

**Review period.** Chosen by the buyer per order, within the contract's bounds (60 seconds to 30 days on this deployment; the app offers 24 hours, 72 hours and 5 minutes). If the buyer doesn't confirm within the review period after delivery, either party can release the payment. The contract records this as a timeout release (`via_timeout = true`).

**Delivery deadline.** Set by the buyer when creating the order. It must be in the future. If the supplier hasn't delivered by then, the buyer can cancel even after work started (see §4).

**Terminal states.** `Released`, `Refunded` and `Cancelled` are final. Nothing can be done to an order after that.

## 3. Authorization rules

Every state-changing call starts with `require_auth()` on the address that claims to act. The contract then checks that address against the order.

| Action | Allowed caller | Otherwise |
|---|---|---|
| create, fund, confirm delivery | the order's buyer | `Unauthorized (#1)` |
| mark processing, shipped, delivered | the order's supplier | `Unauthorized (#1)` |
| release payment | buyer or supplier | `Unauthorized (#1)` |
| cancel order | buyer or supplier, by the rules in §4 | `Unauthorized (#1)` |
| add/remove token, transfer admin | admin (`transfer_admin` also needs the new admin's signature) | auth failure |

What the **admin cannot do**: move, release, refund or cancel any order. The admin only maintains the list of accepted assets. Removing an asset stops new orders and new funding in it; orders already funded in that asset can still be released or refunded. This is covered by tests `c28_admin_has_no_power_over_orders` and `c29_removing_a_token_blocks_new_orders_but_not_settlement`.

Other checks when an order is created:

| Rule | Error |
|---|---|
| Buyer and supplier must be different addresses | `SameParty (#10)` |
| Amount > 0 | `InvalidAmount (#4)` |
| Asset is on the allowlist | `UnsupportedToken (#5)` |
| Reference is 1–64 bytes and unique per buyer | `InvalidReference (#7)`, `DuplicateReference (#6)` |
| Delivery deadline is in the future | `InvalidDeadline (#8)` |
| Review period within the contract bounds | `InvalidReviewPeriod (#9)` |
| Buyer has the full amount when funding | `InsufficientBalance (#11)` |

## 4. Refund and cancellation conditions

Cancelling a funded order always refunds the **full amount to the buyer in the same transaction**. No partial refunds, no fees.

| Order status | Buyer can cancel | Supplier can cancel |
|---|---|---|
| Created (unfunded) | yes → `Cancelled` | yes (decline) → `Cancelled` |
| Funded | yes → `Refunded` | yes → `Refunded` |
| Processing, Shipped | only after the delivery deadline has passed (`DeadlineNotPassed #13` before) | yes → `Refunded` |
| Delivered | no (`InvalidState #3`); the buyer can confirm, or wait for the review period | yes → `Refunded` |
| Confirmed | no | no |
| Released, Refunded, Cancelled | no (`InvalidState #3`) | no |

Why: the buyer keeps a way out whenever the supplier is late, and the supplier can always give the money back. Once the buyer confirms delivery, the payment belongs to the supplier.

## 5. Release conditions

`release_payment` succeeds only when:

1. the caller is the buyer or the supplier, **and**
2. the order is `Confirmed`, **or** it is `Delivered` and `now ≥ delivered_at + review_period`, **and**
3. the escrowed amount equals the order amount.

Otherwise it fails with `Unauthorized (#1)`, `ReviewPeriodActive (#14)`, `InvalidState (#3)` or `InsufficientEscrow (#12)`. A second release fails with `InvalidState (#3)`, so an order can never be paid twice.

## 6. Safety properties

- **Effects before transfers.** The order is marked `Released` or `Refunded` and its `escrowed` set to 0 before the token transfer, so a repeated call can't move money twice.
- **Full amounts only.** Funding moves exactly `amount`; settlement moves exactly `escrowed`. `total_locked(token)` always equals the contract's balance of that token. The property test `c30_invariants_hold_under_random_operations` checks this under random sequences.
- **Atomic.** `create_and_fund` and cancel-with-refund are single transactions: they either fully happen or not at all.
- **Events.** `OrderCreated`, `OrderFunded`, `StatusUpdated`, `DeliveryConfirmed`, `PaymentReleased`, `OrderCancelled`, `OrderRefunded`, plus admin events. Every step can be audited on stellar.expert.

## 7. Errors

| # | Name | Meaning |
|---|---|---|
| 1 | Unauthorized | Caller isn't allowed to do this on this order |
| 2 | OrderNotFound | No order with that id |
| 3 | InvalidState | Not allowed in the order's current status |
| 4 | InvalidAmount | Amount must be > 0 |
| 5 | UnsupportedToken | Asset isn't accepted |
| 6 | DuplicateReference | Buyer already used this reference |
| 7 | InvalidReference | Reference empty or longer than 64 bytes |
| 8 | InvalidDeadline | Delivery deadline isn't in the future |
| 9 | InvalidReviewPeriod | Review period outside the allowed range |
| 10 | SameParty | Buyer and supplier are the same |
| 11 | InsufficientBalance | Buyer doesn't hold the full amount |
| 12 | InsufficientEscrow | Escrowed amount doesn't match (should never happen) |
| 13 | DeadlineNotPassed | Buyer can't cancel in-progress work before the deadline |
| 14 | ReviewPeriodActive | Release without confirmation before the review period ends |
| 15 | InvalidNote | Delivery note or tracking reference has an invalid length |

The web app turns each of these into a plain-language message (`apps/web/lib/orders.ts`).

## 8. Web app

| Route | For | What |
|---|---|---|
| `/` | everyone | Landing page with live stats from the contract |
| `/buy`, `/buy/new`, `/buy/orders/[id]`, `/buy/payments` | buyers | Orders, new order (create and lock), order detail with actions, payment history |
| `/supply`, `/supply/orders/[id]`, `/supply/payments` | suppliers | Incoming orders, fulfilment actions, payments received |

- **Connect when you act.** Anyone can browse. The wallet sheet opens only when an action needs a signature, and the action continues after connecting.
- **Wallets.** Stellar Wallets Kit: Freighter, xBull, Albedo, Rabet, Hana. The app asks for Testnet on every signature. If Freighter is on another network, the app waits and connects as soon as it's switched.
- **Every transaction** is simulated first (contract errors show before anything is signed), then signed in the wallet, submitted, and confirmed. Each step links to its transaction on stellar.expert.
- **Money-moving actions** (release, cancel and refund) use press and hold, with a tap-twice fallback.

## 9. Testing

| Layer | What | Where |
|---|---|---|
| Contract unit and property tests | 45 tests: every function, auth rule, state transition, refund rule, plus random-operation invariants | `contracts/escrow/src/test/`, results in [evidence/contract-tests.txt](evidence/contract-tests.txt) |
| Testnet smoke test | 14 scripted checks against the deployed contract | `scripts/smoke-test.sh`, results in [evidence/transactions.md](evidence/transactions.md) |
| End-to-end | 18 checks through the real web app in Chrome, verified on chain, with screenshots and a recording | `apps/web/e2e/`, report in [evidence/e2e-report.md](evidence/e2e-report.md) |
| CI | Format, tests and contract build; web lint, type check and build, on every push | `.github/workflows/ci.yml` |
