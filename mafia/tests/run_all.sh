#!/bin/sh
# All «Мафия» / Mafia tests, in English (the first-launch default) and in Russian (?lang=ru). Needs node and
# python3 + playwright (Chromium). The e2e tests start a hub on 127.0.0.1:8970 (en) / :8971 (ru).
set -e
cd "$(dirname "$0")/.."
node tests/test_engine.js | tail -1
node tests/test_es5.js | tail -1
python3 tests/test_lang.py | tail -1
for l in en ru; do
  echo "== $l"
  TEST_LANG=$l python3 tests/test_ui.py | tail -1
  TEST_LANG=$l python3 tests/test_party.py | tail -1
  TEST_LANG=$l python3 tests/test_many.py | tail -1
done
