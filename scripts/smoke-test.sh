#!/usr/bin/env bash
# End-to-end smoke test against the deployed escrow on Stellar Testnet.
# Uses throwaway test identities and real transactions, then writes every
# step (expected / actual / pass / tx hash) to deployments/smoke-test.json.
#
#   ./scripts/smoke-test.sh
#
# Scenarios:
#   A. Happy path: create_and_fund → processing → shipped → delivered →
#      confirm → release, plus attacks: stranger release, early release,
#      duplicate release.
#   B. Cancel a funded order → buyer refunded in full.
set -euo pipefail
cd "$(dirname "$0")/.."

DEP=deployments/testnet.json
[[ -f $DEP ]] || { echo "Run ./scripts/deploy.sh first"; exit 1; }

NETWORK=testnet
EXPLORER=https://stellar.expert/explorer/testnet
ESCROW=$(jq -r .escrowContractId "$DEP")
TUSDC=$(jq -r .tokens.TUSDC.contractId "$DEP")
TUSDC_ASSET="TUSDC:$(jq -r .tokens.TUSDC.issuer "$DEP")"
ISSUER=tradler-tusdc-issuer

BUYER=tradler-smoke-buyer
SUPPLIER=tradler-smoke-supplier
STRANGER=tradler-smoke-stranger

UNIT=10000000              # 7 decimals
AMOUNT=$((100 * UNIT))     # 100 TUSDC per order
REVIEW=300                 # 5-minute demo review period
RUN=$(date +%s)

RESULTS=$(mktemp)
echo "[]" > "$RESULTS"
FAILS=0

log() { printf '\n\033[1m▶ %s\033[0m\n' "$*"; }

ensure_key() {
  stellar keys address "$1" >/dev/null 2>&1 || stellar keys generate "$1" --network "$NETWORK" >/dev/null
  stellar keys fund "$1" --network "$NETWORK" >/dev/null 2>&1 || true
}
addr() { stellar keys address "$1"; }

# record <id> <scenario> <expected> <actual> <pass:true|false> <tx-hash-or-empty>
record() {
  local tx=${6:-}
  jq --arg id "$1" --arg s "$2" --arg e "$3" --arg a "$4" --argjson p "$5" --arg tx "$tx" --arg ex "$EXPLORER" \
    '. + [{id: $id, scenario: $s, expected: $e, actual: $a, pass: $p,
           txHash: (if $tx == "" then null else $tx end),
           explorer: (if $tx == "" then null else ($ex + "/tx/" + $tx) end)}]' \
    "$RESULTS" > "$RESULTS.tmp" && mv "$RESULTS.tmp" "$RESULTS"
  if [[ $5 == true ]]; then printf '  ✅ %s %s\n' "$1" "$2"; else printf '  ❌ %s %s: %s\n' "$1" "$2" "$4"; FAILS=$((FAILS + 1)); fi
}

# Send a contract call. Sets OUT (return value), TX (hash), ERR (contract error code or "").
call() {
  local source=$1; shift
  local log; log=$(mktemp)
  OUT=""; TX=""; ERR=""
  if OUT=$(stellar contract invoke --network "$NETWORK" --source "$source" --id "$ESCROW" -- "$@" 2>"$log"); then
    TX=$(grep -oE 'explorer/testnet/tx/[0-9a-f]{64}' "$log" | grep -oE '[0-9a-f]{64}' | tail -1 || true)
  else
    ERR=$(grep -oE 'Error\(Contract, #[0-9]+\)' "$log" | head -1 | grep -oE '[0-9]+' || echo "host")
  fi
  rm -f "$log"
}

# Read-only call, simulated only. Retries because the public RPC occasionally drops connections.
view() {
  local i
  for i in 1 2 3 4 5; do
    stellar contract invoke --network "$NETWORK" --source "$BUYER" --send=no --id "$1" -- "${@:2}" 2>/dev/null && return 0
    sleep 3
  done
  echo "view failed after retries: ${*:2}" >&2
  return 1
}
balance() { view "$TUSDC" balance --id "$1" | tr -d '"'; }
status() { view "$ESCROW" get_order --order_id "$1" | jq -r '.status | if type == "array" then .[0] else . end'; }

# ─────────────────────────────────────────────────────────────
log "Setup: test identities, TUSDC trustlines, buyer funded with 1,000 TUSDC"
for k in $BUYER $SUPPLIER $STRANGER; do ensure_key "$k"; done
B=$(addr $BUYER); S=$(addr $SUPPLIER); X=$(addr $STRANGER)
for k in $BUYER $SUPPLIER; do
  stellar tx new change-trust --source "$k" --line "$TUSDC_ASSET" --network "$NETWORK" >/dev/null 2>&1
done
stellar tx new payment --source "$ISSUER" --destination "$B" --asset "$TUSDC_ASSET" \
  --amount $((1000 * UNIT)) --network "$NETWORK" >/dev/null 2>&1
echo "  buyer    $B  ($(balance "$B") stroops TUSDC)"
echo "  supplier $S"
echo "  stranger $X"

DEADLINE=$(( $(date +%s) + 7 * 86400 ))

# ── Scenario A ───────────────────────────────────────────────
log "Scenario A: full lifecycle + attack attempts"
B0=$(balance "$B"); S0=$(balance "$S"); C0=$(balance "$ESCROW")

call $BUYER create_and_fund --buyer "$B" --supplier "$S" --token "$TUSDC" --amount "$AMOUNT" \
  --reference "SMOKE-$RUN-A" --delivery_deadline "$DEADLINE" --review_period "$REVIEW"
A=$(echo "$OUT" | tr -d '"')
C1=$(balance "$ESCROW")
[[ -n $TX && $(status "$A") == Funded && $((C1 - C0)) -eq $AMOUNT ]] \
  && record S01 "Buyer creates and funds order #$A (100 TUSDC)" "Funded; escrow +100 TUSDC" "Funded; escrow +$(( (C1 - C0) / UNIT )) TUSDC" true "$TX" \
  || record S01 "Buyer creates and funds order" "Funded" "status=$(status "$A") err=$ERR" false "$TX"

[[ $(balance "$S") -eq $S0 ]] \
  && record S02 "Funds secured: supplier not paid while in escrow" "supplier balance unchanged" "unchanged" true \
  || record S02 "Funds secured" "unchanged" "changed" false

call $STRANGER release_payment --caller "$X" --order_id "$A"
[[ $ERR == 1 ]] \
  && record S03 "Stranger attempts release" "rejected: Unauthorized (#1)" "rejected: #$ERR" true \
  || record S03 "Stranger attempts release" "rejected #1" "err=$ERR tx=$TX" false "$TX"

call $SUPPLIER release_payment --caller "$S" --order_id "$A"
[[ $ERR == 3 ]] \
  && record S04 "Supplier attempts release before delivery" "rejected: InvalidState (#3)" "rejected: #$ERR" true \
  || record S04 "Early release" "rejected #3" "err=$ERR" false "$TX"

call $SUPPLIER mark_processing --supplier "$S" --order_id "$A"
[[ -n $TX && $(status "$A") == Processing ]] \
  && record S05 "Supplier marks processing" "Processing" "Processing" true "$TX" \
  || record S05 "Supplier marks processing" "Processing" "err=$ERR" false "$TX"

# Option<String> args must be passed as a JSON string, hence the inner quotes.
call $SUPPLIER mark_shipped --supplier "$S" --order_id "$A" --shipment_ref "\"TRK-$RUN\""
[[ -n $TX && $(status "$A") == Shipped ]] \
  && record S06 "Supplier marks shipped (tracking TRK-$RUN)" "Shipped" "Shipped" true "$TX" \
  || record S06 "Supplier marks shipped" "Shipped" "err=$ERR" false "$TX"

call $SUPPLIER mark_delivered --supplier "$S" --order_id "$A" --note "Delivered to buyer warehouse, received by J. Ade"
[[ -n $TX && $(status "$A") == Delivered ]] \
  && record S07 "Supplier submits delivery confirmation note" "Delivered" "Delivered" true "$TX" \
  || record S07 "Supplier submits delivery note" "Delivered" "err=$ERR" false "$TX"

call $BUYER confirm_delivery --buyer "$B" --order_id "$A"
[[ -n $TX && $(status "$A") == Confirmed ]] \
  && record S08 "Buyer confirms delivery" "Confirmed" "Confirmed" true "$TX" \
  || record S08 "Buyer confirms delivery" "Confirmed" "err=$ERR" false "$TX"

call $SUPPLIER release_payment --caller "$S" --order_id "$A"
S1=$(balance "$S")
[[ -n $TX && $(status "$A") == Released && $((S1 - S0)) -eq $AMOUNT ]] \
  && record S09 "Supplier releases payment" "Released; supplier +100 TUSDC" "Released; supplier +$(( (S1 - S0) / UNIT )) TUSDC" true "$TX" \
  || record S09 "Supplier releases payment" "Released" "status=$(status "$A") err=$ERR" false "$TX"

call $SUPPLIER release_payment --caller "$S" --order_id "$A"
[[ $ERR == 3 && $(status "$A") == Released && $(balance "$S") -eq $S1 ]] \
  && record S10 "Duplicate release attempt" "rejected: InvalidState (#3), no second payout" "rejected: #$ERR, balance unchanged" true \
  || record S10 "Duplicate release" "rejected #3" "err=$ERR" false "$TX"

# ── Scenario B ───────────────────────────────────────────────
log "Scenario B: cancel funded order → full refund"
call $BUYER create_and_fund --buyer "$B" --supplier "$S" --token "$TUSDC" --amount "$AMOUNT" \
  --reference "SMOKE-$RUN-B" --delivery_deadline "$DEADLINE" --review_period "$REVIEW"
BO=$(echo "$OUT" | tr -d '"')
FUND_TX=$TX
BB=$(balance "$B")
[[ -n $FUND_TX && $(status "$BO") == Funded ]] \
  && record S11 "Buyer creates and funds order #$BO" "Funded" "Funded" true "$FUND_TX" \
  || record S11 "Buyer creates and funds order" "Funded" "err=$ERR" false "$FUND_TX"

call $BUYER cancel_order --caller "$B" --order_id "$BO" --reason changed_mind
BA=$(balance "$B")
[[ -n $TX && $(status "$BO") == Refunded && $((BA - BB)) -eq $AMOUNT ]] \
  && record S12 "Buyer cancels funded order" "Refunded; buyer +100 TUSDC" "Refunded; buyer +$(( (BA - BB) / UNIT )) TUSDC" true "$TX" \
  || record S12 "Buyer cancels funded order" "Refunded" "status=$(status "$BO") err=$ERR" false "$TX"

call $BUYER cancel_order --caller "$B" --order_id "$BO" --reason again
[[ $ERR == 3 ]] \
  && record S13 "Repeat cancellation" "rejected: InvalidState (#3)" "rejected: #$ERR" true \
  || record S13 "Repeat cancellation" "rejected #3" "err=$ERR" false "$TX"

# ── Summary ─────────────────────────────────────────────────
log "Summary"
C_END=$(balance "$ESCROW")
LOCKED=$(view "$ESCROW" total_locked --token "$TUSDC" | tr -d '"')
echo "  escrow TUSDC balance: $C_END  total_locked: $LOCKED"
[[ $C_END -eq $LOCKED ]] \
  && record S14 "Escrow balance equals total_locked" "equal" "equal ($C_END)" true \
  || record S14 "Escrow balance equals total_locked" "equal" "$C_END vs $LOCKED" false

jq -n --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --arg escrow "$ESCROW" \
  --arg buyer "$B" --arg supplier "$S" --arg stranger "$X" --slurpfile steps "$RESULTS" \
  '{ranAt: $at, escrowContractId: $escrow,
    participants: {buyer: $buyer, supplier: $supplier, stranger: $stranger},
    passed: ($steps[0] | map(select(.pass)) | length),
    total: ($steps[0] | length),
    steps: $steps[0]}' > deployments/smoke-test.json
rm -f "$RESULTS"

echo "  $(jq -r '"\(.passed)/\(.total) passed"' deployments/smoke-test.json) → deployments/smoke-test.json"
exit $FAILS
