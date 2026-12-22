#!/bin/sh
# All tests of «Своя игра». Needs: python3 + playwright (Chromium), node; `npm install` in tests/ once (acorn, jsqr, pngjs).
# The hub tests use port 8810 on 127.0.0.1 with temporary state and stop the hub at the end.
set -e
cd "$(dirname "$0")/.."
python3 tools/build_data.py
node tests/test_es5.js
node tests/test_engine.js
python3 tests/test_pack.py
python3 tests/test_remote.py
python3 tests/test_newyear.py
python3 tests/test_sources.py
python3 tests/test_many.py
python3 tests/test_party.py
