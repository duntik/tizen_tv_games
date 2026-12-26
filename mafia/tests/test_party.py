#!/usr/bin/env python3
"""«Мафия» end to end: a real hub on 127.0.0.1:8811 (temporary state), the TV page from file:// driven ONLY with the
keyboard, emulated phones (iPhone 13, touch). The test reads the dealt roles from the TV's JS state to know which
phone must do what — exactly like a person who knows the cards would.

  Game 1 · Город, classic preset, 8 players (a 9th joins and is kicked in the lobby)
    deal by preset · cards on phones · TV DOM independent of the roles · resting screens identical
    N1 (ночь знакомства): every phone has a 2-step night task; mafia sees teammates; Дон finds the Комиссар;
       Комиссар finds a mafioso; Красотка invites a civilian; phone reload and TV reload mid-night
    D1: speeches, nominations, a tie -> 30-s defences -> revote -> the mafioso leaves, last word
    N2: invalid pick (self) refused; Дон kills, Доктор saves; Красотка blocks the Комиссар
    D2: nobody nominated -> no vote
    N3: a kill -> dawn, last word of the night victim
    D3: the Дон is voted out -> the town wins; final reveal + timeline; phones show win/lose
  Game 2 · Деревня (kids), «за любого», tie = nobody, no intro night, 7 players
    a late joiner is a spectator; a phone disconnects at night and its turn times out; wolves win
  Game 3 · Новогодняя by date: festive names on the cards, then «Завершить партию» from the pause menu

    python3 tests/test_party.py
"""
import os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="mafia-hub-")
NAMES = ["Аня", "Борис", "Вика", "Гоша", "Дима", "Ева", "Жора", "Зоя", "Илья"]
CFG1 = {"preset": "classic", "theme": "city", "intro": True, "night": 120, "speech": 90, "vote": 45, "nominate": "nom",
        "tie": "revote", "last": "all", "lastSecs": 60, "reveal": True, "comShoot": False, "unanimous": False, "fest": "off", "snow": True}
CITY = {"civ": T("Мирный житель", "Townsperson"), "maf": T("Мафия", "Mafia"), "don": T("Дон", "Don"), "com": T("Комиссар", "Detective"), "doc": T("Доктор", "Doctor"), "beauty": T("Красотка", "Socialite")}
KIDS = {"civ": T("Житель деревни", "Villager"), "maf": T("Волк", "Wolf"), "don": T("Вожак стаи", "Pack Leader"), "com": T("Сова", "Owl"), "doc": T("Фея", "Fairy")}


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
    sys.exit(summary())


class Phone:
    def __init__(self, browser, device, name):
        self.ctx = browser.new_context(**device)
        self.name = name
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + name)

    def join(self, code):
        p = self.page
        p.goto("%s/?r=%s" % (HUB, code))
        p.fill("#name", self.name)
        p.tap("#go")

    def reopen(self, code):
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + self.name)
        self.page.goto("%s/?r=%s" % (HUB, code))

    def kicker(self):
        return self.page.evaluate("() => { const k = document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def text(self):
        return self.page.evaluate("() => { const k = document.querySelector('#view .prompt .q') || document.querySelector('#view .msg .text'); return k ? k.textContent : ''; }")

    def buttons(self):
        return self.page.evaluate("() => Array.from(document.querySelectorAll('#view .opts .btn, #view .actions .btn')).filter(b => !b.disabled).map(b => b.firstChild ? b.firstChild.textContent : b.textContent)")

    def wait_kicker(self, pattern, timeout=8):
        ok = wait(lambda: re.search(pattern, self.kicker()), timeout)
        if not ok:
            print("    [%s] kicker=%r text=%r buttons=%r" % (self.name, self.kicker(), self.text()[:80], self.buttons()))
        return ok

    def tap(self, pattern, timeout=8):
        rx = re.compile(pattern)
        if not wait(lambda: any(rx.search(b) for b in self.buttons()), timeout):
            check(False, "phone %s: a button /%s/ is there" % (self.name, pattern), self.buttons())
            return False
        before = self.page.evaluate("() => document.querySelector('#view').innerHTML.length")
        self.page.locator("#view .opts .btn:not(:disabled), #view .actions .btn:not(:disabled)").filter(has_text=rx).first.tap()
        self.page.wait_for_timeout(120)
        return True

    def pick(self, who):
        """tap a player in a (paged) list"""
        pat = r"^\d+\. %s$" % re.escape(who)
        for _ in range(4):
            if wait(lambda: any(re.search(pat, b) for b in self.buttons()), 3):
                return self.tap(pat)
            if not self.tap(T(r"^Ещё ▶", "^More ▶")):
                return False
        check(False, "phone %s: player %s in the list" % (self.name, who), self.buttons())
        return False

    def card(self):
        """«Моя роль» -> (role, team line, notes) -> «Скрыть роль»"""
        self.tap(T(r"^Моя роль$", "^My role$"))
        wait(lambda: self.page.locator("#view .word").count() == 1)
        role = self.page.inner_text("#view .word")
        line = self.kicker()
        sub = self.page.inner_text("#view .sub") if self.page.locator("#view .sub").count() else ""
        desc = self.text()
        self.tap(T(r"^Скрыть роль$", "^Hide role$"))
        return role, line, sub, desc

    def view_html(self):
        return self.page.evaluate("() => document.querySelector('#view').innerHTML")


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("window.MAFIA_TODAY = window.MAFIA_TODAY || '2026-06-15';")
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    URL = ("file://%s?" + LANGQ + "hub=%s") % (SRC, HUB)
    phones = {}

    def G():
        return tv.evaluate("Mf.party.state()")

    def pid(n):
        g = G()
        for k, p in g["players"].items():
            if p["name"] == n:
                return k
        return None

    def name_of(p):
        return G()["players"][p]["name"]

    def holders(role):
        g = G()
        return [g["players"][k]["name"] for k, r in g["roles"].items() if r == role]

    def alive_names():
        g = G()
        return [g["players"][k]["name"] for k in g["alive"]]

    def role_of(n):
        return G()["roles"][pid(n)]

    def tvshot(name, layout=True, pause=400):
        shot(tv, name, pause)
        if layout:
            o, t = overflow(tv), small_text(tv)
            check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
            sb = scene_bad(tv)
            check(not sb, "layout %s: the skyline stays behind and never shows through" % name, sb[:4])
            clip = tv.evaluate("""() => { const root = TV.current().root, bad = [];
              const limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
              root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.parentElement && el.parentElement.closest('.tv-scroll'))) return; const r = el.getBoundingClientRect();
                if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
              return bad; }""")
            check(not clip, "layout %s: content does not run into the key hints" % name, clip[:3])

    def tv_press_id(data_id):
        ok = goto_id(tv, data_id)
        check(ok, "TV: focus reaches [%s] by arrows" % data_id, fid(tv))
        tv.keyboard.press("Enter")
        tv.wait_for_timeout(250)

    def phase():
        return G()["phase"]

    def wait_phase(ph, timeout=10):
        return wait(lambda: phase() == ph, timeout)

    def fast_forward():
        """the test's stand-in for waiting out a timer: move the deadline to now (the real code path then runs)"""
        tv.evaluate("() => { const g = Mf.party.state(); g.endsAt = Date.now() - 1; if (g.N && g.phase === 'night') g.N.endsAt = g.endsAt; Mf.party.tick(); }")
        tv.wait_for_timeout(300)

    def secret_ok(label):
        """the TV DOM must not depend on who has which role: shuffle the roles of the living players in memory,
        repaint, compare, restore"""
        same = tv.evaluate("""() => {
          const g = Mf.party.state(), root = TV.current().root;
          const clean = h => h.replace(/\\d+:\\d\\d/g, 'T').replace(/style="[^"]*"/g, '').replace(/ ?tv-anim-[a-z]+/g, '');
          Mf.party.repaint(); const a = clean(root.innerHTML);
          const saved = JSON.stringify(g.roles), ids = g.alive.slice(), rs = ids.map(i => g.roles[i]);
          rs.push(rs.shift()); ids.forEach((i, k) => { g.roles[i] = rs[k]; });
          Mf.party.repaint(); const b = clean(root.innerHTML);
          g.roles = JSON.parse(saved); Mf.party.repaint();
          return a === b;
        }""")
        check(same, "secrecy %s: the TV screen is the same whoever has which role" % label)
        names = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.mf-seat:not(.is-out)')).map(s => s.querySelector('.mf-seat-status').textContent)")
        check(all(n in ("", T("говорит", "speaking"), T("на голосовании", "up for the vote"), T("голос отдан", "voted"), T("оправдывается", "defending"), T("нет связи", "offline"), T("последнее слово", "last words")) for n in names),
              "secrecy %s: living players' seats show no role" % label, names)

    # ------------------------------------------------------------------ game 1
    tv.goto(URL)
    tv.evaluate("cfg => { localStorage.setItem('tv.mafia.cfg', JSON.stringify(cfg)); }", CFG1)
    tv.reload()
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    wait(lambda: T("на связи", "online") in hubchip(tv), 6)
    check(T("на связи", "online") in hubchip(tv), "home: the hub is found", hubchip(tv))
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "lobby" and G() and G().get("code"), 8), "Играть -> lobby with a room code")
    code = G()["code"]
    for n in NAMES:
        ph = Phone(browser, iphone, n)
        ph.join(code)
        phones[n] = ph
    check(wait(lambda: len(G()["order"]) == 9, 10), "9 phones joined")
    check(wait(lambda: phones["Аня"].page.locator("#view .lobby").count() == 1, 5), "phone shows the lobby view")
    tvshot("02-lobby-9")
    shot(phones["Аня"].page, "p01-lobby")
    # kick «Илья» from the lobby with the remote
    tv_press_id("p-" + pid("Илья"))
    check(TV_dialog(tv), "lobby: OK on a player asks to kick")
    goto_dialog(tv, T("Исключить", "Remove"))
    tv.keyboard.press("Enter")
    check(wait(lambda: len([p for p in G()["players"].values() if not p.get("gone")]) == 8, 6), "kicked: 8 players left")
    check(wait(lambda: phones["Илья"].page.locator("#code").count() == 1 and phones["Илья"].page.locator("#code").is_visible(), 6),
          "the kicked phone is back at the join screen")
    del phones["Илья"]
    tvshot("03-lobby")
    explore(tv, "lobby")
    # start
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and phase() == "deal", 6), "Раздать роли -> deal")
    g = G()
    counts = {}
    for r in g["roles"].values():
        counts[r] = counts.get(r, 0) + 1
    check(counts == {"don": 1, "maf": 1, "com": 1, "doc": 1, "beauty": 1, "civ": 3}, "deal follows the classic preset for 8", counts)
    tvshot("10-deal")
    secret_ok("deal")
    explore(tv, "game deal")
    # every phone shows its own card
    for n, ph in phones.items():
        ok = wait(lambda: ph.page.locator("#view .word").count() == 1, 6)
        word = ph.page.inner_text("#view .word") if ok else ""
        check(word == CITY[role_of(n)], "phone %s: card shows the dealt role (%s)" % (n, word))
    DON, MAF, COM, DOC, BEA = holders("don")[0], holders("maf")[0], holders("com")[0], holders("doc")[0], holders("beauty")[0]
    CIV = holders("civ")
    print("    roles: Дон %s, Мафия %s, Комиссар %s, Доктор %s, Красотка %s, мирные %s" % (DON, MAF, COM, DOC, BEA, CIV))
    line = phones[DON].kicker()
    check(MAF in line, "the Дон's card names the mafia teammate", line)
    shot(phones[DON].page, "p02-card-don")
    shot(phones[CIV[0]].page, "p03-card-civ")
    # the cards differ, the resting screens do not
    names = list(phones)
    for n in names[:-1]:
        phones[n].tap(T(r"^Запомнил", "^Got it"))
    for n in names[:-1]:
        phones[n].wait_kicker(T("Роль запомнена", "Role memorised"))
    htmls = set(phones[n].view_html() for n in names[:-1])
    check(len(htmls) == 1, "resting screens after the deal are identical for all roles")
    shot(phones[names[0]].page, "p04-rest")
    tvshot("11-deal-progress")
    # the last one confirms -> the night starts by itself
    phones[names[-1]].tap(T(r"^Запомнил", "^Got it"))
    check(wait(lambda: phase() == "night", 6), "all confirmed -> night 1 starts by itself")

    # ------------------------------------------------------------------ night 1 (intro)
    def night_task_ok(label):
        for n in alive_names():
            phones[n].wait_kicker(T(r"^(Ночь \d+ · ход 1 из 2|Нельзя)", "^(Night \\d+ · move 1 of 2|Not allowed)"))
        kick = set(phones[n].kicker() for n in alive_names())
        counts = set(len(phones[n].buttons()) for n in alive_names())
        check(len(kick) == 1 and list(kick)[0].startswith(T("Ночь", "Night")), "%s: every living phone has a night task with the same title" % label, kick)
        check(len(counts) == 1, "%s: every night list has the same number of buttons" % label, counts)

    night_task_ok("N1")
    check(BEA and DON in phones[MAF].text(), "N1: the mafioso sees the Дон as family", phones[MAF].text())
    tvshot("20-night1")
    secret_ok("night 1")
    shot(phones[MAF].page, "p05-night-maf")
    shot(phones[CIV[0]].page, "p06-night-civ")

    def do_night(plan):
        """plan: name -> [step1 target or None, step2 target or None]; others: suspect someone, trust nobody"""
        for n in alive_names():
            ph = phones[n]
            steps = plan.get(n, [[x for x in alive_names() if x != n][0], None])
            for i, tgt in enumerate(steps):
                if not ph.wait_kicker(T(r"ход %d из 2", "move %d of 2") % (i + 1) + (T("|^Нельзя", "|^Not allowed") if i == 0 else "")):
                    check(False, "phone %s: night step %d" % (n, i + 1))
                    break
                if tgt is None:
                    ph.tap(T(r"^(Пропустить ход|Никого|Себя)", "^(Skip the move|Nobody|Myself)"))
                else:
                    ph.pick(tgt)
                    if i == 0 and wait(lambda: ph.kicker().startswith(T("Нельзя", "Not allowed")), 0.6):
                        ph.tap(T(r"^(Пропустить ход|Никого|Себя)", "^(Skip the move|Nobody|Myself)"))      # the default pick was not allowed
            ph.wait_kicker(T("ход сделан", "move made"))

    # phone reload mid-night: the same step and role come back
    phones[CIV[1]].page.reload()
    check(phones[CIV[1]].wait_kicker(T(r"Ночь 1 · ход 1 из 2", "Night 1 · move 1 of 2"), 10), "phone reload mid-night: the night task is back")
    # N1 plan: Дон checks the Комиссар; Комиссар checks the mafioso; Красотка invites CIV0
    plan = {DON: [COM, None], COM: [MAF, None], BEA: [CIV[0], None]}
    # first half of the players act, then the TV reloads, then the rest
    order = alive_names()
    for n in order[:4]:
        ph = phones[n]
        steps = plan.get(n, [[x for x in order if x != n][0], None])
        for i, tgt in enumerate(steps):
            ph.wait_kicker(T(r"ход %d из 2", "move %d of 2") % (i + 1))
            ph.tap(T(r"^(Пропустить ход|Никого|Себя)", "^(Skip the move|Nobody|Myself)")) if tgt is None else ph.pick(tgt)
        ph.wait_kicker(T("ход сделан", "move made"))
    done_before = sum(1 for k, v in G()["N"]["idx"].items() if v >= 2)
    tv.reload()
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home", 6)
    wait(lambda: T("Продолжить", "Continue") in tv.evaluate("() => TV.current().root.textContent"), 6)
    check(T("Продолжить партию", "Continue the game") in tv.evaluate("() => TV.current().root.textContent"), "TV reload: home offers to continue the game")
    tvshot("12-home-resume")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "game" and phase() == "night", 10), "TV reload mid-night: the room resumes, the night goes on")
    check(sum(1 for k, v in G()["N"]["idx"].items() if v >= 2) == done_before == 4, "TV reload: the moves already made are kept")
    for n in order[:4]:
        check(phones[n].wait_kicker(T("ход сделан", "move made"), 8), "after the TV reload %s still sees «ход сделан»" % n)
    for n in order[4:]:
        ph = phones[n]
        steps = plan.get(n, [[x for x in order if x != n][0], None])
        for i, tgt in enumerate(steps):
            ph.wait_kicker(T(r"ход %d из 2", "move %d of 2") % (i + 1), 20)
            ph.tap(T(r"^(Пропустить ход|Никого|Себя)", "^(Skip the move|Nobody|Myself)")) if tgt is None else ph.pick(tgt)
        ph.wait_kicker(T("ход сделан", "move made"))
    check(wait(lambda: phase() == "dawn", 14), "everybody moved -> dawn (after the minimum night)")
    tvshot("21-dawn-morning", pause=300)
    tv.wait_for_timeout(4300)
    check(G()["beat"] == 1 and not G()["res"]["deaths"], "intro night: nobody died")
    narr = tv.evaluate("() => TV.current().root.querySelector('.mf-narr').textContent")
    check(narr == T("Эта ночь прошла спокойно", "A quiet night"), "TV: «Эта ночь прошла спокойно»", narr)
    tvshot("22-dawn-calm")
    r, l, sub, d = phones[DON].card()
    check(COM in sub and T("Комиссар", "Detective") in sub, "Дон's notebook: the Комиссар found", sub)
    r, l, sub, d = phones[COM].card()
    check(MAF in sub and T("мафия", "mafia") in sub, "Комиссар's notebook: the mafioso found", sub)
    r, l, sub, d = phones[CIV[0]].card()
    check(T("в гости", "invited") in sub, "the invited civilian learns about the visit", sub)
    # ------------------------------------------------------------------ day 1
    tv_press_id("next")
    check(wait_phase("speech", 6), "Дальше -> speeches (no last words after a calm night)")
    g = G()
    check(g["D"]["order"][0] == g["seats"][0], "day 1 starts with seat 1")
    tvshot("30-speech")
    secret_ok("speech")
    # nominations during the speeches: CIV0 -> MAF, CIV1 -> CIV2
    phones[CIV[0]].tap(T(r"^Выставить на голосование$", "^Nominate for the vote$"))
    phones[CIV[0]].pick(MAF)
    phones[CIV[1]].tap(T(r"^Выставить на голосование$", "^Nominate for the vote$"))
    phones[CIV[1]].pick(CIV[2])
    check(wait(lambda: len(G()["D"]["noms"]) == 2, 5), "two players nominated from the phones")
    tvshot("31-speech-noms")
    shot(phones[CIV[0]].page, "p07-day-rest")

    def speak_all(kind=T("Твоя речь", "Your speech")):
        for _ in range(20):
            g = G()
            if g["phase"] != "speech":
                return
            sp = name_of(g["D"]["order"][g["D"]["i"]])
            if not phones[sp].wait_kicker(kind, 6):
                return
            phones[sp].tap(T(r"^Закончить речь$", "^End my speech$"))
            wait(lambda: G()["phase"] != "speech" or name_of(G()["D"]["order"][G()["D"]["i"]]) != sp, 5)

    sp0 = name_of(G()["D"]["order"][0])
    shot(phones[sp0].page, "p08-speech")
    speak_all()
    check(wait_phase("vote", 6), "after the last speech -> vote")
    g = G()
    check(sorted(g["V"]["cands"]) == sorted([pid(MAF), pid(CIV[2])]), "vote among the nominated only")
    tvshot("32-vote")
    # tie: 3 for MAF, 3 for CIV2, «никого» 2
    votes = {CIV[0]: MAF, CIV[1]: MAF, COM: MAF, DON: CIV[2], MAF: CIV[2], BEA: CIV[2], DOC: None, CIV[2]: None}
    for n, tgt in votes.items():
        ph = phones[n]
        ph.wait_kicker(T("Голосование", "Vote"))
        ph.tap(T(r"^Никого$", "^Nobody$")) if tgt is None else ph.pick(tgt)
    shot(phones[DOC].page, "p09-voted")
    check(wait_phase("verdict", 6), "all voted -> verdict")
    v = G()["verdict"]
    check(v["kind"] == "tie" and v["next"] == "defense", "3:3 -> tie, defence speeches", v.get("kind"))
    tvshot("33-verdict-tie", pause=900)
    tv_press_id("next")
    check(wait_phase("speech", 5) and G()["D"]["kind"] == "defense", "tie -> defence speeches of the two")
    tvshot("34-defense")
    speak_all(T("Твоё оправдание", "Your defence"))
    check(wait_phase("vote", 6) and G()["V"]["round"] == 2, "-> revote")
    for n in alive_names():
        tgt = CIV[2] if n in (DON, MAF, BEA) else MAF
        if n == tgt:
            tgt = None
        phones[n].wait_kicker(T("Переголосование", "Revote"))
        phones[n].tap(T(r"^Никого$", "^Nobody$")) if tgt is None else phones[n].pick(tgt)
    check(wait_phase("verdict", 6) and G()["verdict"]["kind"] == "out", "revote: the mafioso is voted out")
    tvshot("35-verdict-out", pause=900)
    tv_press_id("next")
    check(wait_phase("last", 5), "-> last word")
    check(phones[MAF].wait_kicker(T("Твоё последнее слово", "Your last words")), "the eliminated phone: «Твоё последнее слово»")
    tvshot("36-last-word")
    seat = tv.evaluate("(n) => Array.from(TV.current().root.querySelectorAll('.mf-seat.is-out .mf-seat-name')).map(e => e.textContent)", None)
    check(MAF in seat, "TV: the eliminated seat is crossed out")
    tv_press_id("next")
    check(wait_phase("night", 5) and G()["no"] == 2, "-> night 2")
    check(phones[MAF].wait_kicker(T("Ты вне игры", "You're out of the game")), "the eliminated phone is a spectator")
    check(T("Мафия", "Mafia") in phones[MAF].text(), "the spectator sees the own role")
    shot(phones[MAF].page, "p10-dead")

    # ------------------------------------------------------------------ night 2: invalid self pick, kill + heal, block
    night_task_ok("N2")
    check(MAF not in phones[DON].text(), "N2: no dead teammate in the Дон's kill prompt", phones[DON].text())
    check(not any(DON in b for b in phones[DON].buttons()), "N2: nobody's list has themselves")
    check(T("Себя (раз за игру)", "Myself (once a game)") in phones[DOC].buttons(), "N2: the Доктор may pick «Себя»")
    plan = {DON: [CIV[0], CIV[1]], DOC: [CIV[0], None], BEA: [COM, None], COM: [DON, None]}
    do_night(plan)
    check(wait(lambda: phase() == "dawn", 14), "N2 -> dawn")
    tv.wait_for_timeout(4300)
    res = G()["res"]
    check(not res["deaths"] and res["prevented"] == 1, "N2: the Доктор saved the Дон's target", res)
    sub = tv.evaluate("() => TV.current().root.querySelector('.mf-sub').textContent")
    check(T("уцелел", "survived") in sub, "TV: «… но уцелел»", sub)
    tvshot("23-dawn-saved")
    r, l, sub, d = phones[COM].card()
    check(T("в гости", "invited") in sub and DON not in sub, "N2: the invited Комиссар got no result", sub)
    r, l, sub, d = phones[DON].card()
    check(CIV[1] in sub and T("не Комиссар", "not the Detective") in sub, "N2: the Дон checked again", sub)
    # ------------------------------------------------------------------ day 2: nobody nominated
    tv_press_id("next")
    check(wait_phase("speech", 6), "day 2 speeches")
    check(name_of(G()["D"]["order"][0]) == name_of([s for s in G()["seats"] if s in G()["alive"]][1]), "day 2 starts one seat later")
    speak_all()
    check(wait_phase("verdict", 6) and G()["verdict"].get("reason") == "nonoms", "nobody nominated -> no vote")
    tvshot("37-no-noms")
    tv_press_id("next")
    check(wait_phase("night", 5) and G()["no"] == 3, "-> night 3")
    # ------------------------------------------------------------------ night 3: a kill
    phones[DOC].wait_kicker(T("ход 1 из 2", "move 1 of 2"))
    phones[DOC].pick(CIV[0])
    check(phones[DOC].wait_kicker(T("^Нельзя", "^Not allowed")), "N3: the Доктор cannot save the same player twice in a row", phones[DOC].kicker())
    shot(phones[DOC].page, "p11-not-allowed")
    phones[DOC].tap(T(r"^Себя", "^Myself"))
    plan = {DON: [CIV[1], None], DOC: [None, None]}
    for n in alive_names():
        if n == DOC:
            phones[DOC].wait_kicker(T("ход 2 из 2", "move 2 of 2")); phones[DOC].tap(T(r"^Никого$", "^Nobody$")); continue
        ph = phones[n]
        for i, tgt in enumerate(plan.get(n, [None, None])):
            ph.wait_kicker(T(r"ход %d из 2", "move %d of 2") % (i + 1))
            ph.tap(T(r"^(Пропустить ход|Никого|Себя)", "^(Skip the move|Nobody|Myself)")) if tgt is None else ph.pick(tgt)
    check(wait(lambda: phase() == "dawn", 14), "N3 -> dawn")
    tv.wait_for_timeout(4300)
    check(G()["res"]["deaths"] == [pid(CIV[1])], "N3: the Дон's target leaves")
    tvshot("24-dawn-death")
    tv_press_id("next")
    check(wait_phase("last", 5) and name_of(G()["L"]["queue"][0]["id"]) == CIV[1], "the night victim gets a last word")
    tv_press_id("next")
    check(wait_phase("speech", 5), "day 3 speeches")
    # ------------------------------------------------------------------ day 3: the Дон leaves -> town wins
    phones[COM].tap(T(r"^Выставить на голосование$", "^Nominate for the vote$"))
    phones[COM].pick(DON)
    speak_all()
    check(wait_phase("vote", 6), "day 3 vote")
    for n in alive_names():
        phones[n].wait_kicker(T("Голосование", "Vote"))
        phones[n].tap(T(r"^Никого$", "^Nobody$")) if n == DON else phones[n].pick(DON)
    check(wait_phase("verdict", 6), "verdict 3")
    tv_press_id("next")
    check(wait_phase("last", 5), "the Дон's last word")
    tv_press_id("next")
    check(wait(lambda: phase() == "end" and screen(tv) == "final", 6), "-> the end, final screen")
    check(G()["winner"] == "town", "the town wins")
    banner = tv.evaluate("() => TV.current().root.querySelector('.mf-banner-title').textContent")
    check(banner == T("Город победил!", "The town wins!"), "TV: «Город победил!»", banner)
    roles_on_tv = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.mf-rrow')).map(r => [r.querySelector('.mf-rrow-name').textContent, r.querySelector('.mf-rrow-role').textContent])")
    check(all(CITY[role_of(n)] == r for n, r in roles_on_tv) and len(roles_on_tv) == 8, "final: every role revealed")
    tl = tv.evaluate("() => TV.current().root.querySelector('.mf-timeline').textContent")
    check(T("Ночь 1", "Night 1") in tl and T("Ночь 2", "Night 2") in tl and T("спасение: Доктор", "saved by: Doctor") in tl and T("Комиссар · проверка", "Detective · check") in tl and T("Переголосование", "Revote") in tl, "final timeline tells the story", tl[:300])
    tvshot("40-final")
    explore(tv, "final")
    check(phones[COM].wait_kicker(T("Победа!", "Victory!")), "town phone: «Победа!»")
    check(phones[DON].wait_kicker(T("Поражение", "Defeat")), "mafia phone: «Поражение»")
    shot(phones[COM].page, "p12-win")
    st = tv.evaluate("() => TV.store.get('stats', {})")
    check(st.get("games") == 1 and st.get("town") == 1, "stats saved", st)

    # ------------------------------------------------------------------ game 2: kids, free vote, disconnect, late joiner
    tv.evaluate("() => { Mf.cfg.theme = 'kids'; Mf.cfg.nominate = 'free'; Mf.cfg.tie = 'none'; Mf.cfg.intro = false; Mf.cfg.last = 'day'; Mf.saveCfg(); }")
    # 1.0.1: «Ещё партия» / «В меню» on the phones too; a majority picks «Ещё партия»
    lab = lambda ph: ph.page.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
    want = [T("Ещё партия", "Play again"), T("В меню", "Menu")]
    check(wait(lambda: lab(phones[COM]) == want and lab(phones[DON]) == want), "final: both buttons on the phones")
    shot(phones[COM].page, "p12b-final-choices")
    for ph in phones.values():
        if screen(tv) == "lobby":
            break
        if lab(ph) == want:
            ph.page.locator("#view .nextbox .btn").nth(0).tap(); time.sleep(0.5)
    check(wait(lambda: screen(tv) == "lobby" and phase() == "lobby", 6), "Ещё партия (voted on the phones) -> lobby with the same players")
    # 7 players: one leaves via its phone menu
    leaver = CIV[2]
    tv_press_id("p-" + pid(leaver))
    TV_dialog(tv)
    goto_dialog(tv, T("Исключить", "Remove"))
    tv.keyboard.press("Enter")
    check(wait(lambda: len([p for p in G()["players"].values() if not p.get("gone")]) == 7, 5), "7 players for game 2")
    del phones[leaver]
    tvshot("50-lobby-kids")
    tv_press_id("start")
    check(wait(lambda: phase() == "deal", 5), "game 2 dealt")
    for n, ph in phones.items():
        ok = wait(lambda: ph.page.locator("#view .word").count() == 1, 6)
        check(ok and ph.page.inner_text("#view .word") == KIDS[role_of(n)], "kids: %s's card says %s" % (n, KIDS[role_of(n)]))
    shot(phones[holders("maf")[0]].page, "p13-card-wolf")
    # a late joiner
    late = Phone(browser, iphone, "Кеша")
    late.join(code)
    check(late.wait_kicker(T("Партия уже идёт", "A game is in progress"), 8), "late joiner: spectator message")
    check(pid("Кеша") not in G()["roles"], "the late joiner gets no role")
    shot(late.page, "p14-late")
    for n in phones:
        phones[n].tap(T(r"^Запомнил", "^Got it"))
    check(wait(lambda: phase() == "night", 6), "kids night 1")
    narr = tv.evaluate("() => TV.current().root.querySelector('.mf-narr').textContent")
    check(narr == T("Деревня засыпает…", "The village falls asleep…"), "kids: «Деревня засыпает…»", narr)
    tvshot("51-night-kids")
    WOLF, LEAD = holders("maf")[0], holders("don")[0]
    town = [n for n in alive_names() if n not in (WOLF, LEAD)]
    # a civilian's phone disconnects for the night; everybody else moves; the timer runs out
    gone = [n for n in town if role_of(n) == "civ"][0]
    phones[gone].page.close()
    for n in alive_names():
        if n == gone:
            continue
        ph = phones[n]
        steps = {LEAD: [town[0], town[1]], WOLF: [town[0], None]}.get(n, [None, None])
        for i, tgt in enumerate(steps):
            ph.wait_kicker(T(r"ход %d из 2", "move %d of 2") % (i + 1))
            ph.tap(T(r"^(Пропустить ход|Никого|Себя)", "^(Skip the move|Nobody|Myself)")) if tgt is None else ph.pick(tgt)
    tv.wait_for_timeout(1500)
    check(phase() == "night", "one phone is away: the night waits for the timer")
    fast_forward()
    check(wait(lambda: phase() == "dawn", 5), "night timer ran out -> dawn; the missing turn defaults to «skip»")
    check(G()["N"]["picks"][pid(gone)] == {}, "the disconnected player made no pick")
    tv.wait_for_timeout(4300)
    victims = G()["res"]["deaths"]
    if pid(town[0]) in victims:
        check(True, "wolves carried someone off")
    else:
        check(G()["res"]["prevented"] == 1, "wolves' target was protected by the Фея", G()["res"])
    cap = tv.evaluate("() => (TV.current().root.querySelector('.mf-death-cap') || {}).textContent || ''")
    check(not victims or T("засыпает до конца игры", "is asleep until the end of the game") in cap, "kids: no killing words on the TV", cap)
    tvshot("52-dawn-kids")
    phones[gone].reopen(code)
    check(phones[gone].wait_kicker(T(r"Утро|День|Ты вне игры", "Morning|Day|You're out of the game"), 10), "the disconnected phone comes back (to the day, or as a spectator if the wolves got it)")
    # day 1 (free vote): vote out a town player; then night 2 kills one more -> wolves win
    tv_press_id("next")
    if phase() == "last":
        tv_press_id("next")
    check(wait_phase("speech", 6), "kids day speeches")
    speak_all()
    check(wait_phase("vote", 6) and len(G()["V"]["cands"]) == len(G()["alive"]), "free vote: every living player is a candidate")
    target = [n for n in alive_names() if n not in (WOLF, LEAD)][0]
    for n in alive_names():
        phones[n].wait_kicker(T("Голосование", "Vote"))
        phones[n].tap(T(r"^Никого$", "^Nobody$")) if n == target else phones[n].pick(target)
    check(wait_phase("verdict", 6), "kids verdict")
    tvshot("53-verdict-kids", pause=900)
    tv_press_id("next")
    if phase() == "last":
        tv_press_id("next")
    for _ in range(4):
        if phase() == "end":
            break
        check(wait_phase("night", 6), "kids night %d" % G()["no"])
        rest = [n for n in alive_names() if n not in (WOLF, LEAD)]
        plan = {LEAD: [rest[0], None], WOLF: [rest[0], None]}
        for n in alive_names():
            ph = phones[n]
            for i, tgt in enumerate(plan.get(n, [None, None])):
                ph.wait_kicker(T(r"ход %d из 2", "move %d of 2") % (i + 1))
                ph.tap(T(r"^(Пропустить ход|Никого|Себя)", "^(Skip the move|Nobody|Myself)")) if tgt is None else ph.pick(tgt)
        wait(lambda: phase() == "dawn", 14)
        tv.wait_for_timeout(4300)
        tv_press_id("next")
        tv.wait_for_timeout(300)
        if phase() == "end":
            break
        if phase() == "last":
            tv_press_id("next")
        wait_phase("speech", 5)
        speak_all()
        wait_phase("vote", 6)
        rest = [n for n in alive_names() if n not in (WOLF, LEAD)]
        for n in alive_names():
            phones[n].wait_kicker(T("Голосование", "Vote"))
            phones[n].tap(T(r"^Никого$", "^Nobody$")) if n == rest[0] else phones[n].pick(rest[0])
        wait_phase("verdict", 6)
        tv_press_id("next")
        if phase() == "last":
            tv_press_id("next")
    check(wait(lambda: phase() == "end", 6) and G()["winner"] == "mafia", "the wolves win", G().get("winner"))
    banner = tv.evaluate("() => TV.current().root.querySelector('.mf-banner-title').textContent")
    check(banner == T("Победили волки", "The wolves win"), "kids final: «Победили волки»", banner)
    tvshot("54-final-kids")
    check(phones[WOLF].wait_kicker(T("Победа!", "Victory!")), "wolf phone: «Победа!»")

    # ------------------------------------------------------------------ game 3: festive by date
    tv.evaluate("() => { window.MAFIA_TODAY = '2026-12-24'; Mf.cfg.fest = 'auto'; Mf.cfg.theme = 'city'; Mf.saveCfg(); }")
    goto_id(tv, "menu")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "home", 5), "В меню -> home")
    check(tv.evaluate("() => !TV.current().root.querySelector('[data-id=fest]').hidden"), "24 Dec: the festive tile is shown")
    sub = tv.evaluate("() => TV.current().root.querySelector('[data-id=fest] .tv-tile-sub').textContent")
    check(T("сюрприз", "surprise") in sub and T("Гринч", "Grinch") not in sub and T("Дед", "Santa") not in sub, "festive tile: no spoilers", sub)
    tvshot("60-home-festive")
    goto_id(tv, "fest")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "lobby" and G() and G().get("code"), 8), "festive lobby")
    code3 = G()["code"]
    for n, ph in phones.items():
        if ph.page.is_closed():
            ph.reopen(code3)
        ph.page.goto("%s/?r=%s" % (HUB, code3))
        if ph.page.locator("#name").is_visible():
            ph.page.fill("#name", n)
            ph.page.tap("#go")
    check(wait(lambda: len([p for p in G()["players"].values() if not p.get("gone")]) >= 5, 10), "players joined the festive room")
    comp = tv.evaluate("() => TV.current().root.querySelector('.mf-comp').textContent")
    check(T("сюрприз", "surprise") in comp and T("Гринч", "Grinch") not in comp, "festive lobby keeps the roles a surprise", comp)
    tvshot("61-lobby-festive")
    tv_press_id("start")
    check(wait(lambda: phase() == "deal", 6), "festive deal")
    FEST = {"civ": T("Житель городка", "Townsperson"), "maf": T("Гринч", "Grinch"), "don": T("Главный Гринч", "Head Grinch"), "com": T("Дед Мороз", "Santa"), "doc": T("Снегурочка", "Snow Maiden"), "beauty": T("Хозяйка бала", "Ball Hostess")}
    for n in list(phones)[:3]:
        ph = phones[n]
        if pid(n) in G()["roles"]:
            ok = wait(lambda: ph.page.locator("#view .word").count() == 1, 6)
            check(ok and ph.page.inner_text("#view .word") == FEST[role_of(n)], "festive card for %s: %s" % (n, FEST[role_of(n)]))
    shot(phones[list(phones)[0]].page, "p15-card-festive")
    tvshot("62-deal-festive")
    check(tv.evaluate("() => Mf.sceneState().fest && Mf.sceneState().flakes > 20"), "festive game: snow and garland on")
    for n in phones:
        if pid(n) in G()["roles"]:
            phones[n].tap(T(r"^Запомнил", "^Got it"))
    check(wait(lambda: phase() == "night", 6), "festive night")
    tvshot("63-night-festive")
    # pause menu -> Завершить партию
    tv.keyboard.press("Escape")
    check(TV_dialog(tv), "Back during the game opens the pause menu")
    check(G()["paused"], "the pause menu stops the clock")
    tvshot("64-pause-menu", layout=False)
    goto_dialog(tv, T("Завершить партию", "End the game"))
    tv.keyboard.press("Enter")
    goto_dialog(tv, T("Завершить", "End"))
    tv.keyboard.press("Enter")
    check(wait(lambda: phase() == "end" and screen(tv) == "final", 6), "Завершить партию -> final reveal")
    tvshot("65-final-festive")
    tv.keyboard.press("Escape")
    goto_dialog(tv, T("Выйти", "Exit"))
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "home", 5), "final -> Back -> exit to home; room closed")
    check(tv.evaluate("() => TV.store.get('party', null)") is None, "no saved game after leaving")
    browser.close()


def TV_dialog(tv):
    return wait(lambda: tv.evaluate("() => TV.dialogOpen()"), 3)


def goto_dialog(tv, label):
    """move the focus inside the open dialog to the button whose text starts with label"""
    for _ in range(10):
        t = tv.evaluate("() => TV.focused() ? TV.focused().textContent : ''")
        if t.startswith(label):
            return True
        tv.keyboard.press("ArrowDown")
        tv.wait_for_timeout(60)
        if tv.evaluate("() => TV.focused() ? TV.focused().textContent : ''") == t:
            tv.keyboard.press("ArrowRight")
            tv.wait_for_timeout(60)
    check(False, "dialog: button «%s» reachable" % label)
    return False


if __name__ == "__main__":
    main()
