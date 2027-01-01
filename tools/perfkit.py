"""A small frame-time harness for the TV games (headless Chromium through Playwright + the DevTools protocol).

It approximates a weak TV browser: the renderer's CPU is throttled (Emulation.setCPUThrottlingRate, 6x by default)
and the GPU is switched off (software raster, compositing and canvas) — or, with PK_GPU=swgpu, emulated on the CPU
(SwiftShader) — so what a game makes the compositor do (composited layers, their area, repaints) shows up as
main-thread and frame time the way it does on an LG / Samsung TV, only less precisely. Numbers are relative: compare
a build against another build on the same machine.

    from perfkit import Bench
    with Bench(rate=6) as b:          # gpu="swgpu" (or PK_GPU=swgpu) for an emulated GPU
        page = b.page(url)
        ...drive the game...
        row = b.measure(page, "scene name", seconds=6)
    profile(b, page) / jsprofile(b, page): where the main thread's time goes (PK_CATS: the trace categories)

A row: fps (frames seen by requestAnimationFrame), the frame-time percentiles p50 / p90 / p99 (ms, the gaps between
rAF callbacks; of the best third of the window: other programs on a shared machine spoil some of it), long tasks
(> 50 ms: count and total ms), the renderer's own CPU per second (TaskDuration; script separately), style recalcs and
layouts per second, and the layer tree at the end of the window: composited layers that draw, their total area in
megapixels (the biggest ones named), and how many layer repaints happened in the window.
"""
import http.client, json, os, threading, time

COMMON = ["--disable-features=PaintHolding", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]
# mode "soft": no GPU at all — software raster, software compositing, a software canvas (every cost lands on the CPU)
# mode "swgpu": a GPU emulated on the CPU (SwiftShader): GPU raster and compositing, an accelerated canvas, as on a TV
# whose web engine uses its GPU — a weak GPU is then what limits the frames (the GPU process shares the 2 CPU cores)
FLAGS = {
    "soft": ["--disable-gpu", "--disable-gpu-rasterization", "--disable-gpu-compositing", "--disable-software-rasterizer"] + COMMON,
    "swgpu": ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-gpu-rasterization", "--ignore-gpu-blocklist"] + COMMON,
}

COLLECT_JS = r"""
(() => {
  if (window.__pk) return;
  const pk = window.__pk = { d: new Float64Array(20000), n: 0, last: 0, long: [], on: false };
  function f(t) { if (pk.on) { if (pk.last) { if (pk.n < pk.d.length) pk.d[pk.n++] = t - pk.last; } pk.last = t; } requestAnimationFrame(f); }
  requestAnimationFrame(f);
  try { new PerformanceObserver(l => { if (pk.on) l.getEntries().forEach(e => pk.long.push(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}
  pk.start = () => { pk.n = 0; pk.last = 0; pk.long = []; pk.on = true; pk.t0 = performance.now(); };
  pk.stop = () => { pk.on = false; return { d: Array.from(pk.d.slice(0, pk.n)), long: pk.long, ms: performance.now() - pk.t0 }; };
})();
"""


class HubPhone:
    """a phone without a browser: joins a room over the hub's HTTP API, keeps its stream open, sends events on a
    keep-alive connection (aim positions, actions)"""
    def __init__(self, port, code, name):
        self.port, self.code = port, code
        self.conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        r = self.post("join", {"name": name})
        self.id, self.key = r["id"], r["key"]
        self.view = None
        self.n = 0
        threading.Thread(target=self._listen, daemon=True).start()

    def _listen(self):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3600)
        c.request("GET", "/api/rooms/%s/stream?id=%s&key=%s" % (self.code, self.id, self.key))
        r = c.getresponse()
        while r.readline():
            pass

    def post(self, what, body):
        self.conn.request("POST", "/api/rooms/%s/%s" % (self.code, what), json.dumps(body), {"Content-Type": "text/plain"})
        out = self.conn.getresponse().read()
        try:
            return json.loads(out)
        except Exception:
            return {}

    def event(self, etype, value, view=None):
        self.n += 1
        return self.post("event", {"id": self.id, "key": self.key, "view_id": view or self.view, "type": etype, "value": value, "cid": "c%d" % self.n})

    def aim(self, x, y):
        if self.view:
            self.n += 1
            self.post("event", {"id": self.id, "key": self.key, "view_id": self.view, "type": "aim", "value": {"x": round(x, 1), "y": round(y, 1), "n": self.n}})


def pct(xs, p):
    if not xs:
        return 0.0
    s = sorted(xs)
    k = min(len(s) - 1, max(0, int(round(p / 100.0 * (len(s) - 1)))))
    return s[k]


class Bench:
    def __init__(self, rate=6, width=1920, height=1080, headless=True, chunks=3, gpu=None):
        self.rate, self.w, self.h, self.headless, self.chunks = rate, width, height, headless, chunks
        self.gpu = gpu or os.environ.get("PK_GPU", "soft")
        self.rows = []

    def __enter__(self):
        from playwright.sync_api import sync_playwright
        self._pw = sync_playwright().start()
        self.browser = self._pw.chromium.launch(headless=self.headless, args=FLAGS[self.gpu])
        return self

    def __exit__(self, *a):
        try:
            self.browser.close()
        finally:
            self._pw.stop()

    def page(self, url=None, init=None, context=None):
        ctx = context or self.browser.new_context(viewport={"width": self.w, "height": self.h}, device_scale_factor=1)
        if init:
            ctx.add_init_script(init)
        ctx.add_init_script(COLLECT_JS)
        p = ctx.new_page()
        p._pk_cdp = ctx.new_cdp_session(p)
        p._pk_cdp.send("Performance.enable")
        p._pk_layers = []
        p._pk_cdp.on("LayerTree.layerTreeDidChange", lambda ev: p._pk_layers.append(ev.get("layers") or []))
        if url:
            p.goto(url)
        return p

    def throttle(self, page, on=True):
        page._pk_cdp.send("Emulation.setCPUThrottlingRate", {"rate": self.rate if on else 1})

    def _metrics(self, page):
        m = page._pk_cdp.send("Performance.getMetrics")["metrics"]
        return {x["name"]: x["value"] for x in m}

    def _layers(self, page):
        """the latest layer tree (LayerTree domain on for a moment): layers that draw, their area, their paint counts"""
        page._pk_layers.clear()
        page._pk_cdp.send("LayerTree.enable")
        end = time.time() + 2.0
        while not page._pk_layers and time.time() < end:
            page.wait_for_timeout(50)
        page._pk_cdp.send("LayerTree.disable")
        tree = page._pk_layers[-1] if page._pk_layers else []
        draw = [l for l in tree if l.get("drawsContent") and not l.get("invisible")]

        def who(l):
            try:
                n = page._pk_cdp.send("DOM.describeNode", {"backendNodeId": l["backendNodeId"]})["node"]
                a = n.get("attributes") or []
                cls = a[a.index("class") + 1] if "class" in a else ""
                return "%s.%s" % (n.get("localName") or n.get("nodeName"), cls.replace(" ", "."))
            except Exception:
                return "?"
        if not hasattr(page, "_pk_dom"):
            page._pk_cdp.send("DOM.enable")
            page._pk_dom = True
        return {
            "n": len(draw),
            "mp": sum(l["width"] * l["height"] for l in draw) / 1e6,
            "paints": {l["layerId"]: l.get("paintCount", 0) for l in tree},
            "big": [(a, "%dx%d %s" % (l["width"], l["height"], who(l))) for a, l in sorted(((l["width"] * l["height"], l) for l in draw), key=lambda x: -x[0])[:6]],
        }

    def measure(self, page, label, seconds=6.0, during=None, throttle=True):
        """frame times over `seconds` (calling during(t) every ~30 ms if given), then the layer tree"""
        if throttle:
            self.throttle(page, True)
        page.wait_for_timeout(300)
        lay0 = self._layers(page)
        m0 = self._metrics(page)
        # the window in `chunks` parts; the frame figures are those of the best part (a busy machine — other programs
        # on the same CPU — spoils some parts; the best one is the nearest to what the page itself costs)
        best = None
        for c in range(self.chunks):
            page.evaluate("() => window.__pk.start()")
            end = time.time() + seconds / self.chunks
            while time.time() < end:
                if during:
                    during(time.time())
                page.wait_for_timeout(30)
            r = page.evaluate("() => window.__pk.stop()")
            if best is None or len(r["d"]) / max(1e-3, r["ms"]) > len(best["d"]) / max(1e-3, best["ms"]):
                best = r
        res = best
        m1 = self._metrics(page)
        lay1 = self._layers(page)
        if throttle:
            self.throttle(page, False)
        d, secs = res["d"], max(0.001, res["ms"] / 1000.0)
        wsecs = max(0.001, (m1.get("Timestamp", 0) - m0.get("Timestamp", 0))) or seconds
        dm = lambda k: (m1.get(k, 0) - m0.get(k, 0)) * secs / wsecs
        paints = sum(max(0, v - lay0["paints"].get(k, 0)) for k, v in lay1["paints"].items())
        row = {
            "scene": label,
            "fps": round(len(d) / secs, 1),
            "p50": round(pct(d, 50), 1), "p90": round(pct(d, 90), 1), "p99": round(pct(d, 99), 1),
            "janky": round(100.0 * sum(1 for x in d if x > 34) / max(1, len(d)), 1),
            "long": len(res["long"]), "long_ms": round(sum(res["long"])),
            "cpu_ms_s": round(1000 * dm("TaskDuration") / secs), "script_ms_s": round(1000 * dm("ScriptDuration") / secs),
            "style_s": round(dm("RecalcStyleCount") / secs, 1), "layout_s": round(dm("LayoutCount") / secs, 1),
            "layers": lay1["n"], "layer_mp": round(lay1["mp"], 2), "paints_s": round(paints / secs, 1),
            "nodes": page.evaluate("() => document.getElementsByTagName('*').length"),
            "big": lay1["big"],
        }
        self.rows.append(row)
        print(fmt(row), flush=True)
        return row


def profile(bench, page, seconds=3.0, during=None, top=14):
    """where the renderer's main thread spends its time: a devtools.timeline trace, self time per event name"""
    cdp = page._pk_cdp
    events = []
    cdp.on("Tracing.dataCollected", lambda ev: events.extend(ev.get("value") or []))
    done = []
    cdp.on("Tracing.tracingComplete", lambda ev: done.append(1))
    bench.throttle(page, True)
    cdp.send("Tracing.start", {"categories": os.environ.get("PK_CATS", "devtools.timeline,disabled-by-default-devtools.timeline"), "transferMode": "ReportEvents"})
    end = time.time() + seconds
    while time.time() < end:
        if during:
            during(time.time())
        page.wait_for_timeout(30)
    cdp.send("Tracing.end")
    end = time.time() + 20
    while not done and time.time() < end:
        page.wait_for_timeout(50)
    bench.throttle(page, False)
    main = None
    for e in events:
        if e.get("name") == "thread_name" and (e.get("args") or {}).get("name") == "CrRendererMain":
            main = (e["pid"], e["tid"])
    tot = {}
    stack = []
    xs = sorted([e for e in events if main and (e.get("pid"), e.get("tid")) == main and e.get("ph") == "X" and "dur" in e], key=lambda e: (e["ts"], -e["dur"]))
    # self time: subtract children (events nested inside)
    for e in xs:
        while stack and stack[-1]["ts"] + stack[-1]["dur"] <= e["ts"]:
            stack.pop()
        if stack:
            tot[stack[-1]["name"]] = tot.get(stack[-1]["name"], 0) - e["dur"]
        tot[e["name"]] = tot.get(e["name"], 0) + e["dur"]
        stack.append(e)
    rows = sorted(tot.items(), key=lambda kv: -kv[1])[:top]
    print("  main thread, self ms per second: " + ", ".join("%s %.0f" % (k, v / 1000.0 / seconds) for k, v in rows if v > 0))
    return rows


def jsprofile(bench, page, seconds=3.0, during=None, top=18):
    """the page's JavaScript by self time (the V8 sampling profiler), throttled as in measure()"""
    cdp = page._pk_cdp
    cdp.send("Profiler.enable")
    cdp.send("Profiler.setSamplingInterval", {"interval": 200})
    bench.throttle(page, True)
    cdp.send("Profiler.start")
    end = time.time() + seconds
    while time.time() < end:
        if during:
            during(time.time())
        page.wait_for_timeout(30)
    prof = cdp.send("Profiler.stop")["profile"]
    bench.throttle(page, False)
    nodes = {n["id"]: n for n in prof["nodes"]}
    dt = {}
    samples, deltas = prof.get("samples") or [], prof.get("timeDeltas") or []
    for sid, d in zip(samples, deltas):
        n = nodes[sid]["callFrame"]
        k = "%s %s:%d" % (n["functionName"] or "(anon)", os.path.basename(n["url"] or ""), n["lineNumber"] + 1)
        dt[k] = dt.get(k, 0) + d
    rows = sorted(dt.items(), key=lambda kv: -kv[1])[:top]
    print("  JS self ms per second: " + ", ".join("%s %.1f" % (k, v / 1000.0 / seconds) for k, v in rows))
    return rows


HEAD = "%-28s %6s %6s %6s %6s %6s %5s %7s %7s %7s %6s %6s %6s %6s %7s" % (
    "scene", "fps", "p50", "p90", "p99", "jank%", "long", "long_ms", "cpu/s", "js/s", "style", "layout", "layers", "MP", "paints")


def fmt(r):
    return "%-28s %6.1f %6.1f %6.1f %6.1f %6.1f %5d %7d %7d %7d %6.1f %6.1f %6d %6.2f %7.1f" % (
        r["scene"][:28], r["fps"], r["p50"], r["p90"], r["p99"], r["janky"], r["long"], r["long_ms"], r["cpu_ms_s"],
        r["script_ms_s"], r["style_s"], r["layout_s"], r["layers"], r["layer_mp"], r["paints_s"])


def table(rows):
    return "\n".join([HEAD] + [fmt(r) for r in rows])


def save(rows, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
