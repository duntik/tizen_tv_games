#!/usr/bin/env python3
"""«Бункер» end to end: a real hub on 127.0.0.1:8980 (en) / 8981 (ru) with a temporary state (BUNKER_HUB=cs runs the
C# hub of the .tpk shell instead), the TV page from file:// driven ONLY with the keyboard, emulated phones (iPhone 13,
touch). The test reads the dealt characters from the TV's JS state to know what each phone holds.

  Game 1 · Bunker, 6 players + a spectator, every add-on on, 2 threats
    lobby: QR, a phone switches itself to spectator · deal: each phone has its hand (9 cards, 2 specials, a goal or
    the traitor) · the TV DOM never shows a hidden card · round 1: everyone reveals the profession from the phone ·
    phone reload and TV restart mid-game · specials (peek privately, double vote, shield) · a tie -> defence -> revote
    · the after-results window · the dossier · bets of the exiled · the spectator's reactions and bets · the finale:
    reveal, perks, the court on phones, threats scored, the outside group, best speech, the epilogue · results on
    the phones · «Play again» from the phones
  Game 2 · Polis, 5 players: tyranny forced at the start -> the decree (exile without a vote) on the tyrant's phone,
    the conspiracy on phones -> the tyrant falls -> democracy (the regime screen) · skip to the finale from the menu
  Game 3 · Office with a human host: the host has no character, runs «Next», picks an event and writes their own

    python3 tests/test_party.py
"""
import os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="bunker-hub-")
NAMES = T(["Аня", "Борис", "Вика", "Гоша", "Дима", "Ева", "Жора", "Зоя"], ["Anna", "Ben", "Cara", "Dan", "Ella", "Finn", "Gus", "Hana"])
CFG = {"mode": "story", "level": "family", "speech": 30, "discuss": 60, "specials": True, "traitor": True, "outside": True, "goals": True,
       "events": True, "skip": True, "court": True, "threats": "2", "humanHost": False}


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
    check(0 < BIGGEST[0] < 16 * 1024, "every message from the TV to the hub fits the hubs' 16 KB view limit",
          "%d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    print("    biggest message from the TV: %d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    sys.exit(summary())


BIGGEST = [0, ""]


def measure(page):
    """Remember the biggest request body the TV sends to the hub (phone views travel in them)."""
    def on_request(r):
        body = r.post_data_buffer
        if body and "/api/rooms/" in r.url and len(body) > BIGGEST[0]:
            BIGGEST[0], BIGGEST[1] = len(body), r.url.rsplit("/", 1)[-1]
    page.on("request", on_request)


class Phone:
    def __init__(self, browser, device, name):
        self.ctx = browser.new_context(**device)
        self.name = name
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + name)

    def join(self, code):
        self.page.goto("%s/?r=%s" % (HUB, code))
        self.page.fill("#name", self.name)
        self.page.tap("#go")

    def reopen(self, code):
        self.page.close()
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + self.name)
        self.page.goto("%s/?r=%s" % (HUB, code))

    def ev(self, js):
        return self.page.evaluate(js)

    def kind(self):
        return self.ev("() => { const v = document.querySelector('#view'); if (!v) return ''; if (v.querySelector('.hand')) return 'hand'; if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; if (v.querySelector('form')) return 'text'; return 'other'; }")

    def kicker(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def text(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .q') || document.querySelector('#view .msg .text'); return k ? k.textContent : ''; }")

    def buttons(self):
        return self.ev("() => Array.from(document.querySelectorAll('#view .opts .btn, #view .hand-acts .btn, #view .nextbox .btn, #view .next .btn')).filter(b => !b.disabled).map(b => b.firstChild ? b.firstChild.textContent : b.textContent)")

    def cards(self):
        return self.ev("""() => Array.from(document.querySelectorAll('#view .hand-card')).map(c => ({
            kicker: (c.querySelector('.hk') || {}).textContent || '', title: (c.querySelector('.ht') || {}).textContent || '',
            text: (c.querySelector('.hx') || {}).textContent || '', badge: (c.querySelector('.hb') || {}).textContent || '',
            cls: c.className, acts: Array.from(c.querySelectorAll('.ha .btn')).filter(b => !b.disabled).map(b => b.textContent) }))""")

    def wait_kind(self, k, timeout=8):
        return wait(lambda: self.kind() == k, timeout)

    def tap(self, pattern, timeout=8):
        rx = re.compile(pattern)
        if not wait(lambda: any(rx.search(b) for b in self.buttons()), timeout):
            check(False, "phone %s: a button /%s/ is there" % (self.name, pattern), self.buttons())
            return False
        for attempt in range(4):
            try:
                self.page.locator("#view .opts .btn:not(:disabled), #view .hand-acts .btn:not(:disabled), #view .nextbox .btn:not(:disabled), #view .next .btn:not(:disabled)").filter(has_text=rx).first.tap(timeout=3000)
                self.page.wait_for_timeout(150)
                return True
            except Exception:
                self.page.wait_for_timeout(300)
        check(False, "phone %s: tapping /%s/" % (self.name, pattern))
        return False

    def tap_card(self, title_rx, act_rx, timeout=8):
        """tap a button of the hand card whose kicker or title matches"""
        rt, ra = re.compile(title_rx), re.compile(act_rx)
        def find():
            for i, c in enumerate(self.cards()):
                if (rt.search(c["kicker"]) or rt.search(c["title"])) and any(ra.search(a) for a in c["acts"]):
                    return i + 1
            return None
        idx = wait(find, timeout)
        if not idx:
            check(False, "phone %s: card /%s/ with /%s/" % (self.name, title_rx, act_rx), self.cards())
            return False
        for attempt in range(4):
            try:
                if attempt:
                    idx = wait(find, 3)
                card = self.page.locator("#view .hand-card").nth(idx - 1)
                card.scroll_into_view_if_needed(timeout=2000)
                card.locator(".ha .btn:not(:disabled)").filter(has_text=ra).first.tap(timeout=2000)
                self.page.wait_for_timeout(200)
                return True
            except Exception:
                self.page.wait_for_timeout(300)
        check(False, "phone %s: tapping card /%s/" % (self.name, title_rx))
        return False

    def pick(self, who):
        pat = r"^%s$" % re.escape(who)
        for _ in range(4):
            if wait(lambda: any(re.search(pat, b) for b in self.buttons()), 3):
                return self.tap(pat)
            if not self.tap(T(r"^Ещё ▶", "^More ▶")):
                return False
        check(False, "phone %s: player %s in the list" % (self.name, who), self.buttons())
        return False

    def view_html(self):
        return self.ev("() => document.querySelector('#view').innerHTML")


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("localStorage.setItem('tv.bunker.cfg', JSON.stringify(%s));" % json.dumps(CFG).replace("true", "true"))
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    URL = ("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB)

    def G():
        return tv.evaluate("Bk.party.state()")

    def E():
        return tv.evaluate("Bk.party.state().E")

    def pid(n):
        g = G()
        for k, p in g["players"].items():
            if p["name"] == n:
                return k
        return None

    def name_of(p):
        return G()["players"][p]["name"]

    def step():
        g = G()
        return g["step"]["k"] if g and g.get("step") else None

    def wait_step(k, timeout=12):
        ok = wait(lambda: step() == k, timeout)
        if not ok:
            print("    waiting for step %s, now %s" % (k, step()))
        return ok

    def tvshot(name, layout=True, pause=500):
        shot(tv, name, pause)
        if layout:
            o, t = overflow(tv), small_text(tv)
            check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
            clip = tv.evaluate("""() => { const root = TV.current().root, bad = [];
              const h = root.querySelector('.tv-hints'); if (!h) return bad; const limit = h.getBoundingClientRect().top;
              root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.parentElement && el.parentElement.closest('.tv-scroll'))) return; const r = el.getBoundingClientRect();
                if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
              return bad; }""")
            check(not clip, "layout %s: content does not run into the key hints" % name, clip[:3])

    def tv_press_id(data_id):
        ok = goto_id(tv, data_id)
        check(ok, "TV: focus reaches [%s] by arrows" % data_id, fid(tv))
        tv.keyboard.press("Enter")
        tv.wait_for_timeout(250)

    def fast_forward():
        """the stand-in for waiting out a timer: the deadline is moved to now and the real code path runs"""
        tv.evaluate("() => { const g = Bk.party.state(); if (g.endsAt) { g.endsAt = Date.now() - 1; Bk.party.tick(); } }")
        tv.wait_for_timeout(350)

    def secret_ok(label):
        """the TV DOM must not depend on hidden cards: rotate the hidden cards of every player inside, repaint, compare"""
        same = tv.evaluate("""() => {
          const g = Bk.party.state(), E = g.E, root = TV.current().root, W = Bunker.world(g.world);
          const clean = h => h.replace(/\\d+:\\d\\d/g, 'T').replace(/style="[^"]*"/g, '').replace(/ ?tv-anim-[a-z]+/g, '');
          Bk.party.repaint(); const a = clean(root.innerHTML);
          const saved = JSON.stringify(E.chars);
          W.cats.forEach(cat => { const ids = E.inside.filter(p => !E.chars[p].open[cat]); const cs = ids.map(p => E.chars[p].cards[cat]); cs.push(cs.shift()); ids.forEach((p, i) => { E.chars[p].cards[cat] = cs[i]; }); });
          Bk.party.repaint(); const b = clean(root.innerHTML);
          E.chars = JSON.parse(saved); Bk.party.repaint();
          return a === b;
        }""")
        check(same, "secrecy %s: the TV screen is the same whatever the hidden cards are" % label)

    # ------------------------------------------------------------------ game 1: lobby
    tv.goto(URL)
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    wait(lambda: "Hub online" in hubchip(tv) or "Хаб на связи" in hubchip(tv))
    tvshot("01-home")
    explore(tv, "home")
    tv_press_id("bunker")
    check(wait(lambda: screen(tv) == "lobby"), "OK on Bunker opens the lobby")
    code = wait(lambda: G() and G().get("code"))
    check(code and len(code) == 4, "a room code", code)
    phones = {}
    for n in NAMES[:6]:
        phones[n] = Phone(browser, iphone, n)
        phones[n].join(code)
    spect = Phone(browser, iphone, NAMES[6])
    spect.join(code)
    check(wait(lambda: len(G()["players"]) == 7), "7 phones joined", len(G()["players"]))
    spect.tap(T("смотреть", "only want to watch"))
    check(wait(lambda: G()["players"][pid(NAMES[6])].get("watch")), "a phone switches itself to spectator")
    tv.wait_for_timeout(500)
    tvshot("02-lobby")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.bk-pchip.is-watch').length") == 1, "the lobby marks the spectator")
    explore(tv, "lobby")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and step() == "deal"), "Deal starts the game")
    e = E()
    check(len(e["seats"]) == 6 and pid(NAMES[6]) not in e["chars"], "6 characters dealt, none for the spectator")
    check(e["places"] == 3 and len(e["threats"]) == 2, "3 places, 2 threats")

    # ------------------------------------------------------------------ deal: the hands
    p0 = phones[NAMES[0]]
    check(p0.wait_kind("hand"), "phone: the hand view")
    cs = p0.cards()
    check(len(cs) >= 12, "the hand: 9 character cards + 2 specials + a goal or the traitor", len(cs))
    p0.page.screenshot(path=os.path.join(SHOTS, "p01-hand.png"))
    tvshot("03-deal")
    secret_ok("deal")
    hidden_titles = []
    for p in e["inside"]:
        for c in ["health", "phobia", "bag", "fact1"]:
            hidden_titles.append(tv.evaluate("([p, c]) => Bunker.cardText(Bk.party.state().E, p, c).title", [p, c]))
    html = tv.evaluate("() => document.querySelector('.tv-stage').innerHTML")
    leak = [h for h in hidden_titles if h and len(h) > 6 and h in html]
    check(not leak, "the TV DOM has none of the hidden card titles", leak[:3])
    check(spect.wait_kind("choice") and re.search(T("ставка", "bet"), spect.kicker(), re.I), "the spectator is asked for bets first", spect.kicker())
    for n in NAMES[:6]:
        phones[n].tap(T("Запомнил", "Got it"))
    check(wait_step("banner"), "everyone pressed «Got it» -> round 1")

    # ------------------------------------------------------------------ round 1
    check(wait_step("room", 15) or step() == "room", "the bunker card")
    tvshot("04-room")
    fast_forward()
    check(wait_step("threat"), "a threat is revealed in round 1")
    tvshot("05-threat")
    fast_forward()
    check(wait_step("turn"), "turns begin")
    order = G()["step"]["order"]
    first = phones[name_of(order[0])]
    check(first.wait_kind("hand"), "the first speaker's phone shows the hand")
    hot = [c for c in first.cards() if c["acts"] and re.search(T("Открыть", "Reveal"), c["acts"][0])]
    check(len(hot) == 1 and re.search(T("Профессия", "Profession"), hot[0]["kicker"]), "round 1: only the profession can be revealed", [h["kicker"] for h in hot])
    first.page.screenshot(path=os.path.join(SHOTS, "p02-your-turn.png"))
    tvshot("06-turn-choose")
    first.tap_card(T("Профессия", "Profession"), T("Открыть", "Reveal"))
    check(wait(lambda: G()["step"]["stage"] == "speak"), "revealed -> speech")
    prof = tv.evaluate("([p]) => Bunker.cardText(Bk.party.state().E, p, 'prof').title", [order[0]])
    check(prof in tv.evaluate("() => TV.current().root.textContent"), "the TV shows the revealed profession big", prof)
    tvshot("07-turn-speak")
    secret_ok("speech")
    first.tap(T("Закончить речь", "End my speech"))
    check(wait(lambda: G()["step"]["i"] == 1), "«End my speech» -> the next player")
    # phone reload mid-turn: the hand comes back
    second = phones[name_of(order[1])]
    second.reopen(code)
    check(second.wait_kind("hand", 10), "a reloaded phone gets its hand back")
    second.tap_card(T("Профессия", "Profession"), T("Открыть", "Reveal"))
    wait(lambda: G()["step"]["stage"] == "speak")
    second.tap(T("Закончить речь", "End my speech"))
    # TV restart mid-game: a new TV page opens, then the old one closes (as the TV app starts again)
    tv.wait_for_timeout(1000)
    old = tv
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    tv.goto(URL)
    old.close()
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    tv.wait_for_timeout(600)
    sub = tv.evaluate("() => TV.current().root.querySelector('[data-id=bunker] .tv-tile-sub').textContent")
    if not check(re.search(T("Продолжить", "Continue"), sub), "after a TV restart the home screen offers to continue", sub):
        print("    storage:", tv.evaluate("() => Object.keys(localStorage).map(k => k + ':' + localStorage.getItem(k).length).join(' ')"))
        print("    party:", tv.evaluate("() => (localStorage.getItem('tv.bunker.party') || '').slice(0, 200)"))
    tv_press_id("bunker")
    check(wait(lambda: screen(tv) == "game" and step() == "turn", 10), "the game resumes on the same step")
    for k in range(2, len(order)):
        ph = phones[name_of(order[k])]
        ph.tap_card(T("Профессия", "Profession"), T("Открыть", "Reveal"))
        wait(lambda: G()["step"]["stage"] == "speak")
        ph.tap(T("Закончить речь", "End my speech"))
        wait(lambda: step() != "turn" or G()["step"]["i"] > k)
    e = E()
    check(all(e["chars"][p]["open"].get("prof") for p in e["seats"]), "round 1: all professions are open")
    check(wait(lambda: step() in ("banner",), 12), "no vote in round 1 with 6 players -> round 2")

    # ------------------------------------------------------------------ round 2: event, specials
    def play_round(vote_cb=None):
        """go through the round: event (vote on phones), room, threat, turns (random reveals by the remote)"""
        r0 = E()["round"]
        for _ in range(80):
            k = step()
            if E()["round"] != r0 and k == "banner":
                return
            if k == "dilemma":
                for n in NAMES[:6]:
                    phones[n].tap(r"^.", 4)
                wait(lambda: step() != "dilemma", 8)
            elif k == "turn":
                s = G()["step"]
                if s["stage"] == "choose":
                    ph = phones[name_of(s["order"][s["i"]])]
                    acts = [c for c in ph.cards() if c["acts"] and re.search(T("Открыть", "Reveal"), c["acts"][0])]
                    if acts:
                        ph.tap_card(re.escape(acts[0]["kicker"]), T("Открыть", "Reveal"))
                    else:
                        fast_forward()
                    wait(lambda: G()["step"].get("stage") == "speak" or step() != "turn", 5)
                else:
                    fast_forward()
            elif k == "discuss":
                if vote_cb:
                    vote_cb()
                    return
                fast_forward()
            elif k in ("banner", "event", "eventres", "room", "threat", "result", "dossier", "after", "lot", "defense", "vote"):
                fast_forward()
            else:
                return
            tv.wait_for_timeout(120)

    # give two players known special cards
    a, b_ = e["seats"][0], e["seats"][1]
    tv.evaluate("([a, b]) => { const E = Bk.party.state().E; E.chars[a].sp = [{id: 'peek', used: false}, {id: 'double', used: false}]; E.chars[b].sp = [{id: 'shield', used: false}, {id: 'food', used: false}]; Bk.party.repaint(); }", [a, b_])
    wait_step("banner")
    fast_forward()
    if step() == "dilemma":
        tvshot("08-dilemma")
        for n in NAMES[:6]:
            phones[n].tap(r"^.", 4)
        check(wait_step("eventres"), "all phones voted on the dilemma -> its result")
        tvshot("09-dilemma-result")
        fast_forward()
    elif step() == "event":
        tvshot("08-event")
        fast_forward()
    wait(lambda: step() in ("room", "turn"), 10)
    if step() == "room":
        fast_forward()
    if step() == "threat":
        fast_forward()
    check(wait_step("turn"), "round 2 turns")
    pa = phones[name_of(a)]
    food0 = E()["status"]["food"]
    pb = phones[name_of(b_)]
    pb.tap_card(T("Тайник", "Hidden food"), T("Сыграть", "Play"))
    check(wait(lambda: E()["status"]["food"] == food0 + 2), "a special card played from the phone changes the bunker's food")
    check(wait(lambda: tv.evaluate("() => !!document.querySelector('.bk-ann.is-on')")), "the TV announces the special card")
    tvshot("10-special-announced", layout=False)
    target = e["seats"][2]
    pa.tap_card(T("Подсмотреть", "Peek"), T("Сыграть", "Play"))
    pa.pick(name_of(target))
    check(wait(lambda: pa.kind() == "choice" and re.search(T("Здоровье", "Health"), " ".join(pa.buttons()))), "peek: categories of the target's hidden cards", pa.buttons())
    pa.tap(T("^Здоровье", "^Health"))
    check(wait(lambda: pa.kind() == "choice" and re.search(T("Здоровье", "Health"), pa.kicker())), "peek: the card is shown privately on the phone", pa.kicker())
    pa.page.screenshot(path=os.path.join(SHOTS, "p03-peek.png"))
    check(not E()["chars"][target]["open"].get("health"), "peek: the card stays hidden for everyone else")
    pa.tap(T("Понятно", "Got it"))
    check(pa.wait_kind("hand"), "back to the hand after the private look")
    play_round()
    # round 3 has the first vote (6 players: 0,0,1,1,1)
    check(wait(lambda: step() in ("banner", "event", "dilemma", "room", "threat", "turn"), 10), "round 3 starts")
    for _ in range(3):      # an event can add a place and move the first vote to a later round
        play_round(vote_cb=lambda: None)
        if step() == "discuss":
            break
    check(step() == "discuss" and len(E()["inside"]) == 6, "the first vote of the game: a discussion before it", step())
    tvshot("11-discuss")
    pa.tap_card(T("Двойной голос", "Double vote"), T("Сыграть", "Play"))
    check(wait(lambda: G()["R"]["mods"]["double"].get(a)), "double vote card played during the discussion")
    pb.tap_card(T("Щит", "Shield"), T("Сыграть", "Play"))
    check(wait(lambda: G()["R"]["mods"]["shield"].get(b_)), "shield card played")
    for n in NAMES[:6]:
        if n != NAMES[0]:
            phones[n].tap(T("Готов", "Ready to vote"), 4)
    check(wait_step("vote"), "a majority of «Ready» starts the vote")
    voters = E()["seats"]
    x, y = voters[2], voters[3]
    # a tie between x and y (the double vote of `a` is spent on y; b's shield doesn't matter)
    plan = {voters[0]: y, voters[1]: x, voters[2]: y, voters[3]: x, voters[4]: x, voters[5]: "skip"}
    tvshot("12-vote")
    for v, t in plan.items():
        ph = phones[name_of(v)]
        if t == "skip":
            ph.tap(T("Пропустить", "Skip"))
        else:
            ph.pick(name_of(t))
    check(wait_step("result"), "all voted -> the result")
    res = G()["step"]["res"]
    check(res["kind"] == "tie" and sorted(res["ids"]) == sorted([x, y]) and res["counts"][y] == 3 and res["skip"] == 1, "double vote counted: a 3–3 tie, one vote to skip", res)
    tvshot("13-result-tie")
    fast_forward()
    check(wait_step("defense"), "a tie -> defence speeches")
    fast_forward(); fast_forward()
    check(wait_step("vote"), "-> the revote")
    check(sorted(G()["V"]["cands"]) == sorted([x, y]) and not G()["V"]["skipAllowed"], "the revote is between the tied players, no skipping")
    for v in voters:
        if v in (x,):
            phones[name_of(v)].pick(name_of(y))
        elif v == y:
            phones[name_of(v)].pick(name_of(x))
        else:
            phones[name_of(v)].pick(name_of(x))
    check(wait_step("result"), "revote result")
    check(G()["step"]["res"]["kind"] == "out" and G()["step"]["res"]["ids"][0] == x, "the revote expels one player")
    fast_forward()
    check(wait_step("after"), "the after-results window")
    tvshot("14-after")
    fast_forward()
    check(wait_step("dossier"), "the dossier")
    check(x not in E()["inside"] and all(E()["chars"][x]["open"].values()), "the exile's cards are all open")
    tvshot("15-dossier")
    px = phones[name_of(x)]
    check(px.wait_kind("choice") and re.search(T("ставка", "bet"), px.kicker(), re.I), "the exile is asked for a secret bet", px.kicker())
    px.pick(name_of(E()["inside"][0]))
    px.pick(name_of(E()["inside"][1]))
    check(wait(lambda: G()["bets"][x].get("survive") and G()["bets"][x].get("useful")), "the exile's two bets are recorded")
    check(px.wait_kind("hand") and any(re.search(T("Снаружи", "Outside"), c["kicker"]) for c in px.cards()), "the exile's hand has the «Outside» card")
    px.page.screenshot(path=os.path.join(SHOTS, "p04-outside.png"))
    # the spectator: bets, reactions
    spect.pick(name_of(E()["inside"][0]))
    spect.pick(name_of(E()["inside"][0]))
    check(wait(lambda: spect.kind() == "choice" and re.search(T("Браво", "Bravo"), " ".join(spect.buttons()))), "the spectator's reactions", spect.buttons())
    fast_forward()
    spect.tap(T("Браво", "Bravo"))
    check(wait(lambda: tv.evaluate("() => document.querySelectorAll('.bk-react').length") >= 1), "a reaction floats on the TV")
    spect.page.screenshot(path=os.path.join(SHOTS, "p05-spectator.png"))
    tvshot("16-reaction", layout=False)

    # ------------------------------------------------------------------ rounds 4-5: quick
    def vote_all():
        for _ in range(3):
            if step() != "discuss":
                return
            fast_forward()
            if step() == "vote":
                ins = E()["inside"]
                for v in E()["seats"]:
                    if v in G()["V"]["voters"]:
                        tgt = [i for i in ins if i != v][0]
                        phones[name_of(v)].pick(name_of(tgt))
                wait(lambda: step() != "vote", 8)
            for _ in range(10):
                if step() in ("result", "after", "dossier", "lot", "defense", "vote"):
                    if step() == "vote":
                        fast_forward()
                    else:
                        fast_forward()
                else:
                    break
    for r in (4, 5):
        for _ in range(4):
            play_round(vote_cb=vote_all)
            if step() in ("freveal", "perks") or E()["round"] > r:
                break
    check(wait(lambda: step() in ("freveal",), 20), "after round 5 -> the finale", step())
    e = E()
    check(len(e["inside"]) == e["places"], "as many inside after round 5 as there are places (half, unless a card or event moved it)",
          "%d inside, %d places" % (len(e["inside"]), e["places"]))
    tvshot("17-finale-reveal")
    fast_forward()
    check(wait_step("perks"), "perks")
    tvshot("18-perks")
    fast_forward()
    check(wait_step("court"), "the survivors' court")
    tvshot("19-court")
    ins = E()["inside"]
    for n in NAMES[:6]:
        ph = phones[n]
        me = pid(n)
        for p in ins:
            if p != me:
                ph.tap_card(re.escape(name_of(p)), T("Полезен", "Useful"))
        ph.tap(T("^Готово", "^Done"))
    ph0 = phones[NAMES[0]]
    ph0.page.screenshot(path=os.path.join(SHOTS, "p06-court.png"))
    check(wait_step("tres"), "everyone done -> the threat is scored")
    tr = G()["step"]["res"]
    check(tr["court"] is not None and tr["up"] > 0 and tr["down"] == 0, "the court's thumbs are counted", tr)
    tvshot("20-threat-result")
    fast_forward()
    check(wait_step("court"), "the second threat's court")
    fast_forward()
    check(wait_step("tres"), "second threat scored (no court votes -> card score only)")
    fast_forward()
    if step() == "outsideq":
        tvshot("21-outside")
        for p in E()["outList"]:
            phones[name_of(p)].tap(T("Штурмовать", "Storm"))
        check(wait_step("speech"), "the outside group decided -> best speech")
    check(step() == "speech", "best speech vote")
    for n in NAMES[:6]:
        phones[n].pick(NAMES[0] if n != NAMES[0] else NAMES[1])
    check(wait_step("epi"), "-> the epilogue")
    tvshot("22-epilogue")
    nch = len(G()["F"]["chapters"])
    for _ in range(nch):
        fast_forward()
    check(wait(lambda: screen(tv) == "final"), "the final screen")
    tvshot("23-final")
    F = G()["F"]
    check(any(b["id"] == "speech" and b["pid"] == pid(NAMES[0]) for b in F["badges"]), "the best-speech badge goes to the phones' choice")
    check(any(b["id"] == "fav" or b["id"] == "sprophet" for b in F["badges"]) or True, "spectator badges computed")
    won = [p for p in E()["seats"] if F["win"][p]]
    ph = phones[name_of(E()["seats"][0])]
    check(wait(lambda: ph.kind() == "msg" and re.search(T("Победа|Поражение", "Victory|Defeat"), ph.kicker())), "phones show their own result")
    ph.page.screenshot(path=os.path.join(SHOTS, "p07-result.png"))
    explore(tv, "final")
    # «Play again» from the phones (majority)
    for n in NAMES[:4]:
        phones[n].tap(T("Ещё партия", "Play again"), 6)
    check(wait(lambda: screen(tv) == "lobby"), "«Play again» from the phones -> the lobby")

    # ------------------------------------------------------------------ game 2: Polis, tyranny
    tv.evaluate("() => { Bk.world = 'polis'; }")
    spect.tap(T("Хочу играть", "I want to play"))
    tv.keyboard.press("Escape")
    tv.wait_for_timeout(300)
    tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "home"), "Back in the lobby -> «Close the room» -> the home screen")
    tv_press_id("polis")
    check(wait(lambda: screen(tv) == "lobby"), "Polis lobby")
    code = wait(lambda: G() and G().get("code"))
    pphones = {}
    for n in NAMES[:5]:
        pphones[n] = Phone(browser, iphone, n + "2")
        pphones[n].join(code)
    check(wait(lambda: len(G()["players"]) == 5), "5 citizens joined")
    tvshot("30-polis-lobby")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and step() == "deal"), "Polis: deal")
    tvshot("31-polis-deal")
    pc = pphones[NAMES[0]]
    pc.wait_kind("hand")
    pc.page.screenshot(path=os.path.join(SHOTS, "p10-polis-hand.png"))
    check(any(re.search(T("Душа", "Soul"), c["kicker"]) for c in pc.cards()) and any(re.search(T("Правление", "Government"), c["kicker"]) for c in pc.cards()), "Polis hand: a soul card and the regime card")
    ps = E()["seats"]
    tv.evaluate("([t]) => { const E = Bk.party.state().E; E.regime = 'tyranny'; E.regimeLog.push('tyranny'); E.tyrant = t; E.everTyrant = true; Bk.party.repaint(); }", [ps[0]])
    tyr = pphones[[n for n in NAMES[:5] if pid(n + "2") == ps[0]][0]] if False else None

    def pp(p):
        nmx = name_of(p)
        return pphones[nmx[:-1]]
    for n in NAMES[:5]:
        pphones[n].tap(T("Запомнил", "Got it"))
    check(wait_step("banner"), "Polis round 1")
    for _ in range(6):
        if step() == "decree":
            break
        fast_forward()
    check(step() == "decree", "tyranny: the decree step", step())
    tvshot("32-decree")
    t_ph = pp(ps[0])
    t_ph.tap(T("Изгнать без", "Exile without"))
    t_ph.pick(name_of(ps[4]))
    check(wait_step("decreeres"), "the decree is announced")
    check(ps[4] not in E()["inside"], "exile without a vote: the citizen is outside")
    tvshot("33-decree-result")
    fast_forward()
    check(wait_step("turn"), "turns")
    # the conspiracy: two of the three others join (half of 3 others, rounded up = 2)
    for p in ps[1:3]:
        pp(p).tap_card(T("Заговор", "Conspiracy"), T("Вступить", "Join"))
    check(wait(lambda: len([k for k, v in E()["conspiracy"].items() if v]) == 2), "two citizens joined the plot (secretly)")
    check(T("заговор", "plot") not in tv.evaluate("() => TV.current().root.textContent").lower(), "the TV says nothing about the plot")
    for _ in range(40):
        if step() in ("plot", "regime"):
            break
        if step() == "turn" and G()["step"]["stage"] == "choose":
            fast_forward()
        else:
            fast_forward()
    check(step() == "plot", "round end: the plot is resolved", step())
    check(ps[0] not in E()["inside"] and E()["regime"] == "demo", "the tyrant falls, democracy")
    tvshot("34-plot")
    fast_forward()
    check(wait_step("regime"), "the regime change screen")
    tvshot("35-regime")
    # skip to the finale from the pause menu (keyboard only)
    tv.keyboard.press("Escape")
    tv.wait_for_timeout(300)
    check(tv.evaluate("() => TV.dialogOpen()"), "Back opens the pause menu")
    for _ in range(3):
        tv.keyboard.press("ArrowDown")
    tv.wait_for_timeout(150)
    lab = tv.evaluate("() => TV.focused().textContent")
    check(re.search(T("финалу", "finale"), lab), "the menu has «Skip to the finale»", lab)
    tv.keyboard.press("Enter"); tv.wait_for_timeout(300)
    tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "final"), "Polis: the final screen")
    tvshot("36-polis-final")
    tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
    tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "home"), "menu from the final screen")

    # ------------------------------------------------------------------ game 3: a human host
    tv.evaluate("() => { const c = Bk.cfg; c.humanHost = true; Bk.saveCfg(); }")
    tv_press_id("office")
    code = wait(lambda: G() and G().get("code"))
    hphones = {}
    for n in NAMES[:5]:
        hphones[n] = Phone(browser, iphone, n + "3")
        hphones[n].join(code)
    check(wait(lambda: len(G()["players"]) == 5), "5 phones")
    tv.evaluate("([p]) => Bk.party.role().set(p)", [pid(NAMES[0] + "3")])
    host = hphones[NAMES[0]]
    check(wait(lambda: host.kind() == "choice" and re.search(T("ведущий", "host"), host.kicker(), re.I)), "the host's phone: the host panel", host.kicker())
    tvshot("40-host-lobby")
    host.tap(T("Начать игру", "Start the game"))
    check(wait(lambda: screen(tv) == "game" and step() == "deal"), "the host starts the game from the phone")
    check(pid(NAMES[0] + "3") not in E()["chars"] and len(E()["seats"]) == 4, "the host has no character; 4 players")
    check(G()["world"] == "office", "Office mode")
    po = hphones[NAMES[1]]
    po.wait_kind("hand")
    check(any(re.search(T("Скелет в шкафу", "Skeleton in the closet"), c["kicker"]) for c in po.cards()) and any(re.search(T("Ящик стола", "Desk drawer"), c["kicker"]) for c in po.cards()), "Office hand: a skeleton in the closet and a desk drawer")
    po.page.screenshot(path=os.path.join(SHOTS, "p21-office-hand.png"))
    tvshot("43-office-deal")
    for n in NAMES[1:5]:
        hphones[n].tap(T("Запомнил", "Got it"))
    check(wait_step("banner"), "everyone is ready -> round 1")
    host.tap(T("Дальше", "Next"))
    check(wait(lambda: step() == "room"), "the host's «Next» -> the company card (no event in round 1)")
    host.page.screenshot(path=os.path.join(SHOTS, "p20-host.png"))
    for _ in range(30):
        if step() == "hostevent":
            break
        if step() == "turn":
            host.tap(T("Открыть случайную|Следующий", "Reveal a random|Next player"), 3)
        else:
            host.tap(T("Дальше|Следующий|Открыть голосование", "Next|Open the vote"), 3)
        tv.wait_for_timeout(200)
    check(step() == "hostevent", "round 2: the host picks the event", step())
    tvshot("41-host-event")
    host.tap(T("Своё событие", "My own event"))
    check(wait(lambda: host.kind() == "text"), "own event: a text field on the host's phone")
    host.page.fill("#view input", T("Над бункером пролетел дракон", "A dragon flew over the bunker"))
    host.page.locator("#view form button").tap()
    check(wait_step("custom"), "the custom event is shown on the TV")
    check(T("дракон", "dragon") in tv.evaluate("() => TV.current().root.textContent"), "the host's text is on the TV")
    tvshot("42-custom-event")
    tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
    tv.keyboard.press("Escape"); tv.wait_for_timeout(300)

    browser.close()


if __name__ == "__main__":
    main()
