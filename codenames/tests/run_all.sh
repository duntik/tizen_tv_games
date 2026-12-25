#!/bin/sh
# All tests of «Кодовые имена» / «Codewords», in English (the default: no ?lang in the address) and in Russian (?lang=ru).
# Needs python3 + playwright (Chromium) and node; `npm install` in tests/ is done on the first run.
# Localhost ports: hub 8964 (English run), 8965 (Russian run).
# Prints the last line of every test; exits 1 if any test failed (its failing lines are shown).
cd "$(dirname "$0")/.." || exit 1
[ -d tests/node_modules ] || (cd tests && npm install --no-audit --no-fund --silent) || exit 1
fail=0
run() {
  out=$("$@" 2>&1)
  code=$?
  printf '%s\n' "$out" | tail -n 1
  if [ "$code" -ne 0 ]; then
    fail=1
    printf '%s\n' "$out" | grep -E "FAIL|Error" | head -n 20
  fi
}
run python3 tools/build_words.py
for L in en ru; do
  echo "== GAME_LANG=$L"
  export GAME_LANG=$L
  run node tests/test_engine.js
  run python3 tests/test_pack.py
  run python3 tests/test_party.py
  run python3 tests/test_ui.py
done
[ "$fail" -eq 0 ] && echo "ALL PASSED" || echo "SOME TESTS FAILED"
exit $fail
