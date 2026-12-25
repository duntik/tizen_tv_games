#!/usr/bin/env bash
# Every test of «Geo», in English (the TV's default language) and in Russian.
#
#     tests/run_all.sh          # both languages (~6 min)
#     tests/run_all.sh ru       # one language
#
# Needs python3 with Playwright (Chromium) and node. Local test hubs: 8950 (party), 8959 (stays closed: "no hub") (127.0.0.1 only;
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

for L in $LANGS; do
  run node tests/test_core.js "$L"
  run python3 tests/test_game.py "$L"
  run python3 tests/test_party.py "$L"
done
run python3 tests/test_pack.py

echo
printf '%s\n' "${SUMMARY[@]}"
rm -rf "$LOG"
