#!/bin/sh
# All tests of «Рисовалка». Needs node, python3 + playwright (Chromium), `npm install` in tests/ once (acorn).
# Uses port 8932 (temporary hub) on localhost; the offline test points the TV at 127.0.0.1:9 (nothing there).
set -e
cd "$(dirname "$0")/.."
node tests/test_engine.js | tail -1
node tests/test_es5.js | tail -1
python3 tests/test_offline.py | tail -1
python3 tests/test_party.py | tail -1
python3 tests/test_chain.py | tail -1
python3 tests/test_newyear.py | tail -1
python3 tests/test_english.py | tail -1
