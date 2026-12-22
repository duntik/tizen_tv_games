#!/usr/bin/env python3
"""A real game end to end against the cloud hub: runs quiz/tests/test_party.py unchanged,
but with the hub replaced by the Worker + Durable Object in `wrangler dev`, the quiz pack
served as a static asset (as GitHub Actions would deploy it), phones on the cloud phone page,
and the TV page with the WebSocket shim (what `kit/build.py --hub` would bake in).

    python3 cloud/tests/game_quiz_cloud.py          (CLOUD_TV_TRANSPORT=sse: TV without the shim)
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

CLOUD_TESTS = os.path.dirname(os.path.abspath(__file__))
CLOUD = os.path.dirname(CLOUD_TESTS)
FAMILY = os.path.dirname(CLOUD)
QUIZ_TESTS = os.path.join(FAMILY, "quiz", "tests")
SHIM = os.path.join(CLOUD, "client", "party-ws.js")
TV_TRANSPORT = os.environ.get("CLOUD_TV_TRANSPORT", "ws")
PORT = 8857
HUB = "http://127.0.0.1:%d" % PORT

sys.dont_write_bytecode = True                  # write nothing into quiz/
sys.path.insert(0, CLOUD_TESTS)
sys.path.insert(0, QUIZ_TESTS)
from devhub import DevHub                       # noqa: E402
import common                                   # noqa: E402  (quiz/tests/common.py)
from playwright.sync_api import Browser         # noqa: E402

PERSIST = tempfile.mkdtemp(prefix="cloud-quiz-")


def start_hub(tmp, *extra):
    """Deploy-like: packs built into <tmp>/data become static assets, then the Worker starts.
    The storage folder is kept between calls, so a restart keeps the rooms (like a deploy)."""
    packs = os.path.join(tmp, "cloud-packs")
    os.makedirs(packs, exist_ok=True)
    data = os.path.join(tmp, "data")
    for fn in os.listdir(data) if os.path.isdir(data) else []:
        if fn.endswith(".json") and not fn.endswith(".meta.json"):
            shutil.copyfile(os.path.join(data, fn), os.path.join(packs, fn))
    subprocess.run([sys.executable, os.path.join(CLOUD, "build.py"), "--packs", packs], check=True,
                   stdout=subprocess.DEVNULL)
    return DevHub(PORT, os.path.join(PERSIST, "state"), vars={"MAX_PLAYERS": "24"}).start()


def stop_hub(hub):
    if hub:
        hub.stop()


# the TV context (1920x1080) gets the shim, as a TV build with --hub would
_orig_new_context = Browser.new_context


def _new_context(self, *a, **kw):
    ctx = _orig_new_context(self, *a, **kw)
    if TV_TRANSPORT == "ws" and (kw.get("viewport") or {}).get("width") == 1920:
        ctx.add_init_script(script="window.PARTY_TRANSPORT = 'ws';")
        ctx.add_init_script(path=SHIM)
    return ctx


Browser.new_context = _new_context

common.PORT, common.HUB = PORT, HUB
common.SHOTS = os.path.join(PERSIST, "shots")   # never overwrite the game's own screenshots
os.makedirs(common.SHOTS, exist_ok=True)
common.start_hub, common.stop_hub = start_hub, stop_hub
import test_party                               # noqa: E402  (quiz/tests/test_party.py)
test_party.PORT, test_party.HUB = PORT, HUB
test_party.start_hub, test_party.stop_hub = start_hub, stop_hub

if __name__ == "__main__":
    print("quiz/tests/test_party.py against the cloud hub at %s (TV transport: %s)" % (HUB, TV_TRANSPORT))
    try:
        test_party.main()
    finally:
        shutil.rmtree(PERSIST, ignore_errors=True)
