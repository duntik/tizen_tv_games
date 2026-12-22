#!/bin/sh
# All tests of «Кадр». Needs node, python3 + playwright (Chromium) + Pillow, `npm install` in tests/ once
# (acorn for the ES5 check, jsqr + pngjs for the QR). Ports on localhost: 8815 (hub), 8816 (fake TMDB).
set -e
cd "$(dirname "$0")/.."
node tests/test_engine.js | tail -1
node tests/test_es5.js | tail -1
python3 tests/test_pack.py | tail -1
python3 tests/test_solo.py | tail -1
python3 tests/test_offline.py | tail -1
python3 tests/test_party.py | tail -1
python3 tests/test_many.py | tail -1
python3 tests/test_newyear.py | tail -1
