# Deployment and setup

## Requirements

| Tool | Version | For |
|---|---|---|
| Rust + `wasm32v1-none` target | stable | contract |
| [Stellar CLI](https://developers.stellar.org/docs/tools/cli) | 25.2+ (tested with 30.0.1) | building and deploying the contract |
| Node.js | 24 | web app |
| pnpm | 12 (pinned in `apps/web/package.json`) | web app |
| A Stellar wallet set to Testnet | Freighter, xBull, Albedo, Rabet or Hana | using the app |

## 1. Run the web app locally

```bash
git clone https://github.com/okeoyebade-del/Tradler.git
cd Tradler/apps/web
pnpm install
pnpm dev            # http://localhost:3000
```

No `.env` is needed: `lib/config.ts` defaults to the deployed testnet contract. To point at another deployment, copy `.env.example` to `.env.local` and change the values.

| Variable | Default |
|---|---|
| `NEXT_PUBLIC_RPC_URL` | `https://soroban-testnet.stellar.org` |
| `NEXT_PUBLIC_HORIZON_URL` | `https://horizon-testnet.stellar.org` |
| `NEXT_PUBLIC_NETWORK_PASSPHRASE` | `Test SDF Network ; September 2015` |
| `NEXT_PUBLIC_ESCROW_ID` | `CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76` |
| `NEXT_PUBLIC_TUSDC_SAC` | `CB3W6NO66XZCKCHL2AJ4FQ7S55CSSUVHZSLDI6RZKYSQ3AXFMX2EDJDG` |
| `NEXT_PUBLIC_TUSDC_ISSUER` | `GCHLVYX36OPYXM4DEKNORKRZGYOKAI4UIO3HJXYMFL3BPW562KGKRSII` |
| `NEXT_PUBLIC_XLM_SAC` | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |

Production build: `pnpm build && pnpm start`.

## 2. Get test funds

1. Fund your wallet with testnet XLM: <https://lab.stellar.org/account/fund> (or `stellar keys fund <name> --network testnet`).
2. Add a TUSDC trustline in your wallet: asset code `TUSDC`, issuer `GCHLVYX36OPYXM4DEKNORKRZGYOKAI4UIO3HJXYMFL3BPW562KGKRSII`.
3. Ask the Tradler team for test TUSDC, or pay with XLM instead (the app supports both).

## 3. Deploy the web app (Vercel)

1. On [vercel.com](https://vercel.com), **Add New → Project** and import `okeoyebade-del/Tradler`.
2. Set **Root Directory** to `apps/web`. Vercel detects Next.js and pnpm.
3. Environment variables are optional (defaults above). Deploy.
4. Custom domain: **Project → Settings → Domains → Add**, enter the domain, then add the DNS record Vercel shows at your registrar:
   - apex domain (`tradler.xyz`): `A` record → `76.76.21.21`
   - subdomain (`app.tradler.xyz`): `CNAME` → `cname.vercel-dns.com`

   HTTPS is issued automatically once DNS resolves.

Any static-capable Node host works the same way (`pnpm build && pnpm start`); there is no server state.

## 4. Build, test and deploy the contract

```bash
cargo test                                          # 45 tests
stellar contract build --package tradler-escrow     # wasm in target/wasm32v1-none/release/
./scripts/deploy.sh                                 # test, build, deploy to testnet, write deployments/testnet.json
./scripts/smoke-test.sh                             # 14 checks against the deployed contract
```

`deploy.sh` creates (or reuses) the Stellar CLI identities `tradler-deployer` and `tradler-tusdc-issuer`, deploys a **new** escrow contract with the admin and review bounds (60 s – 30 days), allowlists TUSDC and XLM, and regenerates the TypeScript bindings in `packages/escrow-client`. Secret keys stay in the Stellar CLI keystore (`~/.config/stellar`) and are never written to the repo.

After a new deployment, update `NEXT_PUBLIC_ESCROW_ID` (or the default in `apps/web/lib/config.ts`) and redeploy the web app.

## 5. End-to-end test and demo recording

```bash
cd apps/web
./e2e/run.sh
```

This builds the app with `NEXT_PUBLIC_E2E=1` (test wallets signed by the runner with the smoke-test identities), runs 18 checks through the UI in Chrome against testnet, verifies each on chain, and rewrites `docs/evidence/` (report, screenshots, `demo.mp4`). Requires Google Chrome and ffmpeg. Normal builds don't include the test wallets.

## 6. CI

`.github/workflows/ci.yml` runs on every push and pull request:

- **Contract:** `cargo fmt --check`, `cargo test`, `stellar contract build`
- **Web:** `pnpm lint`, type check, `pnpm build`
