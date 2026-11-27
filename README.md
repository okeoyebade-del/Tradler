# Tradler

Supplier payment escrow on Stellar. A buyer locks the payment in a Soroban contract when they place an order. It is released to the supplier once delivery is confirmed, and refunded to the buyer if the order is cancelled. Tradler never holds the funds: the contract does.

## Layout

| Path | What |
| --- | --- |
| `contracts/escrow` | Soroban escrow contract (Rust, soroban-sdk 29) with its test suite |
| `apps/web` | Next.js app: landing page, buyer app (`/buy`) and supplier app (`/supply`) |
| `packages/escrow-client` | Generated TypeScript bindings for the contract |
| `scripts` | `deploy.sh` (test, build, deploy, bindings) and `smoke-test.sh` |
| `deployments` | Deployed contract IDs and smoke-test results |
| `docs/evidence` | Test output and transaction evidence |

## Deployed (Stellar Testnet)

| | ID |
| --- | --- |
| Escrow contract | `CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76` |
| TUSDC (SAC) | `CB3W6NO66XZCKCHL2AJ4FQ7S55CSSUVHZSLDI6RZKYSQ3AXFMX2EDJDG` |
| XLM (SAC) | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |

The contract is immutable: it has no upgrade function, so fixes ship as a new deployment.

## Run it

Contract:

```bash
cargo test
stellar contract build --package tradler-escrow   # needs stellar-cli 25.2+
```

Web app (Node 24, pnpm):

```bash
cd apps/web
pnpm install
cp .env.example .env.local   # optional: defaults already point at the deployed contract
pnpm dev                     # http://localhost:3000
```

You need a Stellar wallet (Freighter, xBull, Albedo, Lobstr, Rabet or Hana) set to Testnet to create or act on orders. Browsing works without one.

## Docs

- [architecture.md](architecture.md): product and system design
- [contracts-architecture.md](contracts-architecture.md): contract design, state machine, errors
- [design-architecture.md](design-architecture.md): UI design system
