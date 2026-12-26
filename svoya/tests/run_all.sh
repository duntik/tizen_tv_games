#!/bin/sh
# All tests of «Своя игра» / Quiz Board, in both languages: English (the default on a fresh TV) and Russian ('?lang=ru').
# Needs: python3 + playwright (Chromium), node; `npm install` in tests/ once (acorn, jsqr, pngjs).
# The hub tests use port 8942 on 127.0.0.1 with temporary state and stop the hub at the end.
#   sh tests/run_all.sh                    both languages
#   GAME_LANG=ru sh tests/run_all.sh one   one language
# Exits non-zero if any test fails.
cd "$(dirname "$0")/.." || exit 1
export PYTHONDONTWRITEBYTECODE=1
python3 tools/build_data.py > /dev/null || exit 1
failed=""
# run NAME COMMAND...: prints the last line of the test's output; on failure also the failing lines
run() {
  name=$1; shift
  out=$("$@" 2>&1); code=$?
  printf '%s: %s\n' "$name" "$(printf '%s\n' "$out" | tail -n 1)"
  if [ "$code" -ne 0 ]; then
    failed="$failed $name"
    printf '%s\n' "$out" | grep -E 'FAIL|Error|Traceback' | head -n 15 | sed 's/^/    /'
  fi
}
run test_es5 node tests/test_es5.js
run test_engine node tests/test_engine.js
run test_pack python3 tests/test_pack.py
langs="en ru"
[ "$1" = "one" ] && langs="${GAME_LANG:-en}"
for l in $langs; do
  echo "== language: $l"
  for t in test_remote test_newyear test_sources test_many test_party test_host; do
    run "$t/$l" env GAME_LANG="$l" python3 "tests/$t.py"
  done
done
run test_lang python3 tests/test_lang.py

if [ -n "$failed" ]; then
  echo "FAILED:$failed"
  exit 1
fi
echo "all tests passed"
