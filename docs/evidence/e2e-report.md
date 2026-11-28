# End-to-end test report

Automated run of the Tradler web app against the deployed escrow contract on Stellar Testnet.
Every step is driven through the real UI in Chrome and then checked on chain.

| | |
|---|---|
| Run at | 2026-11-28T13:18:45.632Z |
| Result | **18/18 passed** |
| Escrow contract | [`CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76`](https://stellar.expert/explorer/testnet/contract/CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76) |
| Buyer (test) | `GBBQCWWJPY7BTHUEKKMFEQO32YRCFS7UANBEV3DUPHDEPOL7B4ROSH5G` |
| Supplier (test) | `GCXU4FNVWFLFFVIQ3MZAMQCLVFX24INRN27JAGZ6GEJN2LCWLABUQVGK` |
| Stranger (test) | `GAZCPFX72O3P6C24QP3SS3YP5HUCEDPQZ5CER2SLZVIE4TPK5WBYWILC` |
| Orders created | #10 (full lifecycle → Released), #11 (cancel → Refunded) |
| Recording | [demo.mp4](demo.mp4) |

How it runs: `apps/web/e2e/run.sh` builds the app with `NEXT_PUBLIC_E2E=1`, which swaps the browser wallet
for test wallets whose transactions are signed by the test runner with throwaway testnet keys. Everything else
(the app, the contract, the network) is the same as for real users.

| ID | Scenario | Expected | Actual | Status | Transactions | Screenshot |
|---|---|---|---|---|---|---|
| E01 | Landing page loads with live contract stats | Hero, live order count from the contract, no console errors | hero and live stats rendered | ✅ Pass | – | [view](screenshots/01-landing.png) |
| E02 | Buyer browses without a wallet | Buyer app opens and invites a connect instead of blocking | /buy rendered without a wallet | ✅ Pass | – | [view](screenshots/02-buyer-no-wallet.png) |
| E03 | Order form validates input | An invalid supplier address is flagged before anything is signed | invalid address message shown | ✅ Pass | – | [view](screenshots/03-validation.png) |
| E04 | Buyer creates the order and locks 25 TUSDC (connect when you act) | Connect sheet opens on Create & lock; after signing the order is Funded and the escrow holds the full amount | order #10 Funded, escrowed 25 TUSDC on chain | ✅ Pass | [9133677f7705…](https://stellar.expert/explorer/testnet/tx/9133677f770533c3cc7f6dacfa60d132fd380533d70e6c92908318b6b34ff89c) | [view](screenshots/06-order-funded.png) |
| E05 | Supplier connects and sees the locked order | Supplier dashboard lists the order as payment locked | order listed on supplier dashboard | ✅ Pass | – | [view](screenshots/07-supplier-dashboard.png) |
| E06 | Supplier marks the order preparing | Status Processing on chain | Processing on chain | ✅ Pass | [bf697e5c7f8c…](https://stellar.expert/explorer/testnet/tx/bf697e5c7f8c263bc8a5e364a197a50216638b57467a4bc63e05088fedd959f9) | – |
| E07 | Supplier marks it shipped with a tracking reference | Status Shipped; tracking reference stored on chain | Shipped, shipment_ref DHL-FMYDL | ✅ Pass | [c69ced1b0ba5…](https://stellar.expert/explorer/testnet/tx/c69ced1b0ba5c3ea31ffe4d49c916db66927f97dd47aa78c6308ba79c1dbe67a) | [view](screenshots/08-shipped.png) |
| E08 | Supplier submits the delivery confirmation note | Status Delivered; note stored; no release button for the supplier yet | Delivered on chain; supplier sees 'awaiting buyer' | ✅ Pass | [7382ea07cadf…](https://stellar.expert/explorer/testnet/tx/7382ea07cadf92582ce72b5b13f8d51ebcb8f13bde4bf17fcd0ae47a5dfcc0e9) | [view](screenshots/09-delivered-awaiting-buyer.png) |
| E09 | Supplier tries to release before the buyer confirms | Contract rejects: ReviewPeriodActive (#14) | rejected with #14 ReviewPeriodActive | ✅ Pass | rejected in simulation, not submitted | – |
| E10 | Buyer confirms delivery | Status Confirmed on chain | Confirmed on chain | ✅ Pass | [fbc492b6ad89…](https://stellar.expert/explorer/testnet/tx/fbc492b6ad893e5baa2f11cdcb757ca283e9bd05ceb1cd10607e201b7a26e036) | – |
| E11 | Payment is released to the supplier (press and hold) | Status Released; supplier +25 TUSDC; escrow for the order 0 | Released; supplier balance 226 -> 251 TUSDC | ✅ Pass | [5b77ba82fea9…](https://stellar.expert/explorer/testnet/tx/5b77ba82fea9145d863b2cfffd838441a5399fef0941eb7595a85a40c71072bc) | [view](screenshots/10-released.png) |
| E12 | Duplicate release attempt | Contract rejects: InvalidState (#3); no second payout | rejected with #3 InvalidState | ✅ Pass | rejected in simulation, not submitted | – |
| E13 | Buyer creates and locks a second order | Order Funded on chain | order #11 Funded | ✅ Pass | [f13365f56fae…](https://stellar.expert/explorer/testnet/tx/f13365f56faeb60bfdcd539a8e6fbf6bcc0af0150842b1f05c9611cf0a61639a) | – |
| E14 | A wallet that isn't part of the order | UI shows view-only notice; contract rejects its cancel with Unauthorized (#1) | view-only notice shown; cancel rejected with #1 Unauthorized | ✅ Pass | rejected in simulation, not submitted | [view](screenshots/11-stranger-view-only.png) |
| E15 | Buyer cancels the funded order and is refunded | Status Refunded; buyer gets the full 10 TUSDC back in the same transaction | Refunded; buyer balance back to 2749 TUSDC | ✅ Pass | [dacc287afb15…](https://stellar.expert/explorer/testnet/tx/dacc287afb15118842f50c419ef6e722f3072808afb3f53e23e33a1a93fabbf2) | [view](screenshots/12-refunded.png) |
| E16 | Repeat cancellation | Contract rejects: InvalidState (#3) | rejected with #3 InvalidState | ✅ Pass | rejected in simulation, not submitted | – |
| E17 | Payment history | Released and refunded orders appear in the buyer's payments | both orders listed | ✅ Pass | – | [view](screenshots/14-buyer-dashboard.png) |
| E18 | No errors in the browser console during the run | 0 console errors | 0 console errors | ✅ Pass | – | – |

Phone screenshots: [landing](screenshots/phone-landing.png) · [buyer dashboard](screenshots/phone-buyer-dashboard.png) · [released order](screenshots/phone-order-released.png)
