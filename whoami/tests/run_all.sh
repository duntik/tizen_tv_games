#!/bin/sh
# All tests of «Кто я?», in English (the default language, no ?lang in the address) and in Russian (?lang=ru).
# Needs node, python3 + playwright (Chromium), `npm install` in tests/ once.
# Ports on localhost: hub 8962 (English run) / 8963 (Russian run), fake SPARQL 8968 / 8967.
set -e
cd "$(dirname "$0")/.."
python3 tools/build_cards.py | tail -1
node tests/test_es5.js | tail -1
for L in en ru; do
  echo "== GAME_LANG=$L"
  GAME_LANG=$L node tests/test_engine.js | tail -1
  GAME_LANG=$L python3 tests/test_offline.py | tail -1
  GAME_LANG=$L python3 tests/test_pack.py | tail -1
  GAME_LANG=$L python3 tests/test_party.py | tail -1
  GAME_LANG=$L python3 tests/test_many.py | tail -1
  GAME_LANG=$L python3 tests/test_newyear.py | tail -1
done
