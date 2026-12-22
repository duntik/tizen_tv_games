"""Start / stop the cloud hub locally with `wrangler dev` (workerd, fully offline).

    from devhub import DevHub
    hub = DevHub(port=8851, persist="/tmp/x", vars={"TEST_HOOKS": "1"}).start()
    ... hub.url ...
    hub.stop()

`cloud/build.py` must have been run (cloud/worker/public/ exists); run_all.sh does it.
"""
import os
import signal
import subprocess
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CLOUD = os.path.dirname(HERE)
WORKER = os.path.join(CLOUD, "worker")
WRANGLER = os.path.join(WORKER, "node_modules", ".bin", "wrangler")


class DevHub(object):
    def __init__(self, port, persist, vars=None, log=None):
        self.port = port
        self.persist = persist
        self.vars = dict(vars or {})
        self.url = "http://127.0.0.1:%d" % port
        self.proc = None
        self.log = log or os.path.join(persist + ".log")

    def start(self, timeout=60):
        if not os.path.isfile(WRANGLER):
            raise RuntimeError("wrangler is not installed: cd cloud/worker && npm install")
        if not os.path.isdir(os.path.join(WORKER, "public")):
            raise RuntimeError("cloud/worker/public is missing: python3 cloud/build.py")
        try:                                   # a leftover hub on this port would answer instead
            urllib.request.urlopen(self.url + "/health", timeout=0.5).read()
            raise RuntimeError("port %d is already in use (a leftover wrangler dev?)" % self.port)
        except RuntimeError:
            raise
        except Exception:
            pass
        cmd = [WRANGLER, "dev", "--ip", "127.0.0.1", "--port", str(self.port),
               "--inspector-port", str(self.port + 1000), "--persist-to", self.persist,
               "--show-interactive-dev-session=false", "--log-level", "warn"]
        for k, v in self.vars.items():
            cmd += ["--var", "%s:%s" % (k, v)]
        env = dict(os.environ, WRANGLER_SEND_METRICS="false", CI="1", NO_COLOR="1")
        self.logf = open(self.log, "ab")
        self.proc = subprocess.Popen(cmd, cwd=WORKER, stdout=self.logf, stderr=subprocess.STDOUT,
                                     env=env, start_new_session=True)
        end = time.time() + timeout
        while time.time() < end:
            if self.proc.poll() is not None:
                raise RuntimeError("wrangler dev exited, see %s" % self.log)
            try:
                urllib.request.urlopen(self.url + "/health", timeout=1).read()
                return self
            except Exception:
                time.sleep(0.25)
        self.stop()
        raise RuntimeError("wrangler dev did not start in %d s, see %s" % (timeout, self.log))

    def stop(self, kill=False):
        if self.proc and self.proc.poll() is None:
            try:
                os.killpg(self.proc.pid, signal.SIGKILL if kill else signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                self.proc.wait(10)
            except Exception:
                os.killpg(self.proc.pid, signal.SIGKILL)
                self.proc.wait(5)
        self.proc = None
        try:
            self.logf.close()
        except Exception:
            pass
