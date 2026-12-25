#!/bin/sh
# All «Шпион» tests, in English (the default language, no ?lang in the address) and in Russian (?lang=ru).
# Needs python3 + playwright (Chromium) and node; the QR decoder uses tests/node_modules (jsqr, pngjs).
# Hubs: 127.0.0.1:8960 (English run), 8961 (Russian run).
set -e
cd "$(dirname "$0")/.."
python3 tools/build_locations.py
for L in en ru; do
  echo "== GAME_LANG=$L"
  GAME_LANG=$L node tests/test_engine.js | tail -1
  GAME_LANG=$L python3 tests/test_party.py | tail -1
  GAME_LANG=$L python3 tests/test_ui.py | tail -1
  GAME_LANG=$L python3 tests/test_many.py | tail -1
done
