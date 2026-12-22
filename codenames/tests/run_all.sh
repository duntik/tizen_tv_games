#!/bin/sh
# All «Кодовые имена» tests. Needs python3 + playwright (Chromium) and node; the QR decoder uses ../quiz/tests/node_modules (jsqr, pngjs).
set -e
cd "$(dirname "$0")/.."
python3 tools/build_words.py
node tests/test_engine.js | tail -1
python3 tests/test_pack.py | tail -1
python3 tests/test_party.py | tail -1
python3 tests/test_ui.py | tail -1
