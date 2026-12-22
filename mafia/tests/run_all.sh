#!/bin/sh
# All «Мафия» tests. Needs node and python3 + playwright (Chromium). The e2e tests start a hub on 127.0.0.1:8811.
set -e
cd "$(dirname "$0")/.."
node tests/test_engine.js | tail -1
node tests/test_es5.js | tail -1
python3 tests/test_ui.py | tail -1
python3 tests/test_party.py | tail -1
python3 tests/test_many.py | tail -1
