#!/usr/bin/env python3
"""Stories (hub 1.5.0) on the local cloud hub: party/tests/story_test.py against `wrangler dev` (cloud/tests/devhub.py).
The hub restart step is skipped (a dev hub keeps its state in its own folder).   python3 cloud/tests/story_cloud.py"""
import os, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from devhub import DevHub

PORT = int(os.environ.get("CLOUD_STORY_PORT") or 8853)
tmp = tempfile.mkdtemp(prefix="cloud-story-")
hub = DevHub(port=PORT, persist=os.path.join(tmp, "state")).start()
try:
    env = dict(os.environ, PARTY_TEST_PORT=str(PORT), PARTY_SERVER_CMD="sleep 900", STORY_NO_RESTART="1")
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.dirname(HERE)), "party", "tests", "story_test.py")], env=env)
    code = r.returncode
finally:
    hub.stop()
sys.exit(code)
