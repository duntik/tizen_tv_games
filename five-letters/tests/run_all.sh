#!/bin/sh
# All tests of Five Letters («5 букв»): sh tests/run_all.sh
# Needs python3 + playwright (Chromium). No hub, no network. The Russian suites open the page with ?lang=ru;
# test_en.py runs English, the default on first launch. Screenshots go to shots/ (not committed).
cd "$(dirname "$0")/.." || exit 1
fail=0
run() {
  out=$("$@" 2>&1); st=$?
  if [ $st -eq 0 ]; then echo "ok    $* — $(echo "$out" | tail -1)"; else echo "$out" | tail -25; echo "FAIL  $*"; fail=1; fi
}
run python3 tests/test_game.py
run python3 tests/test_hints.py
run python3 tests/test_xmas.py
run python3 tests/test_en.py
[ $fail -eq 0 ] && echo "ALL SUITES PASSED" || { echo "SOME SUITES FAILED"; exit 1; }
