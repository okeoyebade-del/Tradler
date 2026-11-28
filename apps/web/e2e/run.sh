#!/usr/bin/env bash
# Run the end-to-end test against Stellar Testnet and regenerate docs/evidence.
# Needs the Stellar CLI test identities tradler-smoke-buyer / -supplier / -stranger
# (created by scripts/smoke-test.sh). Their secrets are passed via env vars only.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${E2E_PORT:-3100}

echo "Building the app with test wallets…"
NEXT_PUBLIC_E2E=1 NEXT_DIST_DIR=.next-e2e pnpm exec next build >/dev/null
NEXT_PUBLIC_E2E=1 NEXT_DIST_DIR=.next-e2e pnpm exec next start -p "$PORT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do curl -sf "http://localhost:$PORT" >/dev/null && break; sleep 1; done

E2E_BASE_URL="http://localhost:$PORT" \
E2E_BUYER_SECRET="$(stellar keys show tradler-smoke-buyer)" \
E2E_SUPPLIER_SECRET="$(stellar keys show tradler-smoke-supplier)" \
E2E_STRANGER_SECRET="$(stellar keys show tradler-smoke-stranger)" \
node e2e/run.mjs
