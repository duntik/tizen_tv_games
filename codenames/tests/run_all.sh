#!/bin/sh
# All «Кодовые имена» tests, in English (the default language, no ?lang in the address) and in Russian (?lang=ru).
# Needs python3 + playwright (Chromium) and node; the QR decoder uses ../quiz/tests/node_modules (jsqr, pngjs).
# Hubs: 127.0.0.1:8964 (English run), 8965 (Russian run).
set -e
cd "$(dirname "$0")/.."
python3 tools/build_words.py | tail -1
for L in en ru; do
  echo "== GAME_LANG=$L"
  GAME_LANG=$L node tests/test_engine.js | tail -1
  GAME_LANG=$L python3 tests/test_pack.py | tail -1
  GAME_LANG=$L python3 tests/test_party.py | tail -1
  GAME_LANG=$L python3 tests/test_ui.py | tail -1
done
