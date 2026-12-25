#!/bin/sh
# All tests of «Шляпа». Needs node, python3 + playwright (Chromium). Uses port 8931 on localhost for a temporary hub.
set -e
cd "$(dirname "$0")/.."
node tests/test_engine.js | tail -1
python3 tests/test_pack.py | tail -1
python3 tests/test_offline.py | tail -1
python3 tests/test_party.py | tail -1
python3 tests/test_pack_ui.py | tail -1
python3 tests/test_newyear.py | tail -1
python3 tests/test_english.py | tail -1
