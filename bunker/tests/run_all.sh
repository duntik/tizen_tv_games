#!/bin/sh
# All tests of «Бункер» / Bunker (with Polis and Office), in English (the first-launch default) and in Russian.
# The phone tests start a temporary hub on 127.0.0.1:8980 (en) / :8981 (ru); BUNKER_HUB=cs runs them against the C#
# hub of the .tpk shell (needs `dotnet build -c Release shell/test` once).
# Needs node, python3 + playwright (Chromium) and, once, `npm install` in tests/.
# Prints one line per test; on a failure prints the failed checks and exits non-zero.
cd "$(dirname "$0")/.." || exit 2
LOG=$(mktemp)
STATUS=0
run() {   # run <label> <command...>
  label=$1; shift
  "$@" > "$LOG" 2>&1
  rc=$?
  printf '  %-24s %s\n' "$label" "$(tail -n 1 "$LOG")"
  if [ $rc -ne 0 ]; then
    STATUS=1
    grep -E "FAIL|Error" "$LOG" | head -n 20
    echo "  --- last lines of $label:"; tail -n 15 "$LOG"
  fi
}
run test_engine.js node tests/test_engine.js
run "test_engine.js (en)" env LANG=en node tests/test_engine.js
run test_es5.js node tests/test_es5.js
for l in en ru; do
  echo "== $l"
  for t in test_ui.py test_party.py; do
    run "$t" env TEST_LANG=$l python3 tests/$t
  done
done
rm -f "$LOG"
[ $STATUS -eq 0 ] && echo "all passed" || echo "SOME TESTS FAILED"
exit $STATUS
