#!/usr/bin/env bash
# Every test of «Timeline», in English (the TV's default language) and in Russian.
#
#     tests/run_all.sh          # both languages (~20 min)
#     tests/run_all.sh ru       # one language
#
# Needs python3 with Playwright (Chromium) and node. Local test hubs: 8955 (party), 8956 (festive party), 8957 (fake SPARQL), 8959 (stays closed: "no hub") (127.0.0.1 only;
# every test stops the hub it starts). Screenshots go to shots/en/ and shots/ru/.
set -uo pipefail
cd "$(dirname "$0")/.."
LANGS=${1:-"en ru"}
LOG=$(mktemp -d)
SUMMARY=()

run() {
  local name="$*" log="$LOG/$(echo "$*" | tr -c 'A-Za-z0-9' '_').log"
  echo "== $name"
  if ! "$@" >"$log" 2>&1; then
    tail -n 40 "$log"
    echo "FAILED: $name   (full log: $log)"
    exit 1
  fi
  SUMMARY+=("$(printf '%-36s %s' "$name" "$(grep -v '^\s*$' "$log" | tail -n 1)")")
}

[ -d tests/node_modules ] || (cd tests && npm install --silent)   # QR decoder used by test_party.py
for L in $LANGS; do
  run python3 tests/test_solo.py "$L"
  run python3 tests/test_party.py "$L"
  run python3 tests/test_newyear.py "$L"
done
run python3 tests/test_pack.py

echo
printf '%s\n' "${SUMMARY[@]}"
rm -rf "$LOG"
