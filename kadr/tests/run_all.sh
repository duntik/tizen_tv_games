#!/bin/sh
# All tests of «Кадр» / Frame, in both languages: English (the default on a fresh TV) and Russian ('?lang=ru').
# Needs node, python3 + playwright (Chromium) + Pillow, `npm install` in tests/ once (acorn for the ES5 check,
# jsqr + pngjs for the QR). Ports on localhost: 8940 (hub), 8941 (fake TMDB), 8949 (a closed port = no hub).
#   sh tests/run_all.sh          both languages
#   GAME_LANG=ru sh tests/run_all.sh one   only that language
set -e
cd "$(dirname "$0")/.."
node tests/test_engine.js | tail -1
node tests/test_es5.js | tail -1
python3 tests/test_pack.py | tail -1
langs="en ru"
[ "$1" = "one" ] && langs="${GAME_LANG:-en}"
for l in $langs; do
  echo "== language: $l"
  for t in test_solo test_offline test_party test_many test_newyear; do
    printf '%s: ' "$t"
    GAME_LANG=$l python3 tests/$t.py | tail -1
  done
done
printf 'test_lang: '
python3 tests/test_lang.py | tail -1
