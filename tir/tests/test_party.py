#!/usr/bin/env python3
"""«Тир» end to end: a real hub on 127.0.0.1:8994 (en) / 8995 (ru) with a temporary state (TIR_HUB=cs runs the C# hub
of the .tpk shell instead, TIR_HUB=lg the LG service hub), the TV page over HTTP as in the shell, driven ONLY with the
keyboard (plus the mouse for the remote's pointer), emulated phones (iPhone 13, touch). The phones aim the way a hand
does: a stream of crosshair positions through the phone page's own aim code (window.__partyAim.moveTo, ~30 a second to
the hub), then the real trigger. To know where to aim, the test reads the round's targets from the TV's state and
predicts where the TV will judge the shot (the same Tir.pos the TV uses).

  Game 1 · 2 shooters + a spectator, a host on a phone
    lobby: QR, three phones, the colours, a warm-up with the crosshairs on the TV, «Just watch», a host on a phone
    changes a rule and starts · intro: the scene card, the safety catch on the phones, «Start now» from the remote ·
    round 1: hits, a streak (×2 from the 3rd), a miss, a penalty target, a golden target, the clip and the reload,
    the flash on the phone, the TV's effects and plates, the crosshairs following the phones, the pause (phones
    locked, the clock stopped), a TV restart and a phone reload mid-round, a spectator's reaction, «Skip this round» ->
    the round's results (TV and phones) -> round 2 -> «End this game» -> the podium, the table; «Play again» voted
    from the phones -> game 2 starts
  Game 2 · «New players», the game rules from the remote (no reloading, a remote shooter): the arrows and OK aim and
    fire, a mouse click (the Magic Remote pointer) fires, a player removed from the menu, the evening's score, «Menu»

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="tir-hub-")
NAMES = T(["Аня", "Борис", "Вика"], ["Anna", "Ben", "Cara"])
CFG = {"rounds": 2, "secs": 60, "reload": True, "remote": False, "pad": False}
ENGINE = open(os.path.join(ROOT, "src", "engine.js"), encoding="utf-8").read()
POPS = """window.__pops = []; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
  if (n.classList && n.classList.contains('av-pop')) window.__pops.push(n.textContent); }))).observe(document.body, {childList: true, subtree: true});"""
BIGGEST = [0, ""]


def main():
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            run(pw)
    finally:
        stop_hub(hub)
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors on the TV or the phones")
    check(0 < BIGGEST[0] < 16 * 1024, "every message from the TV to the hub fits the hubs' 16 KB view limit", "%d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    print("    biggest message from the TV: %d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    sys.exit(summary())


def measure(page):
    def on_request(r):
        body = r.post_data_buffer
        if body and "/api/rooms/" in r.url and len(body) > BIGGEST[0]:
            BIGGEST[0], BIGGEST[1] = len(body), r.url.rsplit("/", 1)[-1]
    page.on("request", on_request)


SHOOT_JS = """(a) => new Promise(res => {
  /* a hand sweeping the crosshair onto the target: a few positions ~18 ms apart, each where the TV will judge the
     shot (the round time at the TV when it gets there, minus Tir.LAG), then the trigger */
  let k = 0;
  const step = () => {
    const judged = a.rt + (Date.now() - a.wall) + a.adj - Tir.LAG, q = a.tg ? Tir.pos(a.tg, judged) : {x: a.x, y: a.y};
    if (!q) { res('gone'); return; }
    window.__partyAim.moveTo(q.x + (a.dx || 0), q.y + (a.dy || 0));
    const A = window.__partyAim.ctl(), cool = A ? A.lastShot + A.fireMs + 15 - Date.now() : 0;
    if (++k < a.steps || cool > 0) { setTimeout(step, k < a.steps ? 18 : Math.min(18, Math.max(1, cool))); return; }   /* the phone's own limit between shots */
    const b = document.querySelector('#view .av-fire');
    if (!b) { res('nobutton'); return; }
    b.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    res('fired');
  };
  step();
})"""


class Phone:
    def __init__(self, browser, device, name):
        self.ctx = browser.new_context(**device)
        self.name = name
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + name)

    def join(self, code):
        self.page.goto("%s/?r=%s" % (HUB, code))
        self.page.add_script_tag(content=ENGINE)
        self.page.add_script_tag(content=POPS)
        self.page.fill("#name", self.name)
        self.page.tap("#go")

    def reload(self):
        self.page.reload()
        self.page.add_script_tag(content=ENGINE)
        self.page.add_script_tag(content=POPS)

    def ev(self, js, arg=None):
        return self.page.evaluate(js, arg)

    def kind(self):
        return self.ev("""() => { const v = document.querySelector('#view'); if (!v) return '';
          if (v.querySelector('.av-pad')) return 'aim'; if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; return 'other'; }""")

    def kicker(self):
        return self.ev("() => { const k = document.querySelector('#view .av-prompt .kicker') || document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def body(self):
        return self.ev("() => document.querySelector('#view').textContent")

    def wait_kind(self, k, timeout=8):
        return wait(lambda: self.kind() == k, timeout)

    def tap(self, pattern, timeout=8):
        rx = re.compile(pattern)
        sel = "#view .opts .btn, #view .av-acts .btn, #view .nextbox .btn, #view .hostbox .btn, #view .av-m, #view .av-b"
        if not wait(lambda: any(rx.search(b) for b in self.ev("(s) => Array.from(document.querySelectorAll(s)).filter(b => !b.disabled).map(b => b.textContent)", sel)), timeout):
            check(False, "phone %s: a button /%s/ is there" % (self.name, pattern))
            return False
        for attempt in range(4):
            try:
                self.page.locator(", ".join(s + ":not(:disabled)" for s in sel.split(", "))).filter(has_text=rx).first.tap(timeout=3000)
                self.page.wait_for_timeout(150)
                return True
            except Exception:
                self.page.wait_for_timeout(300)
        check(False, "phone %s: tapping /%s/" % (self.name, pattern))
        return False

    def trigger(self):
        self.page.locator("#view .av-fire").dispatch_event("pointerdown")

    def pos(self):
        return self.ev("() => { const A = window.__partyAim.ctl(); return A ? [A.x, A.y] : null; }")

    def moveto(self, x, y, steps=10):
        p0 = self.pos() or [500, 281]
        self.ev("""(a) => new Promise(res => { let k = 0; const go = () => { k++; window.__partyAim.moveTo(a.x0 + (a.x - a.x0) * k / a.n, a.y0 + (a.y - a.y0) * k / a.n);
          if (k < a.n) setTimeout(go, 20); else res(true); }; go(); })""", {"x0": p0[0], "y0": p0[1], "x": x, "y": y, "n": steps})


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("if (!localStorage.getItem('tv.tir.cfg')) localStorage.setItem('tv.tir.cfg', %s);" % json.dumps(json.dumps(CFG)))
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    URL = ("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB)
    state = {"tv": tv}

    def TVp():
        return state["tv"]

    def G():
        return TVp().evaluate("Tr.party.state()")

    def E():
        return TVp().evaluate("Tr.party.state().E")

    def pid(n):
        g = G()
        for k, p in g["players"].items():
            if p["name"] == n:
                return k
        return None

    def step():
        g = G()
        return g["step"]["k"] if g and g.get("step") else None

    def wait_step(k, timeout=12):
        ok = wait(lambda: step() == k, timeout)
        if not ok:
            print("    waiting for step %s, now %s" % (k, step()))
        return ok

    def stat(p):
        return E()["stat"][p]

    def tvshot(name, layout=True, pause=400):
        t = TVp()
        shot(t, name, pause)
        if layout:
            o, s = overflow(t), small_text(t)
            check(not o and not s, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], s[:3]))

    def tv_press_id(data_id):
        ok = goto_id(TVp(), data_id)
        check(ok, "TV: focus reaches [%s] by arrows" % data_id, fid(TVp()))
        TVp().keyboard.press("Enter")
        TVp().wait_for_timeout(250)

    def tvtext(sel):
        return TVp().evaluate("(s) => { const e = TV.current().root.querySelector(s); return e ? e.textContent : ''; }", sel)

    def pick(want="normal", life=900):
        """a target on screen now that lives a while longer: the slowest first"""
        return TVp().evaluate("""(a) => { const E = Tr.party.state().E, rt = Tr.party.roundTime();
          const ok = t => { const K = Tir.KIND[t.kind]; return a.want === 'pen' ? K.pen : (a.want === 'gold' ? K.gold : (!K.pen && !K.gold)); };
          const speed = t => t.p === 'shelf' ? 0 : (t.p === 'rail' || t.p === 'fly' ? t.v : Math.abs(t.vy - t.g * (rt - t.t0) / 1000) + t.vx);
          const live = E.targets.filter(t => !t.hit && ok(t) && t.t0 + 250 < rt && t.t1 > rt + a.life && (t.p !== 'shelf' || (Tir.pos(t, rt) || {}).sc === 1) &&
            (Tir.pos(t, rt + 200) || {}).x > 40 && (Tir.pos(t, rt + 200) || {}).x < 960 && (Tir.pos(t, rt + 200) || {}).y > 30 && (Tir.pos(t, rt + 200) || {}).y < 540);
          live.sort((x, y) => speed(x) - speed(y));
          return {tg: live[0] || null, rt: rt, wall: Date.now()}; }""", {"want": want, "life": life})

    def shoot(ph, p, want="normal", tries=30):
        """aim at a target of the kind and fire; returns the shot's result on the TV ('hit' / 'gold' / 'bad' / 'miss')"""
        for _ in range(tries):
            info = pick(want)
            if not info["tg"]:
                TVp().wait_for_timeout(300)
                continue
            before = stat(p)["shots"]
            info.update({"steps": 6, "adj": 8})
            r = ph.ev(SHOOT_JS, info)
            if r != "fired":
                continue
            if not wait(lambda: stat(p)["shots"] > before, 4):
                check(False, "phone %s: the shot reached the TV" % ph.name)
                return None
            return TVp().evaluate("(p) => Tr.party.state().last[p]", p)
        return None

    def empty_spot(t_ahead=300):
        return TVp().evaluate("""(ah) => { const E = Tr.party.state().E, rt = Tr.party.roundTime();
          for (let y = 60; y < 540; y += 40) for (let x = 60; x < 960; x += 40) {
            let free = true; for (let t = rt - 200; t < rt + ah + 600; t += 50) { if (Tir.hitAt(E.targets, x, y, t)) { free = false; break; } }
            if (free) return [x, y]; }
          return [5, 5]; }""", t_ahead)

    # ------------------------------------------------------------------ game 1: the lobby
    tv.goto(URL)
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    wait(lambda: re.search("Hub online|Хаб на связи", hubchip(tv)))
    tvshot("01-home")
    tv_press_id("play")
    check(wait(lambda: screen(tv) == "lobby"), "OK on Play opens the lobby")
    code = wait(lambda: G() and G().get("code"))
    check(code and len(code) == 4, "a room code", code)
    check(tv.evaluate("() => !!TV.current().root.querySelector('.tr-qr svg')"), "the lobby shows a QR code")
    phones = {}
    for n in NAMES:
        phones[n] = Phone(browser, iphone, n)
        phones[n].join(code)
        wait(lambda: n in [p["name"] for p in G()["players"].values()])
    check(wait(lambda: len(G()["players"]) == 3), "3 phones joined", len(G()["players"]))
    A, B, C = pid(NAMES[0]), pid(NAMES[1]), pid(NAMES[2])
    pa, pb, pc = phones[NAMES[0]], phones[NAMES[1]], phones[NAMES[2]]
    cols = [G()["colors"].get(x) for x in (A, B, C)]
    check(cols == [0, 1, 2], "each shooter gets a colour of their own: red, blue, green", cols)
    check(pa.wait_kind("aim") and re.search(T("красный", "red"), pa.kicker(), re.I), "the phone: a warm-up with the crosshair, «your colour: red»", pa.kicker())
    slots = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.tr-slot.is-in .tr-slot-name')).map(e => e.textContent)")
    check(slots == NAMES, "the TV: three shooters in their slots", slots)
    # the warm-up: the crosshair follows the phone, a shot flashes
    pa.moveto(250, 150)
    check(wait(lambda: tv.evaluate("(p) => { const t = Tr.party.track(p).at(Date.now()); return t && Math.abs(t.x - 250) < 2 && Math.abs(t.y - 150) < 2; }", A), 3),
          "the warm-up: the crosshair on the TV goes where the phone puts it")
    check(tv.evaluate("() => Tr.view.aims().length") == 3, "three crosshairs over the lobby")
    check(wait(lambda: tv.evaluate("() => Tr.view.inked()") > 0, 3), "the lobby's canvas draws them", tv.evaluate("() => Tr.view.inked()"))
    pa.trigger()
    check(wait(lambda: tv.evaluate("() => Tr.view.fx('muzzle')") > 0, 3), "a warm-up shot flashes on the TV")
    pc.tap(T("Только смотреть", "Just watch"))
    check(wait(lambda: G()["players"][C].get("watch")), "«Just watch»: the third phone becomes a spectator")
    check(pc.wait_kind("choice") and re.search(T("зритель", "spectator"), pc.kicker(), re.I), "the spectator's phone says so", pc.kicker())
    pb.page.screenshot(path=os.path.join(SHOTS, "p01-warmup.png"))
    pb.tap(T("Стать ведущим", "Become the host"))
    check(wait(lambda: tv.evaluate("() => Tr.party.role().id()") == B), "a phone becomes the host")
    check(wait(lambda: pb.kind() == "choice" and re.search(T("ведущий", "host"), pb.kicker(), re.I)), "the host's phone: the rules and «Start»", pb.kicker())
    pb.tap(T("Раунд: 60", "Round: 60"))
    check(wait(lambda: tv.evaluate("() => Tr.cfg.secs") == 45), "the host changes a rule from the phone (a round: 45 s)")
    pb.tap(T("Раунд: 45", "Round: 45"))
    check(wait(lambda: tv.evaluate("() => Tr.cfg.secs") == 60), "... and back to 60 s")
    tv.wait_for_timeout(500)
    tvshot("02-lobby")
    explore(tv, "lobby")
    pb.tap(T("Начать игру", "Start game"))
    check(wait(lambda: screen(tv) == "game" and step() == "intro"), "the host starts the game from the phone -> the intro of round 1")
    e = E()
    check(sorted(e["seats"]) == sorted([A, B]) and C not in e["seats"], "two seats, the spectator has none")
    scene = e["scenes"][0]
    check(re.search(re.escape(tv.evaluate("(s) => Tir.sceneName(s)", scene)), tvtext(".tr-card-title")), "the intro card names the scene", tvtext(".tr-card-title"))
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.tr-card-t').length") == 3, "the card shows what to shoot, the golden one and what not to shoot")

    # ------------------------------------------------------------------ the intro: the safety catch
    check(pa.wait_kind("aim") and wait(lambda: pa.ev("() => !!document.querySelector('.av-fire.is-safe')")), "the phones: the safety catch is on during the intro")
    pa.trigger()
    pa.moveto(500, 281, 4)
    tv.wait_for_timeout(300)
    check(stat(A)["shots"] == 0, "the trigger shoots nothing before the start")
    check(wait(lambda: abs(tv.evaluate("(p) => Tr.party.track(p).at(Date.now()).x", A) - 500) < 2, 3), "but the crosshair moves (find yours)")
    tvshot("03-intro")
    pa.page.screenshot(path=os.path.join(SHOTS, "p02-intro-safe.png"))
    check(fid(tv) == "next", "the remote's focus is on «Start now»")
    tv.keyboard.press("Enter")
    check(wait_step("round"), "«Start now» starts the round")
    check(wait(lambda: not pa.ev("() => !!document.querySelector('.av-fire.is-safe')")), "the safety catch comes off on the phones")
    tv.wait_for_timeout(1500)

    # ------------------------------------------------------------------ round 1: hits, a streak, a miss
    results = [shoot(pa, A) for _ in range(3)]
    check(results == ["hit", "hit", "hit"], "three hits in a row", results)
    s = stat(A)
    check(s["hits"] == 3 and s["streak"] == 3 and s["best"] == 3, "the TV counts them: 3 hits, a streak of 3", s)
    K1 = tv.evaluate("(s) => Tir.KIND[Tir.SCENE[s].normal].pts", scene)
    check(s["score"] == K1 * 4, "the third hit counts double: %d + %d + %d×2 = %d" % (K1, K1, K1, K1 * 4), s["score"])
    check(wait(lambda: len(pa.ev("() => window.__pops")) >= 3, 2) and re.search("×2", pa.ev("() => window.__pops")[-1]),
          "the phone flashes the points of each hit, the third with ×2", pa.ev("() => window.__pops"))
    check(re.search(T("Серия 3", "Streak 3"), pa.body()), "the phone's note: «Streak 3 · ×2»", pa.body()[:200])
    check(wait(lambda: tv.evaluate("() => Tr.view.dying()") >= 1, 2), "the TV: a hit target breaks / falls")
    check(tv.evaluate("() => Tr.view.inked()") > 0.002, "the gallery's canvas draws the targets and the crosshairs", tv.evaluate("() => [Tr.view.inked(), Tr.view.canvas()]"))
    score_txt = tv.evaluate("(p) => TV.current().root.querySelector('.tr-plate[data-pid=\"' + p + '\"] .tr-plate-score').textContent", A)
    check(score_txt.replace("\u2009", "") == str(K1 * 4), "the TV plate shows the score", score_txt)
    x, y = empty_spot()
    pb.ev(SHOOT_JS, {"tg": None, "x": x, "y": y, "rt": 0, "wall": 0, "adj": 0, "steps": 5})
    check(wait(lambda: stat(B)["shots"] == 1 and stat(B)["miss"] == 1, 4), "a shot at empty sky is a miss", stat(B))
    check(wait(lambda: tv.evaluate("() => Tr.view.fx('hole')") > 0, 2), "a miss leaves a bullet hole on the TV")
    check(wait(lambda: T("Мимо", "Miss") in pb.ev("() => window.__pops"), 2), "the phone says «Miss»", pb.ev("() => window.__pops"))
    # the crosshair on the TV follows the phone closely
    pb.moveto(700, 400, 12)
    near = lambda: (lambda q: abs(q["x"] - 700) < 2 and abs(q["y"] - 400) < 2)(tv.evaluate("(p) => Tr.party.track(p).at(Date.now())", B))
    wait(near, 2)
    tpos = tv.evaluate("(p) => Tr.party.track(p).at(Date.now())", B)
    check(near(), "the TV's crosshair of %s is where the phone put it" % NAMES[1], tpos)
    # a penalty target
    r = shoot(pb, B, "pen")
    check(r == "bad", "a penalty target (%s)" % tv.evaluate("(s) => Tir.SCENE[s].pen", scene), r)
    s = stat(B)
    check(s["pen"] == 1 and s["streak"] == 0 and s["score"] == 0, "it counts as a penalty, the score stays at zero (never below)", s)
    check(wait(lambda: tv.evaluate("() => Tr.view.fx('banner')") > 0, 2), "the TV: «Wrong one!»")
    # golden
    # the next golden target: wait for it to come on screen (every round has at least one)
    nxt = tv.evaluate("""() => { const E = Tr.party.state().E, rt = Tr.party.roundTime();
      const g = E.targets.filter(t => Tir.KIND[t.kind].gold && !t.hit && t.t1 > rt + 1500).sort((a, b) => a.t0 - b.t0)[0];
      return g ? Math.max(0, g.t0 - rt) : -1; }""")
    if nxt > 0:
        tv.wait_for_timeout(min(30000, nxt + 300))
    r = shoot(pa, A, "gold", tries=40)
    check(r == "gold", "the golden target", r)
    check(stat(A)["gold"] == 1, "counted as golden")
    tvshot("04-play", layout=False, pause=120)
    pa.page.screenshot(path=os.path.join(SHOTS, "p03-round.png"))
    # the clip: 6 rounds, then the trigger reloads
    shots = stat(A)["shots"]
    left = 6 - shots
    check(pa.ev("() => document.querySelectorAll('.av-ammo i.on').length") == left, "the phone shows the rounds left: %d" % left)
    for _ in range(left):
        x, y = empty_spot()
        pa.ev(SHOOT_JS, {"tg": None, "x": x, "y": y, "rt": 0, "wall": 0, "adj": 0, "steps": 3})
        pa.page.wait_for_timeout(170)
    check(wait(lambda: stat(A)["shots"] == 6, 3), "the clip is empty after 6 shots", stat(A)["shots"])
    check(wait(lambda: re.search(T("Пусто", "Empty"), pa.ev("() => document.querySelector('.av-fire').textContent"))), "the phone: «Empty! Reload»")
    check(tv.evaluate("(p) => TV.current().root.querySelectorAll('.tr-plate[data-pid=\"' + p + '\"] .tr-plate-ammo i.on').length", A) == 0, "the TV plate: an empty cylinder")
    pa.page.screenshot(path=os.path.join(SHOTS, "p04-empty.png"))
    pa.trigger()
    check(wait(lambda: tv.evaluate("(p) => !!(Tr.party.state().reloadAt[p])", A), 2), "the trigger on an empty clip reloads (the TV hears «reload»)")
    check(wait(lambda: tv.evaluate("(p) => TV.current().root.querySelectorAll('.tr-plate[data-pid=\"' + p + '\"] .tr-plate-ammo i.on').length", A) == 6, 3), "the cylinder is full again on the TV")
    check(wait(lambda: pa.ev("() => document.querySelectorAll('.av-ammo i.on').length") == 6, 2), "and on the phone")
    check(stat(A)["shots"] == 6, "reloading is not a shot")
    # the pause: phones locked, the round clock stops
    t0 = tv.evaluate("Tr.party.roundTime()")
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()") and G()["paused"]), "Back: the pause menu, the game paused")
    check(wait(lambda: pa.ev("() => !!document.querySelector('.av-lock')")), "the phones are locked («Paused on the TV»)")
    tv.wait_for_timeout(800)
    t1 = tv.evaluate("Tr.party.roundTime()")
    check(abs(t1 - t0) < 250, "the round clock stops while paused (%d ms -> %d ms)" % (t0, t1))
    tvshot("05-pause", layout=False)
    tv.keyboard.press("Escape")
    check(wait(lambda: not G()["paused"]), "Back again: the game goes on")
    check(wait(lambda: not pa.ev("() => !!document.querySelector('.av-lock')")), "the phones are unlocked")
    # a spectator's reaction
    pc.tap(T("Бах", "Bang"))
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.tr-react').length") >= 1, 3), "a spectator's reaction flies onto the TV")
    # a phone reload and a TV restart mid-round
    vid = pa.ev("() => window.__partyAim.ctl().id")
    pa.reload()
    check(pa.wait_kind("aim", 10) and pa.ev("() => window.__partyAim.ctl().id") == vid, "a reloaded phone gets its round back (the same aim view)")
    hits_before, targets_before = stat(A)["hits"], len(E()["targets"])
    rt_before = tv.evaluate("Tr.party.roundTime()")
    perf_post_check(tv, "tir", "1.1.0", NAMES)
    tv.close()
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    state["tv"] = tv
    tv.goto(URL)
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    check(re.search(T("Продолжить", "Continue"), tvtext("[data-id=play] .tv-tile-sub")), "after a TV restart the home screen offers to continue")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "game", 10), "... and OK goes straight back to the gallery")
    check(stat(A)["hits"] == hits_before and len(E()["targets"]) == targets_before and tv.evaluate("Tr.party.roundTime()") >= rt_before, "the same round: the targets, the hits and the clock go on")
    check(wait(lambda: pb.ev("() => window.__partyAim.ctl() && window.__partyAim.ctl().id") == tv.evaluate("(p) => (Tr.party.cur()[p] || {}).id", B), 8),
          "the restarted TV sends the phones their round again")
    r = shoot(pb, B)
    check(r == "hit", "shooting goes on after the restart", r)
    # to the end of the round
    tv.keyboard.press("Escape")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).filter(x => /Пропустить|Skip/.test(x.textContent))[0]; TV.focus(b); }")
    tv.keyboard.press("Enter")
    check(wait_step("rend"), "«Skip this round» -> the round's results")
    rows = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.tr-rrow:not(.tr-rrow--head)')).map(e => e.textContent)")
    check(len(rows) == 2 and NAMES[0] in rows[0], "the TV: the round's table, the best first", rows)
    check(pa.wait_kind("msg") and re.search(T("Лучший в раунде", "Best this round"), pa.kicker()), "the best shooter's phone: «Best this round!»", pa.kicker())
    check(pb.wait_kind("msg") and re.search(T("Всего", "Total"), pb.body()), "the other phone: its round and its total", pb.body())
    tvshot("06-round-over")
    pa.page.screenshot(path=os.path.join(SHOTS, "p05-round-over.png"))
    check(fid(tv) == "next", "the focus is on «Next»")
    tv.keyboard.press("Enter")
    check(wait_step("intro"), "«Next»: the intro of round 2")
    e = E()
    check(e["round"] == 1 and e["scenes"][1] != e["scenes"][0], "round 2 has another scene (%s)" % e["scenes"][1])
    tv.keyboard.press("Enter")
    check(wait_step("round"), "round 2 starts")
    tv.wait_for_timeout(1500)
    look = tv.evaluate("() => document.querySelector('.tr-back.is-on').className")
    check(e["scenes"][1] in look, "the backdrop changes with the scene", look)
    r = shoot(pa, A)
    check(r == "hit", "a hit in round 2", r)
    tvshot("07-round2", layout=False, pause=150)
    # end the game from the menu
    tv.keyboard.press("Escape")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).filter(x => /Закончить|End this/.test(x.textContent))[0]; TV.focus(b); }")
    tv.keyboard.press("Enter")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).filter(x => /^(Да|Yes)$/.test(x.textContent.trim()))[0]; TV.focus(b); }")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "final", 6), "«End this game» -> the final screen")
    pod = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.tr-pod:not(.is-empty) .tr-pod-name')).map(e => e.textContent)")
    check(NAMES[0] in pod and tv.evaluate("() => !!TV.current().root.querySelector('.tr-pod--1 .tr-pod-badge')"), "the podium: the winner on the top step with the sheriff's star", pod)
    check(re.search(NAMES[0], tvtext(".tr-final-title")), "«The best shot: %s»" % NAMES[0], tvtext(".tr-final-title"))
    frows = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.tr-frow:not(.tr-frow--head)')).map(e => Array.from(e.children).map(c => c.textContent))")
    check(len(frows) == 2 and frows[0][0] == NAMES[0] and frows[0][2].endswith("%") and re.search(r"\d\.\d\d", frows[0][4]), "the table: score, accuracy, streak, reaction, golden, penalties", frows)
    check(pa.wait_kind("msg") and re.search(T("Лучший стрелок", "Best shot"), pa.kicker()), "the winner's phone: «Best shot!»", pa.kicker())
    check(pb.wait_kind("msg") and re.search(T("точность", "accuracy"), pb.body()), "the other phone: its score, place and accuracy", pb.body())
    st = tv.evaluate("() => TV.store.get('stats', {})")
    check(st.get("games") == 1 and st.get("shots", 0) >= 9 and st.get("best", 0) > 0, "the TV's statistics: 1 game, the shots, the best score", st)
    tvshot("08-final")
    pa.page.screenshot(path=os.path.join(SHOTS, "p06-final.png"))
    explore(tv, "final")
    # «Play again» from the phones
    check(wait(lambda: pa.ev("() => !!document.querySelector('.nextbox')")), "the phones get the final's choices")
    pa.tap(T("Ещё партия", "Play again"))
    check(wait(lambda: screen(tv) == "game" and step() == "intro" and G()["games"] == 2, 6), "«Play again» from a phone (majority of 2 = 1): game 2 starts")
    check(sorted(E()["seats"]) == sorted([A, B]), "the same two shooters")

    # ------------------------------------------------------------------ game 2: new players, the remote shooter
    tv.keyboard.press("Escape")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).filter(x => /Закончить|End this/.test(x.textContent))[0]; TV.focus(b); }")
    tv.keyboard.press("Enter")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).filter(x => /^(Да|Yes)$/.test(x.textContent.trim()))[0]; TV.focus(b); }")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "final", 6), "game 2 ended at once")
    tv_press_id("lobby")
    check(wait(lambda: screen(tv) == "lobby"), "«New players» -> the lobby")
    tv.evaluate("() => Tr.party.role() && Tr.party.role().set(null)")
    tv_press_id("opts")
    check(wait(lambda: screen(tv) == "options"), "the game rules from the lobby")
    tv_press_id("reload")
    tv_press_id("remote")
    check(tv.evaluate("() => Tr.cfg.reload === false && Tr.cfg.remote === true"), "the remote: no reloading, a shooter on the remote")
    tv.keyboard.press("Escape")
    wait(lambda: screen(tv) == "lobby")
    tv.wait_for_timeout(300)
    slots = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.tr-slot.is-in .tr-slot-name')).map(e => e.textContent)")
    check(len(slots) == 3 and slots[2] == T("Пульт", "Remote"), "the lobby: two phones and the remote", slots)
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and step() == "intro"), "Start from the remote")
    check("tv" in E()["seats"] and len(E()["seats"]) == 3, "three seats: two phones and the remote", E()["seats"])
    check(wait(lambda: pa.wait_kind("aim") and pa.ev("() => !document.querySelector('.av-ammo')")), "no reloading: the phones show no cylinder")
    tv.keyboard.press("Enter")
    check(wait_step("round"), "OK on «Start now»")
    tv.wait_for_timeout(1200)
    hints = tv.evaluate("() => TV.current().root.querySelector('.tr-hints').textContent")
    check(re.search(T("огонь", "fire"), hints), "the TV hints: OK — fire", hints)
    # the arrows move the remote's crosshair, OK fires
    x0 = tv.evaluate("() => Tr.party.remote.tx")
    for _ in range(6):
        tv.keyboard.press("ArrowRight")
    tv.wait_for_timeout(200)
    x1 = tv.evaluate("() => Tr.party.remote.tx")
    check(x1 > x0 + 60, "the arrows move the remote's crosshair (%d -> %d)" % (x0, x1))
    tv.keyboard.press("Enter")
    check(wait(lambda: stat("tv")["shots"] == 1, 2), "OK fires for the remote shooter", stat("tv"))
    # the Magic Remote pointer: a click on a target
    hit = False
    for _ in range(25):
        info = pick("normal", 700)
        if not info["tg"]:
            tv.wait_for_timeout(300)
            continue
        q = tv.evaluate("(a) => Tir.pos(a.tg, Tr.party.roundTime() + 40 - Tir.LAG)", info)
        if not q:
            continue
        before = stat("tv")["hits"]
        tv.mouse.move(q["x"] * 1.92, q["y"] * 1.92)
        tv.mouse.click(q["x"] * 1.92, q["y"] * 1.92)
        if wait(lambda: stat("tv")["hits"] > before, 1):
            hit = True
            break
    check(hit, "a pointer click on a target hits it for the remote shooter", stat("tv"))
    tvshot("09-remote", layout=False, pause=150)
    # remove a player from the menu
    tv.keyboard.press("Escape")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).filter(x => /Исключить|Remove/.test(x.textContent))[0]; TV.focus(b); }")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "kick"), "the kick screen")
    names = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.tr-pchip-name')).map(e => e.textContent)")
    i = names.index(NAMES[1]) if NAMES[1] in names else 1
    goto_id(tv, "k-%d" % i); tv.keyboard.press("Enter")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).filter(x => /Исключить|Remove/.test(x.textContent))[0]; TV.focus(b); }")
    tv.keyboard.press("Enter")
    check(wait(lambda: B not in E()["seats"] and screen(tv) == "game"), "%s is removed; the game goes on" % NAMES[1], E()["seats"])
    check(wait(lambda: pb.ev("() => !document.getElementById('join').hidden")), "the removed phone goes back to the join screen")
    check(wait(lambda: not G()["paused"], 3), "the game is not paused after the kick")
    r = shoot(pa, A)
    check(r == "hit", "the others shoot on", r)
    tv.keyboard.press("Escape")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).filter(x => /Закончить|End this/.test(x.textContent))[0]; TV.focus(b); }")
    tv.keyboard.press("Enter")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).filter(x => /^(Да|Yes)$/.test(x.textContent.trim()))[0]; TV.focus(b); }")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "final", 6), "the final of game 3")
    tot = G()["tot"]
    check(tot[A]["games"] == 3 and tot[A]["wins"] >= 1, "the evening: %s played 3 games" % NAMES[0], tot.get(A))
    check(tv.evaluate("() => !!TV.current().root.querySelector('.tr-evening')"), "the final shows the evening's score")
    tvshot("10-final-evening")
    tv_press_id("menu")
    check(wait(lambda: screen(tv) == "home"), "«Menu» -> home")
    check(wait(lambda: re.search(T("завершена", "over"), pa.ev("() => document.getElementById('join').hidden ? '' : document.getElementById('notice').textContent")), 6),
          "the phones: the game is over", pa.ev("() => document.body.innerText.slice(0, 300)"))
    check(tv.evaluate("() => TV.store.get('party', null)") is None, "the room is closed and forgotten")
    browser.close()


if __name__ == "__main__":
    main()
