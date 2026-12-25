#!/bin/sh
# All tests of Hat Game («Шляпа»): sh tests/run_all.sh
# Needs node, python3 + playwright (Chromium). Starts a temporary hub on 127.0.0.1:8931 and stops it.
# The Russian suites open the page with ?lang=ru; test_english.py runs English, the default on first launch.
cd "$(dirname "$0")/.." || exit 1
fail=0
run() {
  out=$("$@" 2>&1); st=$?
  if [ $st -eq 0 ]; then echo "ok    $* — $(echo "$out" | tail -1)"; else echo "$out" | tail -25; echo "FAIL  $*"; fail=1; fi
}
run node tests/test_engine.js
run python3 tests/test_pack.py
run python3 tests/test_offline.py
run python3 tests/test_party.py
run python3 tests/test_pack_ui.py
run python3 tests/test_newyear.py
run python3 tests/test_english.py
[ $fail -eq 0 ] && echo "ALL SUITES PASSED" || { echo "SOME SUITES FAILED"; exit 1; }
