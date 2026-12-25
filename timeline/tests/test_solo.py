#!/usr/bin/env python3
"""«Хронология» — solo modes end to end, keyboard only, hub absent.

    python3 tests/test_solo.py            # ~4 min; writes screenshots to shots/
"""
import json
import subprocess
import sys

from playwright.sync_api import sync_playwright

from common import GAME, KIT, OFF_SEASON, SHOTS, check, clock_script, cur, explore, focus_text, look, passed, screen, url, T, EN, LANG

DEAD_HUB = "http://127.0.0.1:8959"          # nothing listens here: "hub absent"
errors = []
requests = []

JS_STATE = """() => { const s = Timeline.debug(); if (!s) return null;
  let r = 0; if (s.cur) { while (r < s.line.length && s.line[r].y < s.cur.y) r++; }
  return { busy: s.busy, over: s.over, gap: s.gap, right: r, n: s.line.length, lives: s.lives, score: s.score, turn: s.turn,
           cur: s.cur ? s.cur.id : null, curYear: s.cur ? s.cur.y : null, deck: s.deck.map(d => d.id), line: s.line.map(d => d.y), first: s.line.map(d => d.id) }; }"""


JS_FIT = """() => {
  const out = {hand: [], strip: [], party5: [], party4: [], sizes: {}};
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden'; TV.current().root.appendChild(host);
  Timeline.pool('all').forEach(it => {
    const cur = document.createElement('div'); cur.className = 'tl-cur'; host.appendChild(cur);
    const main = document.createElement('div'); main.className = 'tl-cur-main'; cur.appendChild(main);
    const yr = document.createElement('div'); yr.className = 'tl-cur-year'; cur.appendChild(yr);
    Timeline.fillHand(main, it);
    let h = 0; for (const c of main.children) h += c.offsetHeight;
    const fs = parseFloat(getComputedStyle(main.querySelector('.tl-cur-text')).fontSize);
    out.sizes[fs] = (out.sizes[fs] || 0) + 1;
    const sub = main.querySelector('.tl-cur-sub');
    if (h + 16 > main.clientHeight - 40 + 16 * main.children.length || (sub && sub.scrollWidth > sub.clientWidth)) out.hand.push(it.t + ' | ' + (it.d || '') + ' @' + fs);
    host.removeChild(cur);
    const card = Timeline.cardNode(it); card.style.position = 'relative'; host.appendChild(card);
    card.querySelectorAll('.tl-card-text, .tl-card-sub').forEach(t => { if (t.scrollHeight > t.clientHeight + 2) out.strip.push(it.t + ' | ' + t.className); });
    if (card.scrollHeight > card.clientHeight + 2) out.strip.push('CARD OVERFLOW ' + it.t);
    host.removeChild(card);
    [[326, 'party5'], [414, 'party4']].forEach(a => {
      [false, true].forEach(open => {
        const c = Timeline.partyCard(it, a[0], 'А', open); c.style.position = 'relative'; host.appendChild(c);
        c.querySelectorAll('.pt-card-text, .pt-card-sub').forEach(t => { if (t.scrollHeight > t.clientHeight + 2) out[a[1]].push(it.t + ' | ' + t.className); });
        if (c.scrollHeight > c.clientHeight + 2) out[a[1]].push('CARD OVERFLOW ' + (c.scrollHeight - c.clientHeight) + ' ' + it.t + ' | ' + (it.d || ''));
        const hd = c.querySelector('.pt-card-head'); if (hd.scrollWidth > hd.clientWidth + 1) out[a[1]].push('HEAD ' + it.t);
        host.removeChild(c);
      });
    });
  });
  return out; }"""


def state(page):
    return page.evaluate(JS_STATE)


def ready(page):
    page.wait_for_function("() => { const s = Timeline.debug(); return s && !s.busy && s.cur; }", timeout=15000)
    return state(page)


def place(page, good=True):
    """Move the slot with arrows to the right (or a wrong) gap and press OK."""
    st = ready(page)
    target = st["right"] if good else (st["right"] + 1 if st["right"] < st["n"] else st["right"] - 1)
    gap = st["gap"]
    while gap < target:
        page.keyboard.press("ArrowRight"); gap += 1
    while gap > target:
        page.keyboard.press("ArrowLeft"); gap -= 1
    check_gap = page.evaluate("() => Timeline.debug().gap")
    assert check_gap == target, "slot did not reach the target gap (%s != %s)" % (check_gap, target)
    page.keyboard.press("Enter")
    return st


def visible_neighbours(page):
    """The slot and its two neighbours must be fully inside the safe area and not overlap."""
    page.wait_for_timeout(600)          # let the line finish sliding
    return page.evaluate("""() => {
      const s = Timeline.debug(), g = Timeline.game, out = { ok: true, why: [] };
      const slot = g.slot.getBoundingClientRect();
      if (Math.abs((slot.left + slot.right) / 2 - 960) > 8) { out.ok = false; out.why.push('slot not centred'); }
      [s.line[s.gap - 1], s.line[s.gap]].forEach((it, k) => {
        if (!it) return;
        const el = g.cards[it.id], r = el.getBoundingClientRect();
        if (r.left < 96 || r.right > 1824) { out.ok = false; out.why.push('neighbour outside safe area ' + r.left + '..' + r.right); }
        if (!el.classList.contains('is-near')) { out.ok = false; out.why.push('neighbour not highlighted'); }
        if (k === 0 && r.right > slot.left - 10) { out.ok = false; out.why.push('left neighbour overlaps slot'); }
        if (k === 1 && r.left < slot.right + 10) { out.ok = false; out.why.push('right neighbour overlaps slot'); }
        const t = el.querySelector('.tl-card-text'); if (t.scrollHeight > t.clientHeight + 2) { out.why.push('text clamped: ' + it.t); }
      });
      const mark = g.map.querySelector('.tl-map-mark'); if (!mark) { out.ok = false; out.why.push('no map marker'); }
      out.ticks = g.map.querySelectorAll('.tl-map-tick').length; out.labels = g.map.querySelectorAll('.tl-map-year').length;
      const labs = Array.prototype.map.call(g.map.querySelectorAll('.tl-map-year'), e => e.getBoundingClientRect());
      for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) if (labs[i].left < labs[j].right - 1 && labs[j].left < labs[i].right - 1) { out.ok = false; out.why.push('map labels overlap'); }
      out.near = g.map.querySelectorAll('.tl-map-year.is-near').length;
      return out; }""")


def lang_switch(browser):
    """BRIEF3: English on first launch, the switch on home and in settings, the choice survives a restart."""
    print("language: default, switch, persistence (no ?lang in the address)")
    base = (GAME / "src" / "index.html").as_uri() + "?hub=" + DEAD_HUB
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.goto(base)
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")

    def reach(want, moves):
        for m in moves:
            if page.evaluate("() => TV.focused() && TV.focused().getAttribute('data-id')") == want:
                return True
            page.keyboard.press(m); page.wait_for_timeout(60)
        return page.evaluate("() => TV.focused() && TV.focused().getAttribute('data-id')") == want
    check(page.evaluate("() => TV.lang") == "en" and "Play" in page.inner_text('[data-id="play"]'), "first launch: English")
    check(reach("lang", ["ArrowDown"] * 4 + ["ArrowRight"] * 2 + ["ArrowDown"] * 3) and "Language: English" in focus_text(page), "home: arrows reach «Language: English»")
    page.keyboard.press("Enter")
    page.wait_for_function("() => window.TV && TV.lang === 'ru' && TV.current() && TV.current().name === 'home'", timeout=8000)
    check(page.evaluate("() => localStorage.getItem('tv.lang')") == "ru" and "Играть" in page.inner_text('[data-id="play"]'), "after the switch: Russian, tv.lang = ru")
    page.reload()
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    check(page.evaluate("() => TV.lang") == "ru" and page.evaluate("() => document.documentElement.lang") == "ru", "Russian survives a restart")
    check(reach("settings", ["ArrowDown"] * 4 + ["ArrowLeft"] * 2 + ["ArrowDown"] * 3), "home: arrows reach «Настройки»")
    page.keyboard.press("Enter"); page.wait_for_timeout(300)
    check(screen(page) == "settings" and reach("lang", ["ArrowUp"] * 3) and "Язык: Русский" in focus_text(page), "settings: the language switch is above «Звук»")
    page.keyboard.press("Enter")
    page.wait_for_function("() => window.TV && TV.lang === 'en' && TV.current()", timeout=8000)
    page.reload()
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    check(page.evaluate("() => TV.lang") == "en" and page.evaluate("() => localStorage.getItem('tv.lang')") == "en", "back to English, survives a restart")
    ctx.close()


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(GAME)], stdout=subprocess.DEVNULL)

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx.add_init_script(clock_script(OFF_SEASON))     # out of the New Year season: the classic layout
        page = ctx.new_page()
        ok_noise = ("Scripts may close only the windows", "ERR_CONNECTION_REFUSED")
        page.on("console", lambda m: errors.append("console.%s: %s" % (m.type, m.text))
                if m.type in ("error", "warning") and not any(x in m.text for x in ok_noise) else None)
        page.on("pageerror", lambda e: errors.append("pageerror: %s" % e))
        page.on("request", lambda r: requests.append(r.url))

        page.goto(url(DEAD_HUB))
        page.evaluate("() => localStorage.clear()")
        page.reload()
        page.wait_for_timeout(600)

        print("0.3.0 upgrade: the gone «Спорт» hall and an old version-1 pack in the cache")
        page.evaluate("""() => {
            TV.store.set('rec', {sport: 40, world: 5});
            TV.store.set('lastCat', 'sport');
            TV.store.set('partyPrefs', {cat: 'sport', rounds: 7});
            localStorage.setItem('party:pack:timeline_events', JSON.stringify({at: Date.now(), data: {version: 1, categories: [],
                items: [{id: 'Q1', t: 'Малоизвестный пакт о чём-то', y: 1934, c: 'world', n: 40}]}}));
        }""")
        page.reload()
        page.wait_for_function("() => Timeline.src.loaded === true", timeout=8000)
        check(page.evaluate("() => TV.store.get('rec')") == {"world": 5}, "the old sport record is dropped, the others are kept")
        check(page.evaluate("() => TV.store.get('lastCat') === 'all' && TV.store.get('partyPrefs').cat === 'all' && TV.store.get('partyPrefs').rounds === 7"),
              "a saved «Спорт» hall choice falls back to «Всё вместе»")
        check(page.evaluate("() => Timeline.src.source") == "bundled" and page.evaluate("() => Timeline.src.extra") == 0,
              "a cached version-1 pack (with the old niche items) is ignored")
        check(page.evaluate("() => Timeline.pool('world').every(it => it.t.indexOf('пакт') < 0)"), "no pact from the old cache in «Всемирная история»")
        page.evaluate("() => localStorage.clear()")
        page.reload()
        page.wait_for_timeout(600)

        print("home")
        box = page.evaluate("() => { const r = document.querySelector('.tv-stage').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }")
        check(box == [0, 0, 1920, 1080], "stage is exactly 1920x1080 at 1:1")
        check(screen(page) == "home" and T("Играть") in focus_text(page), "starts on home, «Играть» focused")
        page.wait_for_function("() => Timeline.hub.ok === false", timeout=6000)
        check(T("Недоступно") in page.inner_text('[data-id="party"]'), "phone mode is marked unavailable when the hub is absent")
        look(page, "01-home")
        explore(page, "home")
        NB = page.evaluate("() => (TV.lang === 'en' ? TIMELINE_BUNDLED_EN : TIMELINE_BUNDLED).items.length")
        check(page.evaluate("() => Timeline.src.source") == "bundled" and page.evaluate("() => Timeline.src.bundled") == NB and NB >= (500 if EN else 600),
              "data: the whole bundled set of %d events is in use" % NB)
        cats = page.evaluate("() => Timeline.cats().map(c => c.id)")
        check(cats == (["all", "britain", "world", "science", "cinema", "music", "space", "tvshows"] if EN else ["all", "russia", "world", "science", "cinema", "music", "space", "reality"]),
              "halls: «Спорт» is gone, «Русские реалити» is in (English: British history and Reality TV instead) (%s)" % cats)
        RH = "tvshows" if EN else "reality"
        check(page.evaluate("() => Timeline.catName('%s')" % RH) == T("Русские реалити") and page.evaluate("() => Timeline.uniqueYears(Timeline.pool('%s')).length" % RH) >= 20,
              "«Русские реалити» has cards over 20+ different years")

        print("every bundled card fits its label")
        fit = page.evaluate(JS_FIT)
        check(fit["hand"] == [], "all %d texts fit the card in hand (font sizes used: %s)" % (NB, fit["sizes"]), fit["hand"][:5])
        check(fit["strip"] == [], "all %d texts fit a card on the line without being cut" % NB, fit["strip"][:5])
        check(fit["party4"] == [] and fit["party5"] == [], "all %d texts fit the party cards (4 and 5 in a row)" % NB, (fit["party4"] + fit["party5"])[:5])

        print("phone mode without the hub")
        page.keyboard.press("ArrowDown")
        check(T("С телефонами") in focus_text(page), "Down -> «С телефонами»")
        page.keyboard.press("Enter")
        page.wait_for_function("() => TV.dialogOpen()", timeout=6000)
        check(T("Хаб не отвечает") in page.inner_text(".tv-dialog-title"), "OK on the phone mode explains that the hub is unreachable")
        look(page, "02-home-hub-down")
        page.keyboard.press("Escape")
        check(not page.evaluate("() => TV.dialogOpen()") and screen(page) == "home", "Back closes the explanation")

        print("how to play")
        page.keyboard.press("ArrowRight")
        check(T("Как играть") in focus_text(page), "Right -> «Как играть»")
        page.keyboard.press("Enter")
        check(screen(page) == "how", "how-to screen")
        look(page, "03-how")
        explore(page, "how")
        page.keyboard.press("Enter")
        check(screen(page) == "home", "«Понятно» returns home")

        print("settings")
        page.keyboard.press("ArrowDown")
        if page.evaluate("() => TV.focused().getAttribute('data-id')") == "lang":
            check(T("Язык: Русский", "Language: English") in focus_text(page), "Down from «Как играть» -> the language switch")
            page.keyboard.press("ArrowLeft")
        check(T("Настройки") in focus_text(page), "Down (Left) -> «Настройки»")
        page.keyboard.press("Enter")
        check(screen(page) == "settings", "settings screen")
        page.wait_for_function("() => Timeline.hub.ok === false && !Timeline.hub.checking")
        page.wait_for_timeout(300)
        look(page, "04-settings")
        explore(page, "settings")
        check(T("Не отвечает") in page.inner_text('[data-id="hub"]'), "settings show the hub as not answering")
        check(str(NB) in page.inner_text('[data-id="data"]'), "settings show the bundled data set size")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.sound()") is False and T("Выключен") in page.inner_text('[data-id="sound"]'), "OK toggles the sound off")
        check(T("Звук") in focus_text(page), "focus stays on the toggled row")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.sound()") is True, "and on again")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back from settings")

        print("halls")
        page.keyboard.press("ArrowUp"); page.keyboard.press("ArrowUp"); page.keyboard.press("ArrowLeft")
        check(T("Играть") in focus_text(page), "back on «Играть»")
        page.keyboard.press("Enter")
        check(screen(page) == "halls", "hall selection")
        check(page.locator(".halls-grid .tv-tile").count() == 8, "8 halls: all + 7 categories")
        look(page, "05-halls")
        explore(page, "halls")

        print("classic game: layout with 3, 8 and 15 cards")
        page.keyboard.press("Enter")
        check(screen(page) == "game", "OK starts the classic game in «Всё вместе»")
        st = ready(page)
        check(st["n"] == 1 and st["lives"] == 3 and st["turn"] == 1, "one card on the line, 3 lives, card 1 in hand")
        check(len(set([st["curYear"]] + st["line"])) == 2, "no shared years at the start")
        allyears = page.evaluate("() => { const s = Timeline.debug(); return s.deck.map(d => d.y).concat(s.line.map(d => d.y), [s.cur.y]); }")
        check(len(allyears) == len(set(allyears)) and len(allyears) > 200, "the whole deck has no two events of one year (%d cards)" % len(allyears))
        look(page, "06-game-start")
        explore(page, "game")
        check(page.evaluate("() => TV.focused().classList.contains('tl-slot')"), "the insertion slot carries the focus ring")
        check(not page.evaluate("() => /\\d{3,4}/.test(document.querySelector('.tl-cur').textContent)"), "the card in hand does not show its year")
        # edges: the slot cannot leave the line
        for _ in range(4):
            page.keyboard.press("ArrowLeft")
        check(state(page)["gap"] == 0, "Left stops at the start of the line")
        for _ in range(4):
            page.keyboard.press("ArrowRight")
        check(state(page)["gap"] == 1, "Right stops at the end of the line")
        page.keyboard.press("ArrowUp"); page.keyboard.press("ArrowDown")
        check(page.evaluate("() => TV.focused().classList.contains('tl-slot')"), "Up/Down do nothing harmful")

        place(page); place(page)
        st = ready(page)
        check(st["n"] == 3 and st["score"] == 2 and st["line"] == sorted(st["line"]), "two right placements: 3 cards in order, score 2")
        v = visible_neighbours(page)
        check(v["ok"] and v["ticks"] == 3, "3 cards: slot centred, neighbours fully visible, map has 3 ticks", v)
        look(page, "07-game-3-cards")

        # a wrong placement
        before = st
        place(page, good=False)
        page.wait_for_selector(".tl-cur--bad")
        page.wait_for_timeout(350)
        page.screenshot(path=str(SHOTS / "08-game-wrong-revealed.png"))
        check(page.locator(".tl-cur--bad").count() == 1 and T("мимо") in page.inner_text(".tl-cur-year").lower(), "wrong: the card flips to its year and is marked")
        check(str(abs(before["curYear"])) in page.inner_text(".tl-cur-year"), "the revealed year is the event's year")
        check(page.locator(".tl-life.is-lost").count() == 1, "a life is lost")
        # keys during the animation are ignored
        page.keyboard.press("Enter"); page.keyboard.press("ArrowLeft")
        page.wait_for_function("() => document.querySelector('.tl-ask').textContent.indexOf(%s) >= 0" % json.dumps(T("Правильное место")), timeout=5000)
        check(True, "the line moves to the right place and says so")
        page.wait_for_timeout(450)
        page.screenshot(path=str(SHOTS / "09-game-wrong-relocated.png"))
        st = ready(page)
        check(st["n"] == 4 and st["line"] == sorted(st["line"]) and st["lives"] == 2 and st["score"] == 2, "the wrong card still joins the line at its correct place; score unchanged")
        check(page.locator(".tl-card.is-miss").count() == 1, "the missed card is marked on the line")

        for _ in range(4):
            place(page)
        st = ready(page)
        check(st["n"] == 8, "8 cards on the line")
        # put the slot in the middle for the screenshot
        while state(page)["gap"] > 4:
            page.keyboard.press("ArrowLeft")
        while state(page)["gap"] < 4:
            page.keyboard.press("ArrowRight")
        v = visible_neighbours(page)
        check(v["ok"] and v["ticks"] == 8 and v["labels"] == 8 and v["near"] == 2, "8 cards: neighbours visible, every tick labelled, 2 highlighted", v)
        look(page, "10-game-8-cards")
        for _ in range(8):
            page.keyboard.press("ArrowLeft")
        v = visible_neighbours(page)
        check(v["ok"] and state(page)["gap"] == 0, "8 cards, slot at the very start: still fine", v)
        look(page, "11-game-8-cards-start")

        for _ in range(7):
            place(page)
        st = ready(page)
        check(st["n"] == 15 and st["score"] == 13, "15 cards on the line")
        while state(page)["gap"] > 9:
            page.keyboard.press("ArrowLeft")
        while state(page)["gap"] < 9:
            page.keyboard.press("ArrowRight")
        v = visible_neighbours(page)
        check(v["ok"] and v["ticks"] == 15 and v["near"] == 2, "15 cards: slot centred, neighbours fully visible, map shows all 15", v)
        check(page.locator(".tl-map-win").count() == 1, "the map frames the part shown large")
        look(page, "12-game-15-cards")
        for _ in range(20):
            page.keyboard.down("ArrowRight")             # held key: auto-repeat moves the slot
        page.keyboard.up("ArrowRight")
        v = visible_neighbours(page)
        check(state(page)["gap"] == 15 and v["ok"], "held Right runs to the end of a 15-card line", v)
        look(page, "13-game-15-cards-end")

        print("Back asks before abandoning")
        page.keyboard.press("Escape")
        check(page.evaluate("() => TV.dialogOpen()") and T("Закончить игру?") in page.inner_text(".tv-dialog-title"), "Back opens «Закончить игру?»")
        check(focus_text(page) == T("Играть дальше"), "the safe button is focused")
        look(page, "14-game-back-dialog")
        page.keyboard.press("Escape")
        check(not page.evaluate("() => TV.dialogOpen()") and screen(page) == "game" and state(page)["n"] == 15, "Back again keeps playing")
        check(page.evaluate("() => TV.focused().classList.contains('tl-slot')"), "focus returns to the slot")

        print("lose")
        place(page, good=False)
        ready(page)
        place(page, good=False)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=15000)
        r = page.evaluate("() => TV.current().params")
        check(r["score"] == 13 and r["record"] is True and r["lives"] == 0 and len(r["line"]) == 17, "third mistake ends the game: 13 placed, record, 17 cards on the final line")
        check(page.evaluate("() => TV.store.get('rec').all") == 13, "record stored for the hall")
        check(page.evaluate("() => TV.current().depth") == 3, "the result replaced the game on the stack")
        look(page, "15-result-classic")
        explore(page, "result")
        check(T("Новый рекорд") in page.inner_text(".res-title") and "13" in page.inner_text(".res-score"), "result shows the score and the record")

        print("second game: no record, 'Ещё раз'")
        page.keyboard.press("Enter")
        check(screen(page) == "game" and page.evaluate("() => TV.current().depth") == 3, "«Ещё раз» starts a new game in place")
        st2 = ready(page)
        place(page)
        place(page, good=False); place(page, good=False); place(page, good=False)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=15000)
        r = page.evaluate("() => TV.current().params")
        check(r["score"] == 1 and r["record"] is False and r["prev"] == 13, "worse game does not overwrite the record")
        check("13" in page.inner_text(".res-note") or T("не хватило") in page.inner_text(".res-note"), "result says how far the record is")
        look(page, "16-result-no-record")
        page.keyboard.press("Escape")
        check(screen(page) == "halls", "Back from the result goes to the halls, not into the finished game")
        check(T("Рекорд: 13") in page.inner_text('[data-id="hall-all"]'), "the hall tile shows the record")

        print("abandon flow")
        page.keyboard.press("Enter")
        ready(page)
        page.keyboard.press("Enter")                # place something, then Back mid-animation
        page.wait_for_timeout(300)
        page.keyboard.press("Escape")
        check(page.evaluate("() => TV.dialogOpen()"), "Back works in the middle of the reveal animation")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "halls", "«Закончить» leaves the game")
        page.wait_for_timeout(2500)
        check(screen(page) == "halls" and not errors, "no timer of the abandoned game fires afterwards")
        check(page.evaluate("() => TV.store.get('rec').all") == 13, "abandoning does not touch the record")

        print("persistence")
        page.reload()
        page.wait_for_timeout(500)
        check("13" in page.inner_text(".tv-header-right"), "record survives a reload (home chip)")
        check(page.evaluate("() => TV.store.get('stats').games") == 2, "statistics survive a reload")

        print("BC years: hall «Всемирная история»")
        page.keyboard.press("Enter")
        check(screen(page) == "halls" and T("Всё вместе") in focus_text(page), "last played hall is focused")
        page.keyboard.press("ArrowRight"); page.keyboard.press("ArrowRight")
        check(T("Всемирная история") in focus_text(page), "Right x2 -> «Всемирная история»")
        page.keyboard.press("Enter")
        seen_bc = False
        for _ in range(66):
            st = ready(page)
            if any(y < 0 for y in st["line"]) and st["n"] >= 6:
                seen_bc = True
                break
            place(page)
        check(seen_bc, "a BC card is on a line of 6+ cards")
        st = ready(page)
        want = sum(1 for y in st["line"] if y < 0)          # the gap right after the last BC card
        while state(page)["gap"] < want:
            page.keyboard.press("ArrowRight")
        while state(page)["gap"] > want:
            page.keyboard.press("ArrowLeft")
        check(T("до н. э.") in page.inner_text(".tl-ask") and T("до н. э.") in " ".join(page.locator(".tl-card.is-near .tl-card-year").all_inner_texts()), "BC years are written «до н. э.» on the card and in the prompt")
        check(not page.evaluate("() => /[-−]\\d/.test(document.querySelector('.tl-strip').textContent + document.querySelector('.tl-map').textContent)"), "no negative numbers are shown anywhere")
        v = visible_neighbours(page)
        check(v["ok"], "layout holds with BC labels", v)
        look(page, "17-game-bc")
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "halls", "left the game")

        NS = page.evaluate("() => Timeline.uniqueYears(Timeline.pool('space')).length")
        print("win: the whole deck of «Космос» (%d cards)" % NS)
        page.keyboard.press("ArrowDown")
        check(T("Космос") in focus_text(page), "Down -> «Космос» (%s)" % focus_text(page))
        page.keyboard.press("Enter")
        st = ready(page)
        total = len(st["deck"]) + 2
        check(total == NS and NS >= 70, "the hall deck has %d cards (one per year)" % NS)
        n = 0
        while True:
            place(page)
            n += 1
            if n == 30:
                st = ready(page)
                while state(page)["gap"] > 15:
                    page.keyboard.press("ArrowLeft")
                while state(page)["gap"] < 15:
                    page.keyboard.press("ArrowRight")
                v = visible_neighbours(page)
                check(v["ok"] and v["ticks"] == 31 and v["near"] == 2, "31 cards: still readable, neighbours labelled on the map", v)
                look(page, "18-game-31-cards")
            if n == NS - 1:
                break
        page.wait_for_function("() => TV.current().name === 'result'", timeout=15000)
        r = page.evaluate("() => TV.current().params")
        check(r["score"] == NS - 1 and r["deckDone"] is True and r["lives"] == 3 and len(r["line"]) == NS, "all %d cards placed without a mistake: deck completed" % (NS - 1))
        check(T("Колода пройдена") in page.inner_text(".res-title"), "result congratulates on finishing the deck")
        look(page, "19-result-deck-done")
        explore(page, "result (deck done)")
        page.keyboard.press("ArrowRight"); page.keyboard.press("ArrowRight")
        check(focus_text(page) == T("В меню"), "Right x2 -> «В меню»")
        page.keyboard.press("Enter")
        check(screen(page) == "home" and page.evaluate("() => TV.current().depth") == 1, "«В меню» returns to the root")

        print("daily game")
        page.keyboard.press("ArrowRight")
        check(T("Игра дня") in focus_text(page) and T("Выпуск") in focus_text(page), "«Игра дня» tile shows the issue number")
        page.keyboard.press("Enter")
        d1 = ready(page)
        ids1 = d1["first"] + [d1["cur"]] + d1["deck"]
        check(len(ids1) == 11 and len(set(ids1)) == 11, "daily: 1 starting card + 10 to place")
        check(page.locator(".tv-step").count() == 10 and page.locator(".tl-life").count() == 0, "daily: 10 step dots, no lives")
        look(page, "20-daily-start")
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "home", "abandoned daily returns home")
        check(page.evaluate("() => TV.store.get('daily', null)") is None, "an abandoned daily is not recorded")
        page.keyboard.press("Enter")
        d2 = ready(page)
        check(d2["first"] + [d2["cur"]] + d2["deck"] == ids1, "daily: identical cards in identical order on the second start")
        page.reload(); page.wait_for_timeout(400)
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        d3 = ready(page)
        check(d3["first"] + [d3["cur"]] + d3["deck"] == ids1, "daily: identical after a reload")
        other = page.evaluate("""() => { const tomorrow = TV.dayNumber() + 1;
            return Timeline.uniqueYears(TV.shuffle(Timeline.pool('all'), TV.rng('timeline-day-' + tomorrow)), 11).map(d => d.id); }""")
        check(other != ids1, "another day gives another set")
        plan = [True, True, False, True, True, True, False, True, False, True]
        for i, good in enumerate(plan):
            place(page, good=good)
            if i == 5:
                ready(page)
                look(page, "21-daily-mid")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=15000)
        r = page.evaluate("() => TV.current().params")
        check(r["score"] == 7 and r["marks"] == plan and r["first"] is True, "daily: 7 of 10, marks recorded, no lives involved")
        check(page.evaluate("() => TV.store.get('daily').score") == 7 and page.evaluate("() => TV.store.get('daily').day === TV.dayNumber()"), "daily result stored for today")
        look(page, "22-result-daily")
        explore(page, "result (daily)")
        check(page.locator(".res-mark.is-ok").count() == 7 and page.locator(".res-mark.is-no").count() == 3, "daily result shows 7 hits and 3 misses")
        page.keyboard.press("Escape")
        check(screen(page) == "home" and T("Сегодня: 7 из 10") in page.inner_text('[data-id="daily"]'), "home tile shows today's result")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.dialogOpen()") and T("уже сыграна") in page.inner_text(".tv-dialog-title"), "second daily start warns that it does not count")
        look(page, "23-daily-again-dialog")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        ready(page)
        for good in [True] * 10:
            place(page, good=good)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=15000)
        r = page.evaluate("() => TV.current().params")
        check(r["score"] == 10 and r["first"] is False, "replay is flagged as a repeat")
        check(page.evaluate("() => TV.store.get('daily').score") == 7, "the first attempt stays on record")
        look(page, "24-result-daily-repeat")
        page.keyboard.press("Escape")

        print("exit dialog + reset")
        check(screen(page) == "home", "home")
        page.keyboard.press("Escape")
        check(page.evaluate("() => TV.dialogOpen()") and T("Выйти") in page.inner_text(".tv-dialog-title"), "Back at home asks to exit")
        page.keyboard.press("Escape")
        for k in ["ArrowDown"] * 4 + ["ArrowLeft"] * 2:
            if page.evaluate("() => TV.focused().getAttribute('data-id')") == "settings":
                break
            page.keyboard.press(k)
        page.keyboard.press("Enter")
        check(screen(page) == "settings", "settings")
        for _ in range(5):
            page.keyboard.press("ArrowDown")
        check(T("Сбросить") in focus_text(page), "Down x5 -> «Сбросить рекорды»")
        page.keyboard.press("Enter")
        look(page, "25-settings-reset-dialog")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.store.get('rec', null)") is None and page.evaluate("() => TV.store.get('daily', null)") is None, "reset clears records and the daily result")
        page.keyboard.press("Escape")

        print("network")
        other = [u for u in requests if not u.startswith("file://") and not u.startswith(DEAD_HUB)]
        check(other == [], "no network requests except the probes of the (absent) hub", other[:5])
        hubreq = set(u.replace(DEAD_HUB, "") for u in requests if u.startswith(DEAD_HUB))
        check(hubreq <= {"/health", "/packs/timeline_events.json"}, "the only hub requests are /health and the pack: %s" % sorted(hubreq))

        print("scaled preview")
        page3 = ctx.new_page()
        page3.set_viewport_size({"width": 1280, "height": 800})
        page3.goto(url(DEAD_HUB))
        page3.keyboard.press("Enter"); page3.keyboard.press("Enter")
        page3.wait_for_function("() => { const s = Timeline.debug(); return s && !s.busy && s.cur; }")
        for _ in range(3):
            st = page3.evaluate(JS_STATE)
            gap = st["gap"]
            while gap < st["right"]:
                page3.keyboard.press("ArrowRight"); gap += 1
            while gap > st["right"]:
                page3.keyboard.press("ArrowLeft"); gap -= 1
            page3.keyboard.press("Enter")
            page3.wait_for_function("() => { const s = Timeline.debug(); return s && !s.busy && s.cur; }", timeout=15000)
        check(page3.evaluate("() => Timeline.debug().score") == 3, "the game plays the same in a scaled 1280x800 window")
        page3.wait_for_timeout(400)
        page3.screenshot(path=str(SHOTS / "26-scaled-1280x800.png"))
        page3.close()
        lang_switch(browser)
        browser.close()

    print("")
    if errors:
        print("CONSOLE / PAGE ERRORS:")
        for e in errors:
            print("  " + e)
        sys.exit(1)
    print("ALL PASSED: %d checks, no console errors. Screenshots: %s" % (len(passed), SHOTS))


if __name__ == "__main__":
    main()
