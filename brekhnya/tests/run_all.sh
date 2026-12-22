#!/bin/sh
# all «Брехня» tests; the party tests start their own hub on 127.0.0.1:8813 with temporary state
set -e
cd "$(dirname "$0")"
node test_engine.js | tail -1
node test_es5.js | tail -1
python3 test_ui.py | tail -1
python3 test_party.py | tail -1
python3 test_many.py | tail -1
