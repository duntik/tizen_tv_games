#!/usr/bin/env python3
"""«Шпион» end to end: a real hub on 127.0.0.1:8960/8961 (temporary state and data), the TV page from file:// driven ONLY
with the keyboard, and emulated phones (iPhone 13, touch). Plays a whole 5-round game plus an extra round:

  R1  5 players · roles on phones, secrecy of the TV DOM, phone reload, TV reload (resume), a failed vote,
      then the spy caught by a phone accusation (accuser bonus)
  R2  a late joiner waits; the spy names the right location
  R3  time runs out -> final vote convicts an innocent
  R4  7 players, 2 spies · the spies name wrong locations
  R5  host vote from the TV catches one of two spies (the other scores as a civilian)
  final podium -> «Ещё раунд» -> pause -> cancel the round (no points)

    python3 tests/test_party.py
"""
import os, re, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="spy-hub-")
NAMES = ["Аня", "Борис", "Вика", "Гоша", "Дима"]


def main():
    make_pack(TMP)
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


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("window.SPY_TODAY = '2026-06-15';")
    tv = tv_ctx.new_page(); watch(tv, "tv")
    phones = {}

    def phone(n):
        p = browser.new_context(**iphone).new_page(); watch(p, "phone:" + n)
        phones[n] = p
        return p

    def tvshot(name, layout=True):
        shot(tv, name, 1900 if ("reveal" in name or name.startswith("60")) else 350)
        if layout:
            o, t = overflow(tv), small_text(tv)
            check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
            clip = tv.evaluate("""() => { const root = TV.current().root, bad = [];
              const limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
              root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null) return; const r = el.getBoundingClientRect();
                if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
              return bad; }""")
            check(not clip, "layout %s: content does not run into the key hints" % name, clip[:3])

    def G():
        return tv.evaluate("Spy.party.state()")

    def ids():
        g = G(); return {p["name"]: k for k, p in g["players"].items()}

    def nm(pid):
        return G()["players"][pid]["name"]

    def score(n):
        return G()["players"][ids()[n]]["score"]

    def join(n, code):
        p = phone(n)
        p.goto("%s/?r=%s&l=%s" % (HUB, code, LANG))
        p.fill("#name", n)
        p.tap("#go")
        return p

    def btns(p, text, where=".opts .btn:not(:disabled)"):
        return p.locator(where).filter(has_text=re.compile("^" + re.escape(text)))

    def has(p, text, timeout=8):
        return wait(lambda: btns(p, text).count() > 0 or btns(p, text, ".actions .btn:not(:disabled)").count() > 0, timeout)

    def tap(p, text):
        ok = has(p, text)
        check(ok, "phone %s: button «%s» is there" % (p_name(p), text), p.inner_text("body")[:200] if not ok else "")
        loc = btns(p, text)
        if loc.count() == 0:
            loc = btns(p, text, ".actions .btn:not(:disabled)")
        loc.first.tap()
        p.wait_for_timeout(150)

    def p_name(p):
        for k, v in phones.items():
            if v is p:
                return k
        return "?"

    def kicker(p):
        return p.evaluate("() => { const k = document.querySelector('.prompt .kicker') || document.querySelector('.msg .title'); return k ? k.textContent : ''; }")

    def card(p):
        """show the card, read it, hide it again"""
        tap(p, T("Показать мою карточку", "Show my card"))
        wait(lambda: p.locator(".word").count() == 1)
        w, sub = p.inner_text(".word"), (p.inner_text(".prompt .q") if p.locator(".prompt .q").count() else "")
        tap(p, T("Скрыть карточку", "Hide the card"))
        has(p, T("Показать мою карточку", "Show my card"))
        return w, sub

    def wait_round(n):
        return wait(lambda: screen(tv) == "round" and G()["phase"] == "round" and G()["R"]["n"] == n, 10)

    def page_to(p, text):
        """flip «Ещё ▶» pages of a phone choice until `text` is there"""
        for _ in range(6):
            if btns(p, text).count():
                return True
            more = p.locator(".opts .btn:not(:disabled)", has_text=T("Ещё ▶", "More ▶"))
            if not more.count():
                return False
            more.first.tap(); p.wait_for_timeout(300)
        return False

    def secrecy(label):
        g = G(); R = g["R"]
        body = tv.evaluate("document.body.innerText")
        html = tv.evaluate("document.documentElement.outerHTML")
        roles = set(R["roles_"].values())
        leaked = [r for r in roles if r in body or r in html]
        check(not leaked, "%s: no role text anywhere in the TV DOM" % label, leaked)
        locs = tv.evaluate("Array.from(document.querySelectorAll('.sp-loc')).map(e => e.className + '|' + e.getAttribute('style'))")
        check(len(set(locs)) == 1, "%s: all field cells look the same (the secret one is not marked)" % label, set(locs))
        check('"spies"' not in html and T("шпион:", "spy:") not in body.lower(), "%s: no hint of who the spy is" % label)

    def check_roles(label):
        g = G(); R = g["R"]; loc = tv.evaluate("Spy.byId[%r].name" % R["loc"])
        seen = []
        for pid in R["roster"]:
            n = g["players"][pid]["name"]
            w, sub = card(phones[n])
            if pid in R["spies"]:
                check(w == T("ШПИОН", "SPY"), "%s: %s (spy) sees «ШПИОН»" % (label, n), w)
                check(T("вычисли место", "work out the place") in sub, "%s: the spy card explains the task" % label, sub)
            else:
                check(w == loc, "%s: %s sees the location «%s»" % (label, n, loc), w)
                check(sub == R["roles_"][pid], "%s: %s sees own role" % (label, n), sub)
                seen.append(R["roles_"][pid])
        check(len(seen) == len(set(seen)), "%s: every non-spy has a different role" % label, seen)

    # ======================================================================= lobby
    print("\n[1] home -> lobby, QR, players, kick")
    tv.goto("file://" + SRC + "hub=" + HUB)
    check(wait(lambda: T("на связи", "connected") in hubchip(tv)), "home: hub detected")
    check(wait(lambda: tv.evaluate("Spy.source") == "hub"), "locations pack loaded from the hub", tv.evaluate("Spy.source"))
    check(tv.evaluate("document.querySelector('[data-id=fest]').hidden"), "out of season: no «Новогодний шпион» tile")
    tvshot("01-home")
    explore(tv, "home")
    check(fid(tv) == "play", "home: «Играть» is focused")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "OK opens the lobby")
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".sp-code").strip()))
    check(code, "room created, code %s" % code)
    tvshot("02-lobby-empty")
    tv.locator(".sp-qr").screenshot(path=os.path.join(TMP, "qr.png"))
    dec = subprocess.run(["node", os.path.join(os.path.dirname(__file__), "decode-qr.js"), os.path.join(TMP, "qr.png")], capture_output=True, text=True)
    check(dec.stdout.strip() == "%s/?r=%s&l=%s" % (HUB, code, LANG), "the QR code decodes to the join URL", dec.stdout + dec.stderr)
    check(tv.evaluate("document.querySelector('.sp-start').hasAttribute('data-disabled')"), "empty lobby: «Начать» is disabled")

    for n in NAMES[:2]:
        join(n, code)
    check(wait(lambda: tv.locator(".sp-player").count() == 2), "two players on the TV")
    check(tv.evaluate("document.querySelector('.sp-start').hasAttribute('data-disabled')"), "two players: still cannot start (3+)")
    for n in NAMES[2:]:
        join(n, code)
    check(wait(lambda: tv.locator(".sp-player").count() == 5), "five players on the TV")
    check([t.strip() for t in tv.locator(".sp-player-name").all_inner_texts()] == NAMES, "names in join order")
    check(wait(lambda: fid(tv) == "start"), "focus jumps to «Начать игру» once three are in")
    check(wait(lambda: all(p.locator(".lobby").count() == 1 for p in phones.values())), "phones show the lobby view")
    shot(phones["Аня"], "p01-lobby")
    join("Гость", code)
    check(wait(lambda: tv.locator(".sp-player").count() == 6), "a guest joins")
    check(goto_id(tv, "p-" + ids()["Гость"]), "host can focus the guest's chip")
    press(tv, "Enter"); tv.wait_for_timeout(250)
    tvshot("03-lobby-kick", layout=False)
    check(tv.evaluate("TV.dialogOpen()"), "OK on a player opens the menu")
    press(tv, "ArrowLeft"); press(tv, "Enter")
    check(wait(lambda: tv.locator(".sp-player").count() == 5), "«Удалить» removes the guest")
    check(wait(lambda: not phones["Гость"].locator("#join").is_hidden()), "the kicked phone is back on the join screen")
    tvshot("04-lobby")
    explore(tv, "lobby")

    # options: 5 min, 5 rounds, 18 places (defaults) ; check the options screen
    check(goto_id(tv, "options"), "focus the options card"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "options"), "options screen opens")
    tvshot("05-options")
    explore(tv, "options")
    check(goto_id(tv, "mins"), "focus round time"); press(tv, "Enter", 2)
    check(T("5 минут", "5 minutes") in tv.inner_text('[data-id="mins"]'), "round time cycles 8 -> 10 -> 5", tv.inner_text('[data-id="mins"]'))
    check(goto_id(tv, "sets"), "focus sets"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "sets"), "sets screen opens")
    check(tv.locator(".sp-set").count() == 4, "out of season: 4 sets offered (no New Year set)")
    tvshot("06-sets")
    explore(tv, "sets")
    press(tv, "Escape"); wait(lambda: screen(tv) == "options")
    press(tv, "Escape"); wait(lambda: screen(tv) == "lobby")
    check(T("5 мин", "5 min") in tv.inner_text(".sp-optcard"), "lobby summary shows the new round time")

    # ======================================================================= R1
    print("\n[2] round 1: roles, secrecy, reloads, failed vote, caught by accusation")
    check(goto_id(tv, "start"), "focus «Начать игру»"); press(tv, "Enter")
    check(wait_round(1), "round 1 starts")
    g = G(); R = g["R"]
    check(len(R["spies"]) == 1 and len(R["roster"]) == 5 and len(R["field"]) == 18, "1 spy, 5 players, 18 places on the field")
    check(R["loc"] in R["field"], "the secret place is on the field")
    check(wait(lambda: all(has(p, T("Показать мою карточку", "Show my card"), 1) for n, p in phones.items() if n != "Гость")), "every phone shows the hidden card view")
    shapes = set(tuple(p.locator(".opts .btn").all_inner_texts()) for n, p in phones.items() if n != "Гость")
    check(len(shapes) == 1, "the hidden view is identical for the spy and the others", shapes)
    tvshot("10-round")
    secrecy("R1")
    spy = nm(R["spies"][0]); civs = [n for n in NAMES if n != spy]
    print("    spy:", spy, "place:", R["loc"])
    check_roles("R1")
    shot(phones[civs[0]], "p02-hidden")
    tap(phones[civs[0]], T("Показать мою карточку", "Show my card")); wait(lambda: phones[civs[0]].locator(".word").count() == 1)
    shot(phones[civs[0]], "p03-card"); tap(phones[civs[0]], T("Скрыть карточку", "Hide the card"))
    tap(phones[spy], T("Показать мою карточку", "Show my card")); wait(lambda: phones[spy].locator(".word").count() == 1)
    shot(phones[spy], "p04-spy-card"); tap(phones[spy], T("Скрыть карточку", "Hide the card"))
    explore(tv, "round")

    # a civilian presses the spy button
    tap(phones[civs[0]], T("Я шпион", "I'm the spy"))
    check(wait(lambda: T("Ты не шпион", "You're not the spy") in kicker(phones[civs[0]])), "a civilian pressing «Я шпион» is told so, nothing else happens")
    check(G()["R"]["vote"] is None, "...and the TV knows nothing about it")

    # phone reload keeps the role
    before = card(phones[civs[1]])
    phones[civs[1]].reload()
    check(has(phones[civs[1]], T("Показать мою карточку", "Show my card")), "reloaded phone is back on the hidden view")
    check(card(phones[civs[1]]) == before, "reloaded phone shows the same place and role")

    # TV reload resumes the round
    loc_before, spies_before = G()["R"]["loc"], G()["R"]["spies"]
    tv.reload()
    check(wait(lambda: screen(tv) == "home"), "TV reload: home")
    check(wait(lambda: T("Продолжить", "Continue") in tv.inner_text('[data-id="play"]')), "home offers to continue the game", tv.inner_text('[data-id="play"]'))
    tvshot("11-home-resume")
    check(wait(lambda: T("на связи", "connected") in hubchip(tv)), "hub detected again")
    check(fid(tv) == "play", "«Играть» focused"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "round", 10), "the round screen comes back by itself")
    check(G()["R"]["loc"] == loc_before and G()["R"]["spies"] == spies_before, "same place and same spy after the TV restart")
    check(wait(lambda: T("перезапустился", "restarted") in kicker(phones[civs[2]])), "phones are told the TV restarted")
    check(card(phones[civs[2]])[0] == tv.evaluate("Spy.byId[%r].name" % loc_before), "the card is unchanged after the TV restart")

    # failed vote: civs[0] accuses civs[1]; civs[2] says no
    a, t = civs[0], civs[1]
    tap(phones[a], T("Обвинить игрока", "Accuse a player"))
    check(has(phones[a], t), "accuse: list of the other players")
    check(phones[a].locator(".opts .btn", has_text=a).count() == 0, "accuse: you cannot accuse yourself")
    shot(phones[a], "p05-accuse")
    tap(phones[a], t)
    check(wait(lambda: kicker(phones[a]).startswith(T("Обвинить: ", "Accuse ") + t)), "accuse: confirmation")
    tap(phones[a], T("Да, это шпион", "Yes, that's the spy"))
    check(wait(lambda: G()["R"]["vote"] is not None), "the vote starts on the TV")
    check(wait(lambda: T("Тебя обвиняют", "You are accused") in kicker(phones[t])), "the accused is told")
    check(G()["R"]["paused"], "the clock stops during a vote")
    voters = [n for n in NAMES if n not in (a, t)]
    check(all(has(phones[n], T("Да, шпион", "Yes, the spy")) for n in voters), "every other player gets the yes/no vote")
    shot(phones[voters[0]], "p06-vote")
    tap(phones[voters[0]], T("Да, шпион", "Yes, the spy"))
    tvshot("12-vote")
    for n in voters[1:]:
        tap(phones[n], T("Нет", "No") if n == voters[-1] else T("Да, шпион", "Yes, the spy"))
    check(wait(lambda: (G()["R"]["vote"] or {}).get("done")), "vote resolved")
    check(G()["R"]["vote"]["passed"] is False, "one «нет» -> not convicted")
    tvshot("13-vote-failed")
    check(wait(lambda: G()["R"]["vote"] is None and not G()["R"]["paused"], 8), "round continues, clock runs again")
    check(wait(lambda: T("Не все согласны", "Not everyone agrees") in kicker(phones[t])), "phones see the vote result")
    tap(phones[a], T("Обвинить (уже было)", "Accuse (already used)"))
    check(wait(lambda: T("уже было", "already") in kicker(phones[a])), "one accusation per round per player")

    # the spy is caught: civs[1] accuses the spy, everyone agrees
    a = civs[1]
    tap(phones[a], T("Обвинить игрока", "Accuse a player")); tap(phones[a], spy); tap(phones[a], T("Да, это шпион", "Yes, that's the spy"))
    check(wait(lambda: G()["R"]["vote"] is not None), "second vote starts")
    for n in NAMES:
        if n not in (a, spy):
            tap(phones[n], T("Да, шпион", "Yes, the spy"))
    check(wait(lambda: screen(tv) == "reveal", 10), "unanimous -> reveal")
    exp = {n: (0 if n == spy else (2 if n == a else 1)) for n in NAMES}
    check({n: score(n) for n in NAMES} == exp, "R1 scores: accuser 2, other civilians 1, spy 0", {n: score(n) for n in NAMES})
    check(wait(lambda: T("Шпион пойман", "The spy is caught") in kicker(phones[civs[0]])), "phones: «Шпион пойман!»")
    check(wait(lambda: T("Тебя раскрыли", "You were caught") in kicker(phones[spy])), "spy's phone: «Тебя раскрыли»")
    shot(phones[civs[0]], "p07-result")
    tvshot("14-reveal-caught")
    check(spy in tv.inner_text(".sp-reveal-spies"), "reveal names the spy")
    check(tv.locator(".sp-role").count() == 5, "reveal lists every player's role")
    explore(tv, "reveal")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "scores"), "OK -> scoreboard")
    tvshot("15-scores")
    explore(tv, "scores")
    check(wait(lambda: T("место", "place") in kicker(phones[spy])), "phones show their place")

    # ======================================================================= R2
    print("\n[3] round 2: late joiner, the spy names the place")
    press(tv, "Enter")
    check(wait_round(2), "round 2 starts")
    late = join("Ева", code)
    check(wait(lambda: late.locator(".msg").count() == 1 and T("Раунд уже идёт", "A round is in progress") in kicker(late)), "late joiner waits for the next round")
    check(wait(lambda: "Ева" in tv.inner_text(".sp-strip")), "TV strip shows a waiting player")
    shot(late, "p08-late")
    R = G()["R"]; spy = nm(R["spies"][0]); place = tv.evaluate("Spy.byId[%r].name" % R["loc"])
    check("Ева" not in [nm(x) for x in R["roster"]], "late joiner is not in this round")
    before = {n: score(n) for n in NAMES}
    tap(phones[spy], T("Я шпион", "I'm the spy"))
    check(has(phones[spy], T("Ещё ▶", "More ▶")), "spy: the location list is paged (18 places)")
    shot(phones[spy], "p09-guess")
    check(page_to(phones[spy], place), "spy finds the place in the list")
    tap(phones[spy], place)
    check(wait(lambda: kicker(phones[spy]).startswith(T("Это «", "Is it “"))), "spy: confirmation")
    tap(phones[spy], T("Да, это", "Yes, it’s"))
    check(wait(lambda: (G()["R"] or {}).get("vote") and G()["R"]["vote"]["kind"] == "guessed" or screen(tv) == "reveal"), "TV shows the spy's guess")
    tvshot("20-guess", layout=False)
    check(wait(lambda: screen(tv) == "reveal", 8), "-> reveal")
    exp = dict(before); exp[spy] += 4
    check({n: score(n) for n in NAMES} == exp, "R2: right guess = 4 for the spy, 0 for the rest")
    tvshot("21-reveal-guess")
    # 1.1.0: the reveal's and the scores' buttons are on the phones too; a majority moves on
    lab = lambda p: p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
    def vote_on(want_screen, what):
        label = tv.evaluate("TV.current().root.querySelector('[data-id=next]').textContent")
        check(wait(lambda: sum(1 for p in phones.values() if lab(p) == [label]) >= 4), "%s: the phones have «%s»" % (what, label))
        check(wait(lambda: T("С телефонов: 0 из ", "From phones: 0 of ") in tv.inner_text(".sp-vote")), "%s: the vote line on the TV" % what)
        for p in phones.values():
            if screen(tv) == want_screen:
                break
            if lab(p):
                p.locator("#view .nextbox .btn").tap(); time.sleep(0.5)
        check(wait(lambda: screen(tv) == want_screen), "%s: most phones pressed -> %s" % (what, want_screen))
    vote_on("scores", "reveal")
    tvshot("21b-scores-vote", layout=False)

    # ======================================================================= R3
    print("\n[4] round 3: time runs out, the final vote convicts an innocent")
    vote_on("round", "scores")
    check(wait_round(3), "round 3 starts")
    R = G()["R"]
    check(len(R["roster"]) == 6 and ids()["Ева"] in R["roster"], "the late joiner plays from round 3")
    check(wait(lambda: has(late, T("Показать мою карточку", "Show my card"), 1)), "late joiner gets a card view")
    spy = nm(R["spies"][0]); everyone = [nm(x) for x in R["roster"]]
    victim = [n for n in everyone if n != spy][0]
    before = {n: score(n) for n in everyone}
    tv.evaluate("Spy.party.state().R.endsAt = Date.now() + 1500")
    check(wait(lambda: (G()["R"]["vote"] or {}).get("kind") == "fin", 6), "time up -> final vote")
    check(wait(lambda: T("Время вышло", "Time is up") in kicker(phones[victim])), "phones: «Время вышло!»")
    shot(phones[victim], "p10-final")
    tvshot("30-final-vote")
    for n in everyone:
        target = victim if n != victim else spy
        tap(phones[n], target)
    check(wait(lambda: (G()["R"] or {}).get("vote") and G()["R"]["vote"].get("done") or screen(tv) == "reveal", 6), "final vote resolved")
    tvshot("31-final-vote-result", layout=False)
    check(wait(lambda: screen(tv) == "reveal", 8), "-> reveal")
    exp = dict(before); exp[spy] += 4
    check({n: score(n) for n in everyone} == exp, "R3: innocent convicted = 4 for the spy")
    tvshot("32-reveal-wrong")
    press(tv, "Enter"); wait(lambda: screen(tv) == "scores")

    # ======================================================================= R4
    print("\n[5] round 4: seven players, two spies, wrong guesses")
    join("Жора", code)
    check(wait(lambda: len(G()["players"]) == 7), "seventh player joins between rounds")
    check(goto_id(tv, "lobby"), "focus «Игроки и настройки»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "back in the lobby between rounds")
    check(T("Продолжить · раунд 4", "Continue · round 4") in tv.inner_text(".sp-start"), "lobby offers to continue with round 4", tv.inner_text(".sp-start"))
    tvshot("40-lobby-between")
    goto_id(tv, "options"); press(tv, "Enter"); wait(lambda: screen(tv) == "options")
    goto_id(tv, "spies"); press(tv, "Enter")
    check(T("два", "two") in tv.inner_text('[data-id="spies"]'), "two spies selected")
    check(tv.evaluate("document.querySelector('[data-id=rounds]').hasAttribute('data-disabled')"), "rounds cannot change mid-game")
    press(tv, "Escape"); wait(lambda: screen(tv) == "lobby")
    goto_id(tv, "start"); press(tv, "Enter")
    check(wait_round(4), "round 4 starts")
    R = G()["R"]; everyone = [nm(x) for x in R["roster"]]
    check(len(R["roster"]) == 7 and len(R["spies"]) == 2, "7 players -> 2 spies")
    check_roles("R4")
    secrecy("R4")
    s1, s2 = nm(R["spies"][0]), nm(R["spies"][1])
    place = tv.evaluate("Spy.byId[%r].name" % R["loc"])
    wrong = [tv.evaluate("Spy.byId[%r].name" % x) for x in R["field"] if x != R["loc"]][:2]
    before = {n: score(n) for n in everyone}
    tap(phones[s1], T("Я шпион", "I'm the spy")); page_to(phones[s1], wrong[0]); tap(phones[s1], wrong[0]); tap(phones[s1], T("Да, это", "Yes, it’s"))
    check(wait(lambda: (G()["R"]["vote"] or {}).get("kind") == "g2"), "first spy guessed -> the second spy is asked")
    check(wait(lambda: T("Второй шпион", "second spy") in kicker(phones[s2])), "second spy's phone asks for a place too")
    shot(phones[s2], "p11-second-spy")
    tvshot("41-second-spy", layout=False)
    check(s2 not in tv.inner_text(".sp-panel"), "TV does not name the second spy yet")
    page_to(phones[s2], wrong[1]); tap(phones[s2], wrong[1])
    check(wait(lambda: screen(tv) == "reveal", 8), "-> reveal")
    exp = {n: before[n] + (0 if n in (s1, s2) else 1) for n in everyone}
    check({n: score(n) for n in everyone} == exp, "R4: both spies wrong = 1 for every civilian")
    tvshot("42-reveal-two-spies")
    press(tv, "Enter"); wait(lambda: screen(tv) == "scores")

    # ======================================================================= R5
    print("\n[6] round 5: host vote from the TV catches one of two spies")
    press(tv, "Enter")
    check(wait_round(5), "round 5 starts")
    R = G()["R"]; everyone = [nm(x) for x in R["roster"]]
    s1, s2 = nm(R["spies"][0]), nm(R["spies"][1])
    before = {n: score(n) for n in everyone}
    check(goto_id(tv, "vote"), "focus «Голосование»"); press(tv, "Enter")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()")), "suspect dialog opens")
    tvshot("50-suspects", layout=False)
    explore(tv, "suspect dialog")
    target_id = R["spies"][0]
    check(goto_id(tv, "sus-" + target_id), "focus the first spy in the dialog")
    press(tv, "Enter")
    check(wait(lambda: (G()["R"]["vote"] or {}).get("target") == target_id), "host vote against %s starts" % s1)
    voters = [n for n in everyone if n != s1]
    for n in voters:
        tap(phones[n], T("Нет", "No") if n == s2 else T("Да, шпион", "Yes, the spy"))      # the other spy protects — one «нет» is allowed with 2 spies
    check(wait(lambda: screen(tv) == "reveal", 10), "all but one agree -> convicted (2 spies)")
    exp = {n: before[n] + (0 if n == s1 else 1) for n in everyone}
    check({n: score(n) for n in everyone} == exp, "R5: caught spy 0, everyone else 1 incl. the uncaught spy, no host bonus")
    tvshot("51-reveal-host")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "final"), "after the last round -> final podium")
    tvshot("60-final")
    explore(tv, "final")
    rows = sorted(G()["players"].values(), key=lambda e: -e["score"])
    check(rows[0]["name"] in tv.inner_text(".sp-pod--1"), "podium: the leader is on top")
    check(wait(lambda: T("Игра окончена", "Game over") in phones[rows[0]["name"]].inner_text("body")), "phones: game over with place")
    shot(phones[rows[0]["name"]], "p12-final")

    # ======================================================================= extra round, pause, cancel
    print("\n[7] «Ещё раунд», pause, cancel the round")
    total = {n: score(n) for n in everyone}
    check(wait(lambda: lab(phones[rows[0]["name"]]) == [T("Ещё раунд", "One more round"), T("Новая игра", "New game"), T("В меню", "Menu")]), "final: the three buttons on the phones")
    check(fid(tv) == "more", "«Ещё раунд» focused"); press(tv, "Enter")
    check(wait_round(6), "round 6 starts (6 of 6)")
    check(G()["rounds"] == 6, "the game now has 6 rounds")
    press(tv, "Escape")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()")), "Back -> pause dialog")
    check(G()["R"]["paused"], "the clock stops while paused")
    tvshot("70-pause", layout=False)
    explore(tv, "pause dialog")
    press(tv, "Escape")
    check(wait(lambda: not G()["R"]["paused"]), "Back closes the pause, clock runs")
    press(tv, "Escape"); wait(lambda: tv.evaluate("TV.dialogOpen()"))
    for _ in range(3):
        if tv.evaluate("TV.focused().textContent") == T("Отменить раунд", "Cancel the round"):
            break
        press(tv, "ArrowDown")
    press(tv, "Enter"); tv.wait_for_timeout(200)
    check(tv.evaluate("TV.dialogOpen()"), "cancel asks to confirm")
    press(tv, "ArrowRight"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "reveal"), "cancelled round -> reveal «не засчитан»")
    check(T("не засчитан", "doesn't count") in tv.inner_text(".sp-reveal").lower(), "reveal says the round does not count")
    check({n: score(n) for n in everyone} == total, "no points for a cancelled round")
    tvshot("71-reveal-void")
    press(tv, "Enter"); check(wait(lambda: screen(tv) == "final"), "-> final again")
    goto_id(tv, "again"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "«Новая игра» -> lobby")
    check(all(e["score"] == 0 for e in G()["players"].values()) and not G()["started"], "scores reset for a new game")
    check(wait(lambda: phones["Аня"].locator(".lobby").count() == 1), "phones back in the lobby")
    press(tv, "Escape"); wait(lambda: tv.evaluate("TV.dialogOpen()"))
    press(tv, "ArrowRight"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "home"), "closing the room returns home")
    check(wait(lambda: "завершена" in phones["Аня"].inner_text("body").lower() or not phones["Аня"].locator("#join").is_hidden()), "phones learn the room is closed")
    st = tv.evaluate("TV.store.get('stats', {})")
    check(st.get("rounds") == 5 and st.get("games") == 1, "statistics: 5 rounds, 1 game", st)
    browser.close()


if __name__ == "__main__":
    main()
