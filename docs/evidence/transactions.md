# Testnet Evidence

Everything below can be checked independently on [stellar.expert](https://stellar.expert/explorer/testnet).

## Deployment

| Item | Value |
|---|---|
| Escrow contract | [`CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76`](https://stellar.expert/explorer/testnet/contract/CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76) |
| Deploy transaction | [`e185b997ebb56d82…`](https://stellar.expert/explorer/testnet/tx/e185b997ebb56d8295bbc21d235487009ce30e42ba549c6d0848ec6ebb395757) |
| WASM hash | `ecb04e655981d37a787906c14aa5dba754a142738ab6f40b388586e5b39a3d49` |
| Admin (allowlist only) | `GCBBVHH5XTZNQC7WJYNPPWRTXRT7S5RQ72JFPIOFINQVTEI3UE3UX2YS` |
| TUSDC token (SAC) | [`CB3W6NO66XZCKCHL2AJ4FQ7S55CSSUVHZSLDI6RZKYSQ3AXFMX2EDJDG`](https://stellar.expert/explorer/testnet/contract/CB3W6NO66XZCKCHL2AJ4FQ7S55CSSUVHZSLDI6RZKYSQ3AXFMX2EDJDG) (issuer `GCHLVYX36OPYXM4DEKNORKRZGYOKAI4UIO3HJXYMFL3BPW562KGKRSII`) |
| XLM token (SAC) | [`CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC) |
| Review period bounds | 60 s – 30 days |
| Deployed | 2026-11-26T17:01:33Z |

## Smoke test (2026-11-26T17:14:47Z): 14/14 passed

Scripted run (`scripts/smoke-test.sh`) with throwaway test identities:
buyer `GBBQCWWJPY7BTHUEKKMFEQO32YRCFS7UANBEV3DUPHDEPOL7B4ROSH5G`, supplier `GCXU4FNVWFLFFVIQ3MZAMQCLVFX24INRN27JAGZ6GEJN2LCWLABUQVGK`, stranger `GAZCPFX72O3P6C24QP3SS3YP5HUCEDPQZ5CER2SLZVIE4TPK5WBYWILC`.

| ID | Scenario | Expected | Actual | Result | Transaction |
|---|---|---|---|---|---|
| S01 | Buyer creates and funds order #4 (100 TUSDC) | Funded; escrow +100 TUSDC | Funded; escrow +100 TUSDC | ✅ Pass | [7c12c4141dee…](https://stellar.expert/explorer/testnet/tx/7c12c4141dee98ebff491c97d7ba9adb441e52e0c3434a917b341f10f3dc5a63) |
| S02 | Funds secured: supplier not paid while in escrow | supplier balance unchanged | unchanged | ✅ Pass | read-only balance check |
| S03 | Stranger attempts release | rejected: Unauthorized (#1) | rejected: #1 | ✅ Pass | rejected in simulation, not submitted |
| S04 | Supplier attempts release before delivery | rejected: InvalidState (#3) | rejected: #3 | ✅ Pass | rejected in simulation, not submitted |
| S05 | Supplier marks processing | Processing | Processing | ✅ Pass | [40fa95382825…](https://stellar.expert/explorer/testnet/tx/40fa953828250b2cb5ea8814bc498a24b1913ecabe5891f8efd0065a8978b16f) |
| S06 | Supplier marks shipped (tracking TRK-1795713099) | Shipped | Shipped | ✅ Pass | [4b1379b7358f…](https://stellar.expert/explorer/testnet/tx/4b1379b7358f8fbe4c3b1851cc842d7bc4fdae5b577c505c2087fe871bf72171) |
| S07 | Supplier submits delivery confirmation note | Delivered | Delivered | ✅ Pass | [7e72a64d021b…](https://stellar.expert/explorer/testnet/tx/7e72a64d021b9b28deb496b6e8880ea8e44dc39e5bac4600660844175ddbb491) |
| S08 | Buyer confirms delivery | Confirmed | Confirmed | ✅ Pass | [6bb406ee337c…](https://stellar.expert/explorer/testnet/tx/6bb406ee337c5c21c806d4c5a5b30bc118971b40bf81dd36456b8967d0ea8eb3) |
| S09 | Supplier releases payment | Released; supplier +100 TUSDC | Released; supplier +100 TUSDC | ✅ Pass | [75448ffa21a9…](https://stellar.expert/explorer/testnet/tx/75448ffa21a99a1bd6c3d1475fec9a07ccd1c33d8c557438f978773a9117aa64) |
| S10 | Duplicate release attempt | rejected: InvalidState (#3), no second payout | rejected: #3, balance unchanged | ✅ Pass | rejected in simulation, not submitted |
| S11 | Buyer creates and funds order #5 | Funded | Funded | ✅ Pass | [d946c64fe0d2…](https://stellar.expert/explorer/testnet/tx/d946c64fe0d2a08a9c4a25b9d140bd6533449194f369772dfe7a79da9db2766d) |
| S12 | Buyer cancels funded order | Refunded; buyer +100 TUSDC | Refunded; buyer +100 TUSDC | ✅ Pass | [f1d18e777739…](https://stellar.expert/explorer/testnet/tx/f1d18e777739c06663edd53f4236beef6db0a60af8f8cc4a2d9332faea4f614e) |
| S13 | Repeat cancellation | rejected: InvalidState (#3) | rejected: #3 | ✅ Pass | rejected in simulation, not submitted |
| S14 | Escrow balance equals total_locked | equal | equal (0) | ✅ Pass | read-only balance check |

## Orders on the contract so far

| Order | Final status | Notes |
|---|---|---|
| #1 | Refunded | First smoke run stalled at Processing (CLI argument bug in the script); supplier then declined → buyer refunded: [d542b82f…](https://stellar.expert/explorer/testnet/tx/d542b82f15551916bd49e84c8e02ca8a330eaf885ea79015b6b4796a829b0419) |
| #2 | Refunded | First smoke run, scenario B (buyer cancel → refund) |
| #3 | Released | Second smoke run; released to supplier (script lost RPC connection afterwards, before writing its report) |
| #4 | Released | Third smoke run, scenario A (rows S01–S10 above) |
| #5 | Refunded | Third smoke run, scenario B (rows S11–S13 above) |
| #6 | Released | App audit run (2026-11-27): full lifecycle through the web app's own signing code |
| #7 | Refunded | App audit run (2026-11-27): buyer cancel with `changed_plans` |
| #8 | Released | First end-to-end UI run (2026-11-28) |
| #9 | Refunded | First end-to-end UI run (2026-11-28) |
| #10 | Released | Final end-to-end UI run (2026-11-28): every step with explorer links in [e2e-report.md](e2e-report.md) |
| #11 | Refunded | Final end-to-end UI run (2026-11-28): see [e2e-report.md](e2e-report.md) |

Totals: 11 created · 11 funded · 6 released · 5 refunded. All scripted or automated; human participants come in M6.

## End-to-end UI run

The web app itself was driven through both scenarios (release and refund) in Chrome with every step verified on chain: **18/18 passed**. Transactions, expected vs actual results, and screenshots: [e2e-report.md](e2e-report.md). Recording: [demo.mp4](demo.mp4).
