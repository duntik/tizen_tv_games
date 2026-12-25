#!/bin/sh
# All tests of Doodle Party («Рисовалка»): sh tests/run_all.sh
# Needs node, python3 + playwright (Chromium), and `npm install` in tests/ once (acorn, for the ES5 check).
# Starts a temporary hub on 127.0.0.1:8932 and stops it; the offline test points the TV at 127.0.0.1:9 (nothing there).
# The Russian suites open the page with ?lang=ru; test_english.py runs English, the default on first launch.
cd "$(dirname "$0")/.." || exit 1
fail=0
run() {
  out=$("$@" 2>&1); st=$?
  if [ $st -eq 0 ]; then echo "ok    $* — $(echo "$out" | tail -1)"; else echo "$out" | tail -25; echo "FAIL  $*"; fail=1; fi
}
run node tests/test_engine.js
run node tests/test_es5.js
run python3 tests/test_offline.py
run python3 tests/test_party.py
run python3 tests/test_chain.py
run python3 tests/test_newyear.py
run python3 tests/test_english.py
[ $fail -eq 0 ] && echo "ALL SUITES PASSED" || { echo "SOME SUITES FAILED"; exit 1; }
