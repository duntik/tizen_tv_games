#!/bin/sh
# All cloud hub tests, offline (wrangler dev = local workerd). ~10 minutes.
#   sh cloud/tests/run_all.sh
set -e
cd "$(dirname "$0")/.."
[ -x worker/node_modules/.bin/wrangler ] || (cd worker && npm ci --no-audit --no-fund)
[ -d tests/node_modules/acorn ] || (cd tests && npm install --no-audit --no-fund)
export WRANGLER_SEND_METRICS=false
fail=0
step() { echo; echo "=== $*"; "$@" || fail=1; }

step node -e "require('./tests/node_modules/acorn').parse(require('fs').readFileSync('client/party-ws.js','utf8'),{ecmaVersion:5});console.log('party-ws.js is ES5')"
step node -e "const y=require('./tests/node_modules/js-yaml'),fs=require('fs');for(const f of ['cloud-deploy.yml','cloud-packs.yml'])y.load(fs.readFileSync('../.github/workflows/'+f,'utf8'));console.log('workflows parse')"
step python3 tests/test_tools.py
step python3 build.py --packs tests/fixtures/packs
step node tests/test_api.mjs
step python3 tests/test_shim.py
step python3 tests/e2e_cloud.py
step env CLOUD_TV_TRANSPORT=sse python3 tests/e2e_cloud.py
step python3 tests/draw_cloud.py
step env CLOUD_TV_TRANSPORT=sse python3 tests/draw_cloud.py
step python3 tests/game_quiz_cloud.py
step python3 tests/story_cloud.py
step python3 build.py --packs tests/fixtures/packs
echo
[ $fail = 0 ] && echo "ALL CLOUD TESTS PASSED" || echo "SOME CLOUD TESTS FAILED"
exit $fail
