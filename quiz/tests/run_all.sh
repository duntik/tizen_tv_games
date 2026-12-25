#!/bin/sh
# All tests of «Квиз» / Quiz, in both languages: English (the default on a fresh TV) and Russian ('?lang=ru').
# Needs node, python3 + playwright (Chromium); `npm install` in tests/ once (jsqr + pngjs for the QR check).
# Hub tests use 127.0.0.1:8944 with temporary state.
#   sh tests/run_all.sh                 both languages
#   GAME_LANG=ru sh tests/run_all.sh one   one language
set -e
cd "$(dirname "$0")/.."
python3 tools/build_questions.py > /dev/null
node tests/test_engine.js | tail -1
python3 tests/test_pack.py | tail -1
langs="en ru"
[ "$1" = "one" ] && langs="${GAME_LANG:-en}"
for l in $langs; do
  echo "== language: $l"
  for t in test_remote test_newyear test_rounds test_many test_party; do
    printf '%s: ' "$t"
    GAME_LANG=$l python3 tests/$t.py | tail -1
  done
done
printf 'test_lang: '
python3 tests/test_lang.py | tail -1
