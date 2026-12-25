#!/bin/sh
# All «Брехня» / Baloney tests, in English (the first-launch default) and in Russian (?lang=ru).
# The party tests start their own hub with temporary state: 127.0.0.1:8974 (en) and :8975 (ru).
set -e
cd "$(dirname "$0")"
node test_engine.js | tail -1
node test_es5.js | tail -1
python3 test_lang.py | tail -1
for l in en ru; do
  echo "== $l"
  TEST_LANG=$l python3 test_ui.py | tail -1
  TEST_LANG=$l python3 test_party.py | tail -1
  TEST_LANG=$l python3 test_many.py | tail -1
done
