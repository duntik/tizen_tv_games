#!/bin/sh
# All tests of Five Letters («5 букв»): sh tests/run_all.sh
# Needs python3 + playwright (Chromium) and node (+ acorn for the ES5 check, see tests/test_engine.js).
# The Russian suites open the page with ?lang=ru; test_en.py runs English, the default on first launch;
# test_modes.py and test_duel_party.py run in both languages (TEST_LANG). The duel suite starts a temporary hub on
# 127.0.0.1:8926 / 8927: FL_HUB=cs uses the C# hub of the .tpk shell (`dotnet build -c Release shell/test` once),
# FL_HUB=lg the LG service hub; default the Python hub. Screenshots go to shots/ (not committed).
cd "$(dirname "$0")/.." || exit 1
fail=0
run() {
  out=$("$@" 2>&1); st=$?
  if [ $st -eq 0 ]; then echo "ok    $* — $(echo "$out" | tail -1)"; else echo "$out" | grep -E "FAIL|Error" | head -25; echo "$out" | tail -5; echo "FAIL  $*"; fail=1; fi
}
run node tests/test_engine.js
run python3 tests/test_words.py
run python3 tests/test_game.py
run python3 tests/test_hints.py
run python3 tests/test_xmas.py
run python3 tests/test_en.py
for l in en ru; do
  run env TEST_LANG=$l python3 tests/test_modes.py
  run env TEST_LANG=$l python3 tests/test_duel_party.py
done
[ $fail -eq 0 ] && echo "ALL SUITES PASSED" || { echo "SOME SUITES FAILED"; exit 1; }
