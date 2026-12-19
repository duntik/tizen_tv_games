#!/bin/sh
# All tests of «Кто я?». Needs node, python3 + playwright (Chromium), `npm install` in tests/ once.
# Uses port 8808 (hub) and 8818 (fake SPARQL) on localhost.
set -e
cd "$(dirname "$0")/.."
node tests/test_engine.js | tail -1
node tests/test_es5.js | tail -1
python3 tests/test_offline.py | tail -1
python3 tests/test_pack.py | tail -1
python3 tests/test_party.py | tail -1
python3 tests/test_many.py | tail -1
python3 tests/test_newyear.py | tail -1
