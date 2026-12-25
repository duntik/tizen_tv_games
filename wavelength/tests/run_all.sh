#!/bin/sh
# All tests of «Одной волной» / Same Wavelength, in both languages: English (the first-launch default) and Russian
# (?lang=ru). Needs node, python3 + playwright (Chromium), `npm install` in tests/ once (acorn for the ES5 check,
# jsqr + pngjs for the QR). Uses ports 8972 (en) and 8973 (ru) on localhost for a temporary hub.
set -e
cd "$(dirname "$0")/.."
node tests/test_engine.js | tail -1
node tests/test_es5.js | tail -1
python3 tests/test_lang.py | tail -1
for l in en ru; do
  echo "== $l"
  TEST_LANG=$l python3 tests/test_offline.py | tail -1
  TEST_LANG=$l python3 tests/test_party.py | tail -1
  TEST_LANG=$l python3 tests/test_newyear.py | tail -1
done
