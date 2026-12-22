#!/bin/sh
# All tests of «Одной волной». Needs node, python3 + playwright (Chromium), `npm install` in tests/ once
# (acorn for the ES5 check, jsqr + pngjs for the QR). Uses port 8812 on localhost for a temporary hub.
set -e
cd "$(dirname "$0")/.."
node tests/test_engine.js | tail -1
node tests/test_es5.js | tail -1
python3 tests/test_offline.py | tail -1
python3 tests/test_party.py | tail -1
python3 tests/test_newyear.py | tail -1
