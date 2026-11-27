# Tradler web

Next.js 16 app for Tradler: landing page (`/`), buyer app (`/buy`) and supplier app (`/supply`). It talks directly to the escrow contract on Stellar Testnet. There is no backend.

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm lint
pnpm build
```

Configuration lives in `lib/config.ts`. Every value can be overridden with the `NEXT_PUBLIC_*` variables in `.env.example`.

| Path | What |
| --- | --- |
| `lib/escrow.ts` | Contract read/write clients (embedded spec in `lib/escrow-spec.ts`) |
| `lib/wallet.tsx` | Stellar Wallets Kit: connect when you act, sign |
| `lib/tx.tsx` | Simulate, sign, submit, toast |
| `lib/orders.ts` | Order status, next steps, error messages |
| `components/` | App screens; `components/landing/` is the landing page |
