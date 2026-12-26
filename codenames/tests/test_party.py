#!/usr/bin/env python3
"""«Шифровки» end to end: a real hub on 127.0.0.1:8964/8965 (temporary state and data), the TV page from file://
driven ONLY with the keyboard, and 6–7 emulated phones (iPhone 13, touch).

  lobby   QR, team picking on phones, captain wish, kick from the TV, random teams not used
  R1      secrecy of the TV DOM and of non-captain phones · clue checks (board word, two words, same root with
          override, number step, back) · confirm/cancel on the phone · number+1 limit · typed number «слово 1» ·
          neutral ends the turn · clue spoken aloud + pick with the remote + «Закончить ход» on the TV ·
          phone reload · TV reload (resume) · late joiner · captain kicked mid-round -> new captain gets the key ·
          ∞ clue -> a team finds all its agents -> result screen, match 1:0
  R2      words not repeated, captains rotated, first team alternates · «Закончить ход» on a phone · the trap card
          -> match over -> «Новый матч»
  R3      turn timer runs out -> turn passes · pause -> «Прервать раунд» -> lobby -> close room

    python3 tests/test_party.py
"""
import os, re, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="cn-hub-")
RED = ["Аня", "Борис", "Вика"]
BLUE = ["Гоша", "Дима", "Ева"]
NAMES = RED + BLUE
CANDIDATES = ["океан", "зима", "город", "музыка", "праздник", "дорога", "наука", "спорт", "кухня", "история", "тепло",
              "детство", "сказка", "небо", "работа", "техника", "природа", "погода", "семья", "армия", "лето", "осень"]
CANDIDATES_EN = ["universe", "winter", "city", "music", "holiday", "road", "science", "sport", "kitchen", "history", "warmth",
                 "childhood", "fairytale", "sky", "work", "technology", "nature", "weather", "family", "travel", "summer", "autumn"]
if LANG == "en":
    CANDIDATES = CANDIDATES_EN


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
    tv_ctx.add_init_script("window.CN_TODAY = '2026-06-15';")
    tv = tv_ctx.new_page(); watch(tv, "tv")
    phones = {}

    def phone(n):
        p = browser.new_context(**iphone).new_page(); watch(p, "phone:" + n)
        phones[n] = p
        return p

    def tvshot(name, layout=True, pause=450):
        shot(tv, name, pause)
        if layout:
            o, t = overflow(tv), small_text(tv)
            check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
            clip = tv.evaluate("""() => { const root = TV.current().root, bad = [];
              const limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
              root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null) return; const r = el.getBoundingClientRect();
                if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
              return bad; }""")
            check(not clip, "layout %s: content does not run into the key hints" % name, clip[:3])
            fit = tv.evaluate("""() => Array.from(TV.current().root.querySelectorAll('.cn-card-word')).filter(w => w.scrollWidth > w.parentNode.clientWidth + 1).map(w => w.textContent)""")
            check(not fit, "layout %s: every card word fits its card" % name, fit[:5])

    def G():
        return tv.evaluate("CN.party.state()")

    def ids():
        g = G(); return {p["name"]: k for k, p in g["players"].items() if not p.get("gone")}

    def pid(n):
        return ids()[n]

    def nm(i):
        return G()["players"][i]["name"]

    def kind(n):
        return tv.evaluate("(id) => (CN.party.sent()[id] || {}).kind || null", pid(n))

    def join(n, code):
        p = phone(n)
        p.goto("%s/?r=%s&l=%s" % (HUB, code, LANG))
        p.fill("#name", n)
        p.tap("#go")
        return p

    def btns(p, text):
        return p.locator(".opts .btn:not(:disabled)").filter(has_text=re.compile("^" + re.escape(text)))

    def has(p, text, timeout=8):
        return wait(lambda: btns(p, text).count() > 0, timeout)

    def tap(p, text):
        ok = has(p, text)
        check(ok, "phone %s: button «%s» is there" % (p_name(p), text), p.inner_text("body")[:300] if not ok else "")
        if ok:
            btns(p, text).first.tap()
        p.wait_for_timeout(200)

    def p_name(p):
        for k, v in phones.items():
            if v is p:
                return k
        return "?"

    def kicker(p):
        return p.evaluate("() => { const k = document.querySelector('.prompt .kicker') || document.querySelector('.msg .title') || document.querySelector('.lobby .title'); return k ? k.textContent : ''; }")

    def body(p):
        return p.evaluate("() => document.querySelector('#view') ? document.querySelector('#view').innerText : ''")

    def typed(p, text):
        ok = wait(lambda: p.locator("#view input.input:not(:disabled)").count() == 1)
        check(ok, "phone %s: clue input is there" % p_name(p), body(p)[:200])
        p.fill("#view input.input", text)
        p.locator("#view form button.btn.primary").tap()
        p.wait_for_timeout(250)

    def page_to(p, text):
        for _ in range(8):
            if btns(p, text).count():
                return True
            more = p.locator(".opts .btn:not(:disabled)", has_text=TX("Ещё ▶", "More ▶"))
            if not more.count():
                wait(lambda: btns(p, text).count() or p.locator(".opts .btn:not(:disabled)", has_text=TX("Ещё ▶", "More ▶")).count(), 3)
                if btns(p, text).count():
                    return True
                more = p.locator(".opts .btn:not(:disabled)", has_text=TX("Ещё ▶", "More ▶"))
                if not more.count():
                    return False
            more.first.tap(); p.wait_for_timeout(300)
        return False

    def word(i):
        w = G()["R"]["words"][i]
        return w[0].upper() + w[1:]

    def find(color, skip=()):
        R = G()["R"]
        for i in range(25):
            if R["key"][i] == color and not R["open"][i] and i not in skip:
                return i
        return -1

    def team_of(n):
        return G()["players"][pid(n)]["team"]

    def cap_name(t):
        g = G(); return g["players"][g["caps"][t]]["name"]

    def guesser(t, skip=()):
        g = G()
        for i in g["order"]:
            p = g["players"][i]
            if p["team"] == t and not p.get("gone") and g["caps"][t] != i and p["name"] in phones and p["name"] not in skip:
                return p["name"]
        return None

    def valid_clue():
        return tv.evaluate("""(cands) => { const vis = CN.visibleWords(CN.party.state().R);
            for (const c of cands) { if (CN.checkClue(c, vis).ok) return c; } return null; }""", CANDIDATES)

    def pick_phone(n, i, confirm=True):
        p = phones[n]
        w = word(i)
        ok = page_to(p, w)
        check(ok, "phone %s: word «%s» found on the pages" % (n, w), body(p)[:200])
        btns(p, w).first.tap(); p.wait_for_timeout(250)
        if confirm:
            check(wait(lambda: TX("Открыть «%s»", "Open “%s”") % w in kicker(p)), "phone %s: asks «Открыть «%s»?»" % (n, w), kicker(p))
            tap(p, TX("Да, открыть", "Yes, open it"))
        check(wait(lambda: G()["R"]["open"][i]), "card «%s» is opened" % w)
        tv.wait_for_timeout(150)

    def secrecy(label):
        g = G(); R = g["R"]
        html = tv.evaluate("document.documentElement.outerHTML")
        closed = [i for i in range(25) if not R["open"][i]]
        leaked = tv.evaluate("""(closed) => closed.filter(i => { const c = document.querySelectorAll('.cn-game-screen:not([hidden]) .cn-card')[i];
            return !c || /cn-k-/.test(c.className); })""", closed)
        check(not leaked, "%s: closed cards on the TV carry no colour" % label, leaked[:5])
        check(html.count("cn-k-") == sum(1 for i in range(25) if R["open"][i]), "%s: the TV DOM has exactly one colour class per open card" % label,
              (html.count("cn-k-"), sum(R["open"])))
        trapw = word(R["key"].index("a"))
        for n, p in phones.items():
            if n not in ids():
                continue
            i = pid(n); b = body(p)
            if g["caps"].get(g["players"][i]["team"]) == i:
                # the new round's key view may still be on its way to the phone: give it a moment
                b = wait(lambda: (lambda t: t if TX("ВАШИ", "YOURS") in t and trapw in t else None)(body(p)), 6) or body(p)
                check(TX("ВАШИ", "YOURS") in b and trapw in b, "%s: captain %s sees the key (incl. the trap word)" % (label, n), b[:120])
            else:
                check(TX("ВАШИ", "YOURS") not in b and TX("МИРНЫЕ", "BYSTANDERS") not in b and TX("Мирные", "Bystanders") not in b and TX("Убийца", "Assassin") not in b and TX("УБИЙЦА", "ASSASSIN") not in b,
                      "%s: %s (not a captain) sees no key" % (label, n), b[:160])

    # ======================================================================= lobby
    print("\n[1] home -> lobby, QR, teams on phones, captain wish, kick")
    tv.goto("file://" + SRC + "hub=" + HUB)
    check(wait(lambda: TX("на связи", "connected") in hubchip(tv)), "home: hub detected")
    check(wait(lambda: tv.evaluate("CN.source") == "hub"), "word lists loaded from the hub pack", tv.evaluate("CN.source"))
    check(tv.evaluate("document.querySelector('[data-id=fest]').hidden"), "out of season: no festive tile")
    tvshot("01-home", pause=900)
    explore(tv, "home")
    check(fid(tv) == "play", "home: «Играть» is focused")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "OK opens the lobby")
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".cn-code").strip()))
    check(code, "room created, code %s" % code)
    tvshot("02-lobby-empty")
    tv.locator(".cn-qr").screenshot(path=os.path.join(TMP, "qr.png"))
    dec = subprocess.run(["node", os.path.join(os.path.dirname(__file__), "decode-qr.js"), os.path.join(TMP, "qr.png")], capture_output=True, text=True)
    check(dec.stdout.strip() == "%s/?r=%s&l=%s" % (HUB, code, LANG), "the QR code decodes to the join URL", dec.stdout + dec.stderr)
    check(tv.evaluate("document.querySelector('.cn-start').hasAttribute('data-disabled')"), "empty lobby: «Начать» is disabled")

    for n in NAMES:
        join(n, code)
    check(wait(lambda: tv.locator(".cn-player").count() == 6), "six players on the TV")
    check(wait(lambda: all(btns(p, TX("Красные", "Red")).count() for p in phones.values())), "phones show the team choice")
    check(tv.evaluate("document.querySelector('.cn-start').hasAttribute('data-disabled')") is False, "six players without teams: can start (auto-placed)")
    shot(phones["Аня"], "p01-team-choice")
    for n in RED:
        tap(phones[n], TX("Красные", "Red"))
    for n in BLUE:
        tap(phones[n], TX("Синие", "Blue"))
    check(wait(lambda: all(team_of(n) == "r" for n in RED) and all(team_of(n) == "b" for n in BLUE)), "teams picked on the phones")
    tap(phones["Аня"], TX("Хочу быть капитаном", "I want to be captain"))
    tap(phones["Дима"], TX("Хочу быть капитаном", "I want to be captain"))
    check(wait(lambda: G()["caps"] == {"r": pid("Аня"), "b": pid("Дима")}), "captain wishes recorded", G()["caps"])
    check(wait(lambda: TX("капитан", "captain") in kicker(phones["Аня"])), "Аня's phone says she is the captain", kicker(phones["Аня"]))
    check(has(phones["Аня"], TX("Не хочу быть капитаном", "I don't want to be captain")), "a captain can step down")
    check(wait(lambda: tv.locator(".cn-col--r .cn-player").count() == 3 and tv.locator(".cn-col--b .cn-player").count() == 3), "TV shows 3 + 3 in the team columns")
    check(tv.locator(".cn-player.is-cap").count() == 2, "TV marks two captains")
    join("Гость", code)
    check(wait(lambda: tv.locator(".cn-player").count() == 7), "a guest joins (no team yet)")
    check(wait(lambda: tv.locator(".cn-free .cn-player").count() == 1), "the guest is shown as «Без команды»")
    shot(phones["Аня"], "p02-team-captain")
    check(goto_id(tv, "p-" + pid("Гость")), "host can focus the guest's chip")
    press(tv, "Enter"); tv.wait_for_timeout(300)
    check(tv.evaluate("TV.dialogOpen()"), "OK on a player opens the menu")
    tvshot("03-lobby-player-menu", layout=False)
    goto_text(tv, TX("Удалить из игры", "Remove from the game"))
    press(tv, "Enter")
    check(wait(lambda: tv.locator(".cn-player").count() == 6), "«Удалить из игры» removes the guest")
    check(wait(lambda: not phones["Гость"].locator("#join").is_hidden()), "the kicked phone is back on the join screen")
    phones.pop("Гость")
    tvshot("04-lobby")
    explore(tv, "lobby")

    # options screen
    check(goto_id(tv, "options"), "focus the options card"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "options"), "options screen opens")
    tvshot("05-options")
    explore(tv, "options")
    press(tv, "Escape")
    check(wait(lambda: screen(tv) == "lobby"), "Back returns to the lobby")

    # ========================================================================= R1
    print("\n[2] round 1: secrecy, clue checks, guesses with confirmation, number + 1")
    check(goto_id(tv, "start"), "focus «Начать игру»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "game"), "the round starts")
    g = G(); R = g["R"]
    T = R["turn"]; O = "b" if T == "r" else "r"
    first1 = R["first"]
    words1 = list(R["words"])
    check(R["key"].count(T) == 9 and R["key"].count(O) == 8 and R["key"].count("n") == 7 and R["key"].count("a") == 1, "key: 9 / 8 / 7 / 1")
    capT, capO = cap_name(T), cap_name(O)
    check(wait(lambda: kind(capT) == "clue" and kind(capO) == "key"), "captains got their views (clue input / key)")
    gT, gO = guesser(T), guesser(O)
    check(wait(lambda: TX("Капитан думает", "The captain is thinking") in kicker(phones[gT])), "the guessers of the first team wait for the clue", kicker(phones[gT]))
    check(wait(lambda: phones[capT].locator("#view input.input").count() == 1), "captain's phone shows the clue input")
    secrecy("R1 start")
    tvshot("10-game-clue", pause=700)
    shot(phones[capT], "p10-captain-clue")
    shot(phones[capO], "p11-captain-key")
    shot(phones[gT], "p12-guesser-wait")
    explore(tv, "game (clue phase)")

    pc = phones[capT]
    bw = R["words"][0]
    typed(pc, bw)
    check(wait(lambda: TX("лежит на поле", "is on the board") in kicker(pc)), "a board word is refused", kicker(pc))
    shot(pc, "p13-clue-refused")
    typed(pc, TX("две подсказки", "two clues"))
    check(wait(lambda: TX("одно слово", "one word") in kicker(pc)), "two words are refused", kicker(pc))
    stem_word = tv.evaluate("""() => { const R = CN.party.state().R; for (let i = 0; i < 25; i++) { const w = R.words[i];
        if (w.indexOf(' ') < 0 && w.indexOf('-') < 0 && CN.stem(w).length >= 4) return CN.stem(w) + '%s'; } return null; }""" % TX('овый', 'ish'))
    typed(pc, stem_word)
    check(wait(lambda: TX("Похоже на", "Looks like") in kicker(pc)), "same root «%s» -> warning" % stem_word, kicker(pc))
    shot(pc, "p14-clue-same-root")
    tap(pc, TX("Другое слово", "Another word"))
    check(wait(lambda: pc.locator("#view input.input").count() == 1), "«Другое слово» returns to the input")
    typed(pc, stem_word)
    tap(pc, TX("Отправить «%s»", "Send “%s”") % (stem_word[0].upper() + stem_word[1:]))
    check(wait(lambda: TX("сколько слов", "how many words") in kicker(pc)), "override -> the number step", kicker(pc))
    tap(pc, TX("Другое слово", "Another word"))
    check(wait(lambda: pc.locator("#view input.input").count() == 1), "number step «Другое слово» returns to the input")
    clue1 = valid_clue()
    typed(pc, clue1)
    check(wait(lambda: TX("сколько слов", "how many words") in kicker(pc)), "a good word -> number step", kicker(pc))
    shot(pc, "p15-clue-number")
    tap(pc, "2")
    check(wait(lambda: G()["R"]["phase"] == "guess"), "clue «%s · 2» given" % clue1)
    R = G()["R"]
    check(R["left"] == 3 and R["clue"]["word"] == clue1 and R["clue"]["num"] == 2, "3 guesses allowed", R["clue"])
    check(wait(lambda: tv.inner_text(".cn-clue-word") == clue1.upper() and tv.inner_text(".cn-clue-num") == "2"), "TV shows the clue big", tv.inner_text(".cn-clue"))
    check(wait(lambda: kind(gT) == "words" and kind(gO) == "wait" and kind(capT) == "key"), "guessers of the team get the words, the others wait")
    check(wait(lambda: (TX("Подсказка: ", "Clue: ") + clue1.upper()) in kicker(phones[gT])), "guesser sees the clue", kicker(phones[gT]))
    check(wait(lambda: clue1.upper() in body(phones[gO])), "the other team sees the clue too", body(phones[gO])[:100])
    check(btns(phones[gT], TX("Закончить ход", "End the turn")).count() == 0, "no «Закончить ход» before the first guess")
    check(tv.evaluate("document.querySelector('[data-id=end]').hasAttribute('data-disabled')"), "TV: «Закончить ход» disabled before the first guess")
    shot(phones[gT], "p16-guesser-words")
    shot(phones[capT], "p17-captain-key-guess")
    tvshot("11-game-guess", pause=600)
    explore(tv, "game (guess phase)")

    a = find(T)
    p = phones[gT]
    page_to(p, word(a)); btns(p, word(a)).first.tap()
    check(wait(lambda: G()["R"]["pending"] and G()["R"]["pending"]["idx"] == a), "a tap marks the word as pending")
    check(wait(lambda: tv.evaluate("(i) => document.querySelectorAll('.cn-card')[i].classList.contains('is-pending')", a)), "TV highlights the word being considered")
    check(gT in tv.inner_text(".cn-clue-note"), "TV says who is choosing", tv.inner_text(".cn-clue-note"))
    shot(p, "p18-guesser-confirm")
    tvshot("12-game-pending", pause=300)
    tap(p, TX("Нет, назад", "No, back"))
    check(wait(lambda: G()["R"]["pending"] is None and kind(gT) == "words"), "«Нет, назад» cancels")
    pick_phone(gT, a)
    check(wait(lambda: tv.evaluate("(i) => document.querySelectorAll('.cn-card')[i].classList.contains('cn-k-' + CN.party.state().R.key[i])", a)), "TV shows the colour of the opened card")
    check(G()["R"]["left"] == 2 and G()["R"]["turn"] == T, "own word: 2 guesses left, still our turn")
    check(wait(lambda: has(phones[gT], TX("Закончить ход", "End the turn"))), "after a guess the phone offers «Закончить ход»")
    tvshot("13-game-opened", pause=700)
    secrecy("R1 after a guess")

    # phone reload mid-guess
    phones[gT].reload()
    check(wait(lambda: (TX("Подсказка: ", "Clue: ") + clue1.upper()) in kicker(phones[gT]), 10), "phone reload: the words view comes back")
    g2 = guesser(T, skip=(gT,))
    pick_phone(g2 or gT, find(T))
    pick_phone(gT, find(T))
    check(wait(lambda: G()["R"]["turn"] == O and G()["R"]["phase"] == "clue"), "third own word with clue 2 -> the turn passes (number + 1)")
    check(S_remaining(G()["R"], T) == 6, "the team has 6 agents left")

    print("\n[3] the other team: typed number, neutral ends the turn")
    pco = phones[capO]
    check(wait(lambda: kind(capO) == "clue"), "the other captain gets the clue input")
    clue2 = valid_clue()
    typed(pco, clue2 + " 1")
    check(wait(lambda: G()["R"]["phase"] == "guess" and G()["R"]["clue"]["num"] == 1), "«слово 1» goes straight to guessing")
    pick_phone(gO, find("n"))
    check(wait(lambda: G()["R"]["turn"] == T and G()["R"]["phase"] == "clue"), "a neutral card ends the turn")

    print("\n[4] clue spoken aloud, pick with the remote, «Закончить ход» on the TV")
    check(goto_id(tv, "spoken"), "focus «Подсказка вслух»"); press(tv, "Enter")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()")), "number dialog opens")
    tvshot("14-spoken-dialog", layout=False)
    press(tv, "ArrowRight"); press(tv, "Enter")
    check(wait(lambda: G()["R"]["phase"] == "guess" and G()["R"]["clue"]["num"] == 2 and G()["R"]["clue"]["spoken"]), "spoken clue · 2")
    check(wait(lambda: TX("ВСЛУХ", "SPOKEN") in kicker(phones[gT])), "phones say the clue was spoken", kicker(phones[gT]))
    a = find(T)
    wait(lambda: not tv.evaluate("TV.dialogOpen()"), 3)
    check(wait(lambda: goto_id(tv, "c%d" % a), 4), "remote: focus the card «%s»" % word(a), fid(tv))
    press(tv, "Enter")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()")), "OK on a card asks to confirm")
    tvshot("15-remote-confirm", layout=False)
    press(tv, "Enter")
    check(wait(lambda: G()["R"]["open"][a]), "remote pick opens the card")
    check(G()["R"]["turn"] == T and G()["R"]["left"] == 2, "still our turn after an own word")
    wait(lambda: not tv.evaluate("TV.dialogOpen()") and not tv.evaluate("document.querySelector('.cn-game-screen:not([hidden]) [data-id=end]').hasAttribute('data-disabled')"), 4)
    check(wait(lambda: goto_id(tv, "end"), 4), "focus «Закончить ход»", fid(tv)); press(tv, "Enter")
    check(wait(lambda: G()["R"]["turn"] == O and G()["R"]["phase"] == "clue"), "«Закончить ход» on the TV passes the turn")

    print("\n[5] TV reload mid-round (resume), late joiner, captain kicked mid-round")
    before = G()
    tv.reload()
    check(wait(lambda: TX("на связи", "connected") in hubchip(tv), 10), "TV reload: home again, hub found")
    check(wait(lambda: TX("Продолжить", "Continue") in tv.inner_text("[data-id=play] .tv-tile-sub")), "home offers to continue", tv.inner_text("[data-id=play] .tv-tile-sub"))
    tvshot("16-home-continue")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "game", 10), "the round comes back by itself")
    after = G()
    check(after["R"]["open"] == before["R"]["open"] and after["R"]["turn"] == O and after["code"] == before["code"], "same room, same board state after the TV reload")
    check(wait(lambda: kind(capO) == "clue" and phones[capO].locator("#view input.input").count() == 1, 10), "the captain's clue input is back after the TV reload")
    join("Жора", code)
    check(wait(lambda: "Жора" in ids()), "a late joiner gets in")
    lt = team_of("Жора")
    check(lt in ("r", "b"), "the late joiner is put in a team (%s)" % lt)
    check(wait(lambda: kind("Жора") in ("wait", "words")), "the late joiner gets a round view", kind("Жора"))
    # kick the captain of O
    press(tv, "Escape")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()")), "Back pauses the round")
    tvshot("17-pause", layout=False)
    explore(tv, "pause dialog")
    goto_text(tv, TX("Команды и капитаны", "Teams and captains")); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "pause -> teams (lobby)")
    tvshot("18-lobby-midround")
    old_cap = capO
    check(goto_id(tv, "p-" + pid(old_cap)), "focus the captain %s" % old_cap); press(tv, "Enter")
    goto_text(tv, TX("Удалить из игры", "Remove from the game")); press(tv, "Enter")
    check(wait(lambda: old_cap not in ids()), "captain %s removed" % old_cap)
    new_cap = cap_name(O)
    check(new_cap != old_cap, "a new captain %s is chosen" % new_cap)
    check(wait(lambda: kind(new_cap) == "clue" and phones[new_cap].locator("#view input.input").count() == 1), "the new captain gets the key + clue input")
    check(wait(lambda: TX("ВАШИ", "YOURS") in body(phones[new_cap])), "the new captain sees the key")
    capO = new_cap
    check(goto_id(tv, "start"), "focus «Вернуться в раунд»")
    check(TX("Вернуться", "Back to round") in tv.inner_text("[data-id=start]"), "lobby offers to return to the round")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "game"), "back in the round")

    print("\n[6] ∞ clue: the team finds all its agents")
    clue3 = valid_clue()
    typed(phones[capO], clue3)
    tap(phones[capO], TX("∞ без счёта", "∞ unlimited"))
    check(wait(lambda: G()["R"]["phase"] == "guess" and G()["R"]["left"] == -1), "∞ clue: no limit")
    check(wait(lambda: tv.inner_text(".cn-clue-num") == "∞"), "TV shows ∞")
    gO = guesser(O)
    while G()["phase"] == "round":
        i = find(O)
        if i < 0:
            break
        pick_phone(gO, i)
    check(wait(lambda: screen(tv) == "result", 8), "the result screen opens")
    g = G()
    check(g["R"]["winner"] == O and g["R"]["how"] == "all", "team %s won by finding all agents" % O)
    check(g["wins"][O] == 1 and g["wins"][T] == 0, "match score 1:0")
    check(tv.evaluate("document.querySelectorAll('.cn-result-screen .cn-card[class*=cn-k-]').length") == 25, "result: the whole key is shown")
    check(wait(lambda: TX("Победа!", "You win!") in kicker(phones[gO])), "winners' phones: «Победа!»", kicker(phones[gO]))
    check(wait(lambda: TX("Победа", "Win") in kicker(phones[gT]) and kind(gT) == "over"), "losers' phones show who won", kicker(phones[gT]))
    tvshot("20-result", pause=900)
    shot(phones[gO], "p20-winner")
    shot(phones[gT], "p21-loser")
    explore(tv, "result")

    # ========================================================================= R2
    print("\n[7] round 2: new words, rotated captains, phone «Закончить ход», the trap -> match over")
    caps_before = dict(G()["caps"])
    # 1.1.0: «Следующий раунд» on the phones too (not «Команды»); a majority starts it
    lab = lambda p: p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
    want = ["Next round" if LANG == "en" else "Следующий раунд"]
    check(wait(lambda: sum(1 for p in phones.values() if lab(p) == want) >= 3), "result: «Следующий раунд» on the phones")
    check(("From phones: 0 of " if LANG == "en" else "С телефонов: 0 из ") in tv.inner_text(".cn-vote"), "result: the vote line on the TV")
    for p in phones.values():
        if screen(tv) == "game":
            break
        if lab(p) == want:
            p.locator("#view .nextbox .btn").tap(); time.sleep(0.5)
    check(wait(lambda: screen(tv) == "game" and G()["R"]["n"] == 2), "round 2 starts (most phones pressed)")
    g = G(); R = g["R"]
    check(not set(R["words"]) & set(words1), "round 2 words do not repeat round 1")
    check(R["first"] != first1, "the other team starts round 2")
    check(g["caps"]["r"] != caps_before["r"] and g["caps"]["b"] != caps_before["b"], "captains rotated", (caps_before, g["caps"]))
    T = R["turn"]; O = "b" if T == "r" else "r"
    capT = cap_name(T); gT = guesser(T)
    check(wait(lambda: kind(capT) == "clue"), "new captain %s gets the clue input" % capT)
    secrecy("R2 start")
    typed(phones[capT], valid_clue() + " 3")
    check(wait(lambda: G()["R"]["phase"] == "guess"), "clue given")
    pick_phone(gT, find(T))
    tap(phones[gT], TX("Закончить ход", "End the turn"))
    check(wait(lambda: G()["R"]["turn"] == O), "«Закончить ход» on a phone passes the turn")
    capO = cap_name(O); gO = guesser(O)
    typed(phones[capO], valid_clue() + " 1")
    check(wait(lambda: G()["R"]["phase"] == "guess"), "clue given")
    trap_i = G()["R"]["key"].index("a")
    pick_phone(gO, trap_i)
    check(wait(lambda: screen(tv) == "result", 8), "the trap ends the round")
    g = G()
    check(g["R"]["winner"] == T and g["R"]["how"] == "trap", "the trap: the other team wins")
    mo = g["wins"][T] >= 2 or g["wins"][O] >= 2
    tvshot("21-result-trap", pause=900)
    shot(phones[gO], "p22-trap-loser")
    if not mo:
        check(goto_id(tv, "next"), "focus «Следующий раунд»"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "game" and G()["R"]["n"] == 3), "round 3 starts")
        R = G()["R"]; T = R["turn"]
        typed(phones[cap_name(T)], valid_clue() + " 1")
        wait(lambda: G()["R"]["phase"] == "guess")
        pick_phone(guesser(T), G()["R"]["key"].index("a"))
        check(wait(lambda: screen(tv) == "result", 8), "the trap again")
        tvshot("22-result-match", pause=900)
    g = G()
    check(max(g["wins"].values()) == 2, "match over at 2 wins", g["wins"])
    check(TX("Матч за", "win the match") in tv.inner_text(".cn-result-title"), "result says who won the match", tv.inner_text(".cn-result-title"))
    check(TX("Новый матч", "New match") in tv.inner_text("[data-id=next]"), "«Новый матч» offered")
    check(wait(lambda: TX("Матч окончен", "Match over") in body(phones[gT])), "phones say the match is over", body(phones[gT])[:120])
    press(tv, "Enter") if fid(tv) == "next" else (goto_id(tv, "next"), press(tv, "Enter"))
    check(wait(lambda: screen(tv) == "game" and G()["R"]["n"] == 1 and G()["wins"] == {"r": 0, "b": 0}), "new match: round 1, score 0:0")

    # ========================================================================= R3
    print("\n[8] enemy card, turn timer, pause -> abort round, close room")
    R = G()["R"]; T = R["turn"]; O = "b" if T == "r" else "r"
    check(fid(tv) == "pause", "a new round focuses «Пауза» on the TV", fid(tv))
    typed(phones[cap_name(T)], valid_clue() + " 2")
    check(wait(lambda: G()["R"]["phase"] == "guess"), "clue given")
    left_o = S_remaining(G()["R"], O)
    pick_phone(guesser(T), find(O))
    check(wait(lambda: G()["R"]["turn"] == O and G()["R"]["phase"] == "clue"), "an enemy card ends the turn")
    check(S_remaining(G()["R"], O) == left_o - 1, "and counts for the other team")
    check(wait(lambda: TX("соперников", "rival") in tv.evaluate("(document.querySelector('.tv-toast') || {}).textContent || ''"), 3), "TV says it was the other team's agent")
    T, O = O, T
    tv.evaluate("CN.party.state().R.timer = 60")
    typed(phones[cap_name(T)], valid_clue() + " 2")
    check(wait(lambda: G()["R"]["phase"] == "guess" and G()["R"]["endsAt"] > 0), "timer started with the clue")
    check(wait(lambda: re.match(r"^\d:\d\d$", tv.inner_text(".cn-timer"))), "TV shows the countdown", tv.inner_text(".cn-timer"))
    tvshot("23-game-timer", pause=300)
    tv.evaluate("CN.party.state().R.endsAt = Date.now() + 1200")
    check(wait(lambda: G()["R"]["turn"] != T, 6), "time is up -> the turn passes")
    press(tv, "Escape")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()")), "pause")
    goto_text(tv, TX("Прервать раунд", "Stop the round")); press(tv, "Enter")
    tv.wait_for_timeout(300)
    goto_text(tv, TX("Прервать", "Stop it")); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "result"), "aborted round -> result screen")
    check(TX("Без победителя", "No winner") in tv.inner_text(".cn-result-title"), "no winner shown")
    check(G()["wins"] == {"r": 0, "b": 0}, "abort counts for nobody")
    tvshot("24-result-aborted", pause=500)
    check(goto_id(tv, "lobby"), "focus «Команды»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")
    check(wait(lambda: kind(gT) == "team"), "phones are back on the team choice")
    press(tv, "Escape")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()")), "Back asks to close the room")
    goto_text(tv, TX("Закрыть и выйти", "Close and exit")); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "home"), "room closed -> home")
    check(wait(lambda: all(not p.locator("#join").is_hidden() or "заверш" in p.inner_text("body").lower() for p in phones.values()), 8), "phones leave the game")
    st = tv.evaluate("TV.store.get('stats', {})")
    check(st.get("rounds", 0) >= 2 and st.get("trap", 0) >= 1, "stats saved", st)
    browser.close()


def S_remaining(R, t):
    return sum(1 for i in range(25) if R["key"][i] == t and not R["open"][i])


if __name__ == "__main__":
    main()
