#!/usr/bin/env bash
# Deploy the Tradler escrow contract to Stellar Testnet.
#
#   ./scripts/deploy.sh               # test, build, deploy, generate bindings
#   SKIP_TESTS=1 ./scripts/deploy.sh  # skip `cargo test`
#
# Safe to re-run. Keys and the TUSDC asset are reused if they already exist.
# Each run deploys a NEW escrow contract: the contract has no upgrade
# function, so redeploying is how fixes ship. Freeze the contract before
# the testnet campaign (M6).
#
# Output: deployments/testnet.json and packages/escrow-client (TS bindings).
# Secret keys stay in the Stellar CLI keystore (~/.config/stellar), never in the repo.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"

NETWORK=testnet
RPC_URL=https://soroban-testnet.stellar.org
PASSPHRASE="Test SDF Network ; September 2015"
EXPLORER=https://stellar.expert/explorer/testnet

DEPLOYER=tradler-deployer
ISSUER=tradler-tusdc-issuer
ASSET_CODE=TUSDC
MIN_REVIEW=60          # 1 minute (demo preset is 5 minutes)
MAX_REVIEW=2592000     # 30 days

WASM=target/wasm32v1-none/release/tradler_escrow.wasm
OUT=deployments/testnet.json
BINDINGS=packages/escrow-client

log() { printf '\n\033[1m▶ %s\033[0m\n' "$*"; }

ensure_key() {
  local name=$1
  if stellar keys address "$name" >/dev/null 2>&1; then
    echo "  key '$name' exists: $(stellar keys address "$name")"
  else
    stellar keys generate "$name" --network "$NETWORK" >/dev/null
    echo "  generated '$name': $(stellar keys address "$name")"
  fi
  # Friendbot refuses already-funded accounts; that's fine.
  stellar keys fund "$name" --network "$NETWORK" >/dev/null 2>&1 || true
}

# Read-only call (simulated, never sent).
view() { stellar contract invoke --network "$NETWORK" --source "$DEPLOYER" --send=no "$@" 2>/dev/null; }

# ─────────────────────────────────────────────────────────────
log "1/6 Test & build"
if [[ "${SKIP_TESTS:-0}" != "1" ]]; then
  cargo test -p tradler-escrow --quiet 2>&1 | grep -E "^test result" || { echo "tests failed"; exit 1; }
fi
stellar contract build --package tradler-escrow 2>&1 | grep -E "Wasm Hash|Build Complete"
WASM_HASH=$(shasum -a 256 "$WASM" | cut -d' ' -f1)

log "2/6 Identities"
ensure_key "$DEPLOYER"
ensure_key "$ISSUER"
DEPLOYER_ADDR=$(stellar keys address "$DEPLOYER")
ISSUER_ADDR=$(stellar keys address "$ISSUER")

log "3/6 Payment assets"
XLM_SAC=$(stellar contract id asset --asset native --network "$NETWORK")
echo "  XLM   SAC: $XLM_SAC"
TUSDC_ASSET="$ASSET_CODE:$ISSUER_ADDR"
TUSDC_SAC=$(stellar contract id asset --asset "$TUSDC_ASSET" --network "$NETWORK")
if view --id "$TUSDC_SAC" -- symbol >/dev/null; then
  echo "  TUSDC SAC: $TUSDC_SAC (already deployed)"
else
  stellar contract asset deploy --asset "$TUSDC_ASSET" --source "$ISSUER" \
    --network "$NETWORK" --alias tradler-tusdc >/dev/null
  echo "  TUSDC SAC: $TUSDC_SAC (deployed)"
fi

log "4/6 Deploy escrow"
DEPLOY_LOG=$(mktemp)
ESCROW_ID=$(stellar contract deploy \
  --wasm "$WASM" --source "$DEPLOYER" --network "$NETWORK" --alias tradler-escrow \
  -- \
  --admin "$DEPLOYER_ADDR" \
  --tokens "[\"$TUSDC_SAC\",\"$XLM_SAC\"]" \
  --min_review "$MIN_REVIEW" \
  --max_review "$MAX_REVIEW" \
  2> >(tee "$DEPLOY_LOG" >&2))
# The last transaction hash printed is the contract-creation transaction.
DEPLOY_TX=$(grep -oiE 'transaction[^0-9a-f]*[0-9a-f]{64}' "$DEPLOY_LOG" | grep -oE '[0-9a-f]{64}' | tail -1 || true)
rm -f "$DEPLOY_LOG"
echo "  Escrow contract: $ESCROW_ID"
echo "  Deploy tx:       ${DEPLOY_TX:-<not captured>}"

log "5/6 Verify on-chain config"
CONFIG=$(view --id "$ESCROW_ID" -- get_config)
echo "  $CONFIG"
echo "$CONFIG" | jq -e --arg a "$DEPLOYER_ADDR" --arg t "$TUSDC_SAC" --arg x "$XLM_SAC" \
  '.admin == $a and .min_review == 60 and .max_review == 2592000 and (.tokens | index($t)) and (.tokens | index($x))' >/dev/null \
  || { echo "config mismatch"; exit 1; }
echo "  order_count = $(view --id "$ESCROW_ID" -- order_count)"

log "6/6 TypeScript bindings → $BINDINGS"
stellar contract bindings typescript --network "$NETWORK" \
  --contract-id "$ESCROW_ID" --output-dir "$BINDINGS" --overwrite >/dev/null
echo "  generated"

mkdir -p deployments
jq -n \
  --arg network "$NETWORK" --arg rpc "$RPC_URL" --arg pass "$PASSPHRASE" \
  --arg escrow "$ESCROW_ID" --arg wasm "$WASM_HASH" --arg tx "${DEPLOY_TX:-}" \
  --arg admin "$DEPLOYER_ADDR" --arg tusdc "$TUSDC_SAC" --arg xlm "$XLM_SAC" \
  --arg issuer "$ISSUER_ADDR" --arg code "$ASSET_CODE" \
  --argjson min "$MIN_REVIEW" --argjson max "$MAX_REVIEW" \
  --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --arg explorer "$EXPLORER" \
  '{
    network: $network,
    rpcUrl: $rpc,
    networkPassphrase: $pass,
    escrowContractId: $escrow,
    wasmHash: $wasm,
    deployTxHash: $tx,
    admin: $admin,
    reviewBounds: { min: $min, max: $max },
    tokens: {
      TUSDC: { contractId: $tusdc, code: $code, issuer: $issuer, decimals: 7 },
      XLM:   { contractId: $xlm, code: "XLM", issuer: null, decimals: 7 }
    },
    deployedAt: $at,
    explorer: {
      contract: ($explorer + "/contract/" + $escrow),
      deployTx: (if $tx == "" then null else ($explorer + "/tx/" + $tx) end)
    }
  }' > "$OUT"

log "Done → $OUT"
cat "$OUT"
