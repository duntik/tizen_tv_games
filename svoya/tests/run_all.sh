#!/bin/sh
# All tests of «Своя игра» / Quiz Board, in both languages: English (the default on a fresh TV) and Russian ('?lang=ru').
# Needs: python3 + playwright (Chromium), node; `npm install` in tests/ once (acorn, jsqr, pngjs).
# The hub tests use port 8942 on 127.0.0.1 with temporary state and stop the hub at the end.
#   sh tests/run_all.sh                 both languages
#   GAME_LANG=ru sh tests/run_all.sh one   one language
set -e
cd "$(dirname "$0")/.."
python3 tools/build_data.py
node tests/test_es5.js | tail -1
node tests/test_engine.js | tail -1
python3 tests/test_pack.py | tail -1
langs="en ru"
[ "$1" = "one" ] && langs="${GAME_LANG:-en}"
for l in $langs; do
  echo "== language: $l"
  for t in test_remote test_newyear test_sources test_many test_party; do
    printf '%s: ' "$t"
    GAME_LANG=$l python3 tests/$t.py | tail -1
  done
done
printf 'test_lang: '
python3 tests/test_lang.py | tail -1
