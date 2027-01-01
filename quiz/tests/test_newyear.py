#!/usr/bin/env python3
"""Festive mode «Новогодний квиз»: the seasonal tile and category, the settings switch, the festive look (snow),
a hot-seat game and a phone game (local hub on 127.0.0.1:8944, three emulated iPhones) with festive questions.
The TV clock is faked per browser context, so the test does not depend on today's date.

    python3 tests/test_newyear.py
"""
import os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="quiz-ny-")
NOHUB = "http://127.0.0.1:8949"             # nothing listens here: the remote-only part
NAMES = ["Аня", "Борис", "Виктория"]

FAKE_DATE = """(function () {
  var Real = Date, off = new Real('%s').getTime() - Real.now();
  function D(a, b, c, d, e, f, g) {
    if (!arguments.length) { return new Real(Real.now() + off); }
    return new (Function.prototype.bind.apply(Real, [null].concat([].slice.call(arguments))))();
  }
  D.prototype = Real.prototype; D.now = function () { return Real.now() + off; }; D.UTC = Real.UTC; D.parse = Real.parse;
  window.Date = D;
})();"""


def tv_page(browser, iso, name="tv"):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script(FAKE_DATE % iso)
    pg = ctx.new_page()
    watch(pg, name)
    return pg


def tvshot(pg, name):
    shot(pg, name)
    o, t = overflow(pg), small_text(pg)
    check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
    clip = pg.evaluate("""() => { const bad = []; const root = TV.current().root; const strip = root.querySelector('.qz-strip');
      let limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
      if (strip && !strip.hidden && strip.children.length) limit = strip.getBoundingClientRect().top;
      root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.closest('.tv-scroll') && !el.classList.contains('tv-scroll')) || el.closest('.is-hidden') || el.classList.contains('is-hidden')) return; const r = el.getBoundingClientRect(); const sc = el.closest('.tv-scroll'); const vb = sc ? Math.min(r.bottom, sc.getBoundingClientRect().bottom) : r.bottom; if (r.height && vb > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + ' > ' + Math.round(limit)); });
      return bad; }""")
    check(not clip, "layout %s: content does not run into the key hints" % name, clip[:4])
    d = pg.evaluate("""() => { const d = document.querySelector('.qz-decor'); if (!d) return null;
      const st = document.querySelector('.tv-stage');
      return { first: st.firstChild === d, pe: getComputedStyle(d).pointerEvents, text: d.textContent.trim().length,
               blur: [].some.call(d.querySelectorAll('*'), e => getComputedStyle(e).filter !== 'none'), canvas: document.querySelectorAll('canvas').length }; }""")
    if d:
        check(d["first"] and d["pe"] == "none" and not d["text"] and not d["blur"] and not d["canvas"],
              "layout %s: snow layer is behind the screens, ignores the pointer, no text, no blur, no canvas" % name, d)


def ctext(pg, sel):
    """text of the first match inside the CURRENT screen (lower screens of the stack stay in the DOM)"""
    return pg.evaluate("(s) => { var e = TV.current().root.querySelector(s); return e ? e.textContent : ''; }", sel)


def decor(pg):
    return pg.evaluate("Quiz.decorState()")


def visible(pg, data_id):
    return pg.evaluate("(id) => TV.focusables().some(function (e) { return e.getAttribute('data-id') === id; })", data_id)


def hot(pg):
    return pg.evaluate("(function(){var s=Quiz._hot.st;var q=s.qs[Math.min(s.i,s.total-1)];return {i:s.i,total:s.total,phase:s.phase,right:q.right,cat:q.cat,diff:q.diff}})()")


def main():
    make_pack(TMP)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        remote_part(browser)
        hub = start_hub(TMP)
        try:
            phone_part(pw, browser)
        finally:
            stop_hub(hub)
        browser.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors on the TV or the phones")
    sys.exit(summary())


def remote_part(browser):
    url = "file://" + SRC + "?hub=" + NOHUB + LANGQ

    print("\n[1] in season (19 December, «авто»): tile, category, festive look")
    tv = tv_page(browser, "2026-12-19T19:30:00")
    tv.goto(url)
    check(wait(lambda: L("недоступен", "unavailable") in hubchip(tv)), "home is up (no hub)")
    check(visible(tv, "fest-phones") and visible(tv, "fest-hot"), "home shows «Новогодний квиз» with both ways to play")
    check(L("Новогодний квиз", "Christmas quiz") in ctext(tv, ".qz-fest-panel"), "the tile is titled «Новогодний квиз»")
    check(L("наступающим", "merry christmas") in ctext(tv, ".qz-home-screen .tv-eyebrow").lower(), "December greeting on the home screen", ctext(tv, ".qz-home-screen .tv-eyebrow"))
    check(decor(tv) == {"fest": True, "snow": True}, "festive look with snow on the home screen", decor(tv))
    check(tv.evaluate("Quiz.CATS.length") == tv.evaluate("Quiz.BASE_CATS.length") + 1 and tv.evaluate("Quiz.CATS[Quiz.CATS.length - 1].id") == "newyear", "the seasonal category is in the list (the last one)")
    nflakes = tv.evaluate("document.querySelectorAll('.qz-flake').length")
    check(20 <= nflakes <= 60, "a few dozen snowflakes (%d)" % nflakes)
    check(fid(tv) == "hotseat", "the focus still starts on «С одним пультом»")
    tv.wait_for_timeout(600)
    tvshot(tv, "70-home-newyear")
    explore(tv, "festive home")
    n_all = tv.evaluate("Quiz.poolSize()")
    n_fest = tv.evaluate("Quiz.pool.choice.concat(Quiz.pool.number).filter(function(q){return q.category==='newyear'}).length")
    check(n_fest >= L(100, 40), "bundled festive questions: %d" % n_fest)
    check(n_all == tv.evaluate("Quiz.pool.choice.length + Quiz.pool.number.length"), "in season all questions are usable")

    print("\n[2] «Вопросы дня» do not change in the festive season")
    goto_id(tv, "daily"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "hgame"), "daily game starts")
    ids = tv.evaluate("Quiz._hot.st.qs.map(function(q){return q.id})")
    same = tv.evaluate("""(function(){ var keep = Quiz.cfg.fest; Quiz.cfg.fest = 'off';
      var r = TV.rng('quiz-daily-' + TV.dayNumber()); var a = Quiz.pick('choice', 10, {rnd: r, bundledOnly: true, track: false});
      Quiz.cfg.fest = keep; return a.map(function(q){return q.id}); })()""")
    check(len(ids) == 10 and not [i for i in ids if i.startswith("y")], "daily: no festive question", ids)
    check(ids == same, "daily: exactly the ten it would be without the festive mode", (ids, same))
    press(tv, "Escape"); press(tv, "ArrowRight"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "home"), "leave the daily game")

    print("\n[3] hot-seat «Новогодний квиз»: preset, a full short game with festive questions only")
    before_cfg = tv.evaluate("JSON.stringify([Quiz.cfg.cats, Quiz.cfg.diff, Quiz.cfg.len])")
    check(goto_id(tv, "fest-hot"), "focus «С одним пультом» on the festive tile"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "hsetup"), "festive hot-seat setup opens")
    check(L("Новогодний квиз", "Christmas quiz") in ctext(tv, ".tv-title"), "header says «Новогодний квиз»", ctext(tv, ".tv-title"))
    check(ctext(tv, '[data-id="cats"] .tv-btn-note').strip() == L("Новый год", "Christmas"), "topics preset to «Новый год» only", ctext(tv, '[data-id="cats"]'))
    check(ctext(tv, '[data-id="diff"] .tv-btn-note').strip() == L("полегче", "easier"), "difficulty preset to «полегче» (easy + medium)")
    check(tv.evaluate("Quiz.mode") == "fest" and tv.evaluate("Quiz.cfg.len") == "m", "festive mode on, game length 12")
    check(decor(tv)["snow"], "it snows on the setup screen")
    tvshot(tv, "78-hsetup-newyear")
    explore(tv, "festive hot-seat setup")
    tv.evaluate("Quiz.cfg.hsPlayers=2;Quiz.cfg.hsLen=4;Quiz.saveCfg()"); tv.evaluate("TV.refresh()")
    check(tv.evaluate("JSON.stringify([TV.store.get('cfg').cats, TV.store.get('cfg').diff, TV.store.get('cfg').len])") == before_cfg, "saving in the festive mode stores the normal topics/difficulty/length")
    goto_id(tv, "start"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "hgame"), "game starts")
    qs = tv.evaluate("Quiz._hot.st.qs.map(function(q){return [q.cat, q.diff, q.id]})")
    check(len(qs) == 8 and all(c == "newyear" for c, d, i in qs), "8 questions, all festive", qs)
    check(all(d in (1, 2) for c, d, i in qs), "all of them easy or medium", [d for c, d, i in qs])
    for i in range(8):
        check(wait(lambda: hot(tv)["phase"] == "handover" and hot(tv)["i"] == i), "Q%d: pass the remote" % (i + 1))
        if i == 0:
            check(decor(tv)["snow"], "snow on the pass-the-remote screen")
            tvshot(tv, "79-handover-newyear")
        press(tv, "Enter"); wait(lambda: hot(tv)["phase"] == "ask")
        d = decor(tv)
        check(d["fest"] and not d["snow"], "Q%d: festive colours, but no snow while the question is on screen" % (i + 1), d)
        if i == 0:
            tv.wait_for_timeout(400); tvshot(tv, "72-question-newyear")
        h = hot(tv)
        if i % 2 == 0: press(tv, str(h["right"] + 1))
        else: press(tv, str((h["right"] + 1) % 4 + 1))
        check(wait(lambda: hot(tv)["phase"] == "reveal" or hot(tv)["i"] > i), "Q%d: reveal" % (i + 1))
        if i == 1: tv.wait_for_timeout(300); tvshot(tv, "72b-reveal-newyear")
        if hot(tv)["phase"] == "reveal" and hot(tv)["i"] == i: press(tv, "Enter")
    check(wait(lambda: screen(tv) == "final"), "final screen")
    tv.wait_for_timeout(2600)
    check(decor(tv)["snow"], "snow on the final podium")
    check(ctext(tv, ".qz-pod--1 .qz-pod-name").strip() == L("Красные", "Red"), "the team with the right answers wins")
    tvshot(tv, "74-hotseat-final-newyear")
    goto_id(tv, "fb1"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "home"), "«В меню» goes home")
    check(tv.evaluate("Quiz.mode") == "normal", "back home: normal mode again")
    check(tv.evaluate("JSON.stringify([Quiz.cfg.cats, Quiz.cfg.diff, Quiz.cfg.len])") == before_cfg, "the normal topics/difficulty/length are restored")

    print("\n[4] the category in the normal list while the mode is visible")
    goto_id(tv, "hotseat"); press(tv, "Enter"); wait(lambda: screen(tv) == "hsetup")
    check(not decor(tv)["fest"], "a normal game is not festive")
    check(L("С одним пультом", "One remote") in ctext(tv, ".tv-title"), "normal hot-seat header")
    goto_id(tv, "cats"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "cats"), "categories open")
    goto_id(tv, "c-newyear")                # 1.2.0: the last tile of the scrolling grid
    check(fid(tv) == "c-newyear", "«Новый год и Рождество» can be focused (the last tile)"); press(tv, "Enter")
    check(tv.evaluate("Quiz.cfg.cats.join()") == "newyear", "and picked")
    tvshot(tv, "75-cats-newyear")
    explore(tv, "categories with the festive tile")
    press(tv, "Enter"); check(tv.evaluate("Quiz.cfg.cats.length") == 0, "and unpicked")
    press(tv, "Escape"); wait(lambda: screen(tv) == "hsetup"); press(tv, "Escape"); wait(lambda: screen(tv) == "home")

    print("\n[5] settings: snow off / on, «Новогодний режим: выкл»")
    goto_id(tv, "settings"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "settings"), "settings open")
    check(L("авто", "auto") in ctext(tv, '[data-id="fest"]') and L("идёт", "falling") in ctext(tv, '[data-id="snow"]'), "rows «Новогодний режим: авто» and «Снег: идёт»")
    tvshot(tv, "76-settings-newyear")
    goto_id(tv, "snow"); press(tv, "Enter")
    check(decor(tv) == {"fest": True, "snow": False} and tv.evaluate("TV.store.get('cfg').snow") is False, "snow switched off (and saved)", decor(tv))
    press(tv, "Escape"); wait(lambda: screen(tv) == "home")
    check(decor(tv) == {"fest": True, "snow": False}, "home: festive, without snow")
    reload_keep(tv); wait(lambda: screen(tv) == "home"); tv.wait_for_timeout(300)
    check(decor(tv) == {"fest": True, "snow": False}, "still no snow after a restart")
    goto_id(tv, "settings"); press(tv, "Enter"); wait(lambda: screen(tv) == "settings")
    goto_id(tv, "snow"); press(tv, "Enter"); check(decor(tv)["snow"], "snow back on")
    goto_id(tv, "fest"); press(tv, "Enter", 2)
    check(L("выключен", "off") in ctext(tv, '[data-id="fest"]'), "mode cycles авто → всегда → выключен")
    check(not decor(tv)["fest"] and tv.evaluate("Quiz.CATS.length") == tv.evaluate("Quiz.BASE_CATS.length"), "«выключен» in December: no festive look, no category")
    check(L("только", "only") in ctext(tv, '[data-id="snow"]') and not visible(tv, "snow"), "the snow row is disabled while the mode is off")
    press(tv, "Escape"); wait(lambda: screen(tv) == "home")
    check(not visible(tv, "fest-phones") and not decor(tv)["fest"], "home: no festive tile when switched off")
    none = tv.evaluate("Quiz.pick('choice', 60, {track: false}).filter(function(q){return q.category==='newyear'}).length")
    check(none == 0, "no festive question in a normal game when switched off")
    goto_id(tv, "settings"); press(tv, "Enter"); wait(lambda: screen(tv) == "settings"); goto_id(tv, "fest"); press(tv, "Enter")
    check(L("авто", "auto") in ctext(tv, '[data-id="fest"]'), "back to «авто»")
    tv.context.close()

    print("\n[6] out of season (1 July): hidden with «авто», shown with «всегда»")
    tv = tv_page(browser, "2027-07-01T12:00:00")
    tv.goto(url)
    check(wait(lambda: L("недоступен", "unavailable") in hubchip(tv)), "home is up")
    check(not visible(tv, "fest-phones") and tv.is_hidden(".qz-fest-panel"), "no festive tile in July")
    check(decor(tv) == {"fest": False, "snow": False}, "no festive look in July")
    check(L("Викторина для компании", "A party quiz") in ctext(tv, ".qz-home-screen .tv-eyebrow"), "the usual eyebrow")
    check(tv.evaluate("Quiz.CATS.length") == tv.evaluate("Quiz.BASE_CATS.length") and tv.evaluate("Quiz.CATS.length") >= 25, "all the categories but the seasonal one in the list (%d)" % tv.evaluate("Quiz.CATS.length"))
    n_hidden = tv.evaluate("Quiz.poolSize()")
    check(n_hidden == n_all - n_fest, "festive questions are not usable (%d of %d)" % (n_hidden, n_all))
    check(tv.evaluate("Quiz.pick('choice', 400, {track: false}).filter(function(q){return q.category==='newyear'}).length") == 0, "even «все темы» never picks them")
    tv.wait_for_timeout(300); tvshot(tv, "77-home-july")
    goto_id(tv, "hotseat"); press(tv, "Enter"); wait(lambda: screen(tv) == "hsetup"); goto_id(tv, "cats"); press(tv, "Enter"); wait(lambda: screen(tv) == "cats")
    check(tv.locator('[data-id="c-newyear"]').count() == 0, "no festive category tile in July")
    tv.evaluate("TV.home()"); wait(lambda: screen(tv) == "home")
    goto_id(tv, "settings"); press(tv, "Enter"); wait(lambda: screen(tv) == "settings")
    goto_id(tv, "fest"); press(tv, "Enter")
    check(L("всегда", "always") in ctext(tv, '[data-id="fest"]') and tv.evaluate("TV.store.get('cfg').fest") == "on", "«всегда» chosen and saved")
    press(tv, "Escape"); wait(lambda: screen(tv) == "home")
    check(visible(tv, "fest-phones") and decor(tv)["fest"], "«всегда»: the tile and the look in July")
    check(L("Новогодний режим", "Christmas mode") in ctext(tv, ".qz-home-screen .tv-eyebrow"), "out of season the eyebrow does not congratulate")
    goto_id(tv, "fest-hot"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "hsetup") and tv.evaluate("Quiz.mode") == "fest", "festive hot-seat works in July when forced")
    tv.context.close()


def phone_part(pw, browser):
    print("\n[7] phones: «Новогодний квиз» through the hub")
    iphone = pw.devices["iPhone 13"]
    tv = tv_page(browser, "2027-01-03T18:00:00")
    phones = []
    for n in NAMES:
        p = browser.new_context(**iphone).new_page(); watch(p, "phone:" + n); phones.append(p)
    A, B, C = phones

    def phase():
        return tv.evaluate("Quiz.party._show && Quiz.party._show.s ? Quiz.party._show.s.phase : null")

    def rnd():
        return tv.evaluate("(function(){var s=Quiz.party._show.s;return {i:s.i,kind:s.kind,right:s.q.right,answer:s.q.answer,phase:s.phase,cat:s.q.cat}})()")

    def wait_phase(*names, timeout=14):
        return wait(lambda: phase() in names, timeout)

    def tap_option(ph, idx):
        wait(lambda: ph.locator(".opts .btn:not(:disabled)").count() >= 2)
        ph.locator(".opts .btn").nth(idx).tap()

    def type_number(ph, value):
        wait(lambda: ph.locator(".pad .btn").count() == 12)
        for ch in str(value):
            ph.locator(".pad .btn", has_text=ch).first.tap()
        ph.locator(".pad .btn.go").tap()

    tv.goto("file://" + SRC + "?hub=" + HUB + LANGQ)
    check(wait(lambda: L("на связи", "connected") in hubchip(tv)), "home: hub detected")
    check(L("С Новым годом", "Happy New Year") in ctext(tv, ".qz-home-screen .tv-eyebrow"), "January greeting")
    check(goto_id(tv, "fest-phones"), "focus «С телефонами» on the festive tile"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "the phone lobby opens")
    check(L("Новогодний квиз", "Christmas quiz") in ctext(tv, ".tv-title"), "lobby header says «Новогодний квиз»")
    check(ctext(tv, '[data-id="cats"] .tv-btn-note').strip() == L("Новый год", "Christmas"), "topics preset to «Новый год»")
    check(ctext(tv, '[data-id="diff"] .tv-btn-note').strip() == L("полегче", "easier"), "difficulty preset to «полегче»")
    check(L("12 вопросов", "12 questions") in ctext(tv, '[data-id="len"]'), "game length 12")
    check(decor(tv)["snow"], "it snows in the lobby")
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(ctext(tv, ".qz-code").strip()))
    check(code, "room code %s" % code)
    for ph, n in zip(phones, NAMES):
        ph.goto("%s/?r=%s" % (HUB, code)); ph.fill("#name", n); ph.tap("#go")
    check(wait(lambda: tv.locator(".qz-player").count() == 3), "three players in the lobby")
    check(wait(lambda: L("Новогодний квиз", "Christmas quiz") in A.inner_text("#header")), "the phone header reads «Новогодний квиз»", A.inner_text("#header"))
    tv.wait_for_timeout(400)
    tvshot(tv, "71-lobby-newyear"); shot(A, "p70-lobby-newyear")
    explore(tv, "festive lobby")
    check(goto_id(tv, "len"), "focus the length"); press(tv, "Enter", 2)
    check(L("8 вопросов", "8 questions") in ctext(tv, '[data-id="len"]'), "short game: 8 questions")
    # 0.3: a festive «микс раундов» uses only kinds that have festive content
    mixes = tv.evaluate("""(function(){ var keep = Quiz.cfg.rounds, out = []; Quiz.cfg.rounds = 'mix';
      for (var k = 0; k < 6; k++) { var p = Quiz.party.buildPlan(); for (var i = 0; i < p.length; i++) out.push(p[i].kind + ':' + (p[i].q.cat || '')); }
      Quiz.cfg.rounds = keep; return out; })()""")
    check(mixes and all(x.endswith(":newyear") for x in mixes), "festive mix: every round of six mixed plans is festive", [x for x in mixes if not x.endswith(":newyear")][:5])
    check(len(set(x.split(":")[0] for x in mixes)) >= 5, "festive mix: several round types", sorted(set(x.split(":")[0] for x in mixes)))
    check("image:newyear" not in mixes, "festive mix: no pictures (none are festive)")
    tv.evaluate("Quiz.cfg.rounds = 'classic'")      # the game below walks the classic plan
    check(goto_id(tv, "start"), "focus «Начать игру»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "show"), "the show starts")
    g = tv.evaluate("Quiz.party.state()")
    plan = [x["kind"] for x in g["plan"]]
    cats = [x["q"]["cat"] for x in g["plan"]]
    check(g["fest"] is True, "the saved game remembers the festive mode")
    check(all(c == "newyear" for c in cats), "every question of the plan is festive", cats)
    check("number" in plan and g["plan"][plan.index("number")]["q"]["id"].startswith(L("yn", "eyn")), "the «Ближе всех» round has a festive number question")

    for qi, kind in enumerate(plan):
        check(wait(lambda: phase() == "intro" and rnd()["i"] == qi, 15), "Q%d (%s): intro" % (qi + 1, kind))
        check(decor(tv)["snow"], "Q%d: snow on the intro" % (qi + 1))
        r = rnd()
        press(tv, "Enter")
        if kind == "stake":
            check(wait_phase("stake"), "stake round")
            for ph in phones: tap_option(ph, 1)
            check(wait_phase("read"), "stakes in -> the question")
        else:
            check(wait_phase("read"), "Q%d: question text" % (qi + 1))
        d = decor(tv)
        check(d["fest"] and not d["snow"], "Q%d: no snow over the question" % (qi + 1), d)
        press(tv, "Enter")
        if kind in ("choice", "stake"):
            check(wait_phase("answer"), "Q%d: answers open" % (qi + 1))
            if qi == 0:
                wait(lambda: A.locator(".opts .btn:not(:disabled)").count() == 4)
                tv.wait_for_timeout(500); tvshot(tv, "72c-phone-question-newyear"); shot(A, "p72-question-newyear")
            for ph in phones: tap_option(ph, r["right"])
            check(wait_phase("reveal", timeout=25), "Q%d: reveal" % (qi + 1))
        elif kind == "number":
            check(wait_phase("answer"), "«Ближе всех»: keypads")
            tv.wait_for_timeout(500); tvshot(tv, "72d-number-newyear")
            ans = r["answer"]
            type_number(A, ans); type_number(B, ans + 1); type_number(C, ans + 2)
            check(wait_phase("reveal"), "«Ближе всех»: reveal")
            tv.wait_for_timeout(500); tvshot(tv, "72e-number-reveal-newyear")
            check(tv.locator(".qz-guess").count() == 3, "the guesses are listed")
        elif kind == "buzzer":
            check(wait_phase("buzz"), "«Кто быстрее»: buttons live")
            wait(lambda: A.locator(".buzz:not(:disabled)").count() == 1)
            A.locator(".buzz").tap()
            check(wait_phase("judge"), "«Кто быстрее»: Аня buzzes")
            press(tv, str(r["right"] + 1))
            check(wait_phase("reveal"), "«Кто быстрее»: judged right")
        press(tv, "Enter")
        check(wait_phase("scores"), "Q%d: scoreboard" % (qi + 1))
        check(decor(tv)["snow"], "Q%d: snow on the scoreboard" % (qi + 1))
        if qi == 2:
            tv.wait_for_timeout(1600); tvshot(tv, "72f-scores-newyear")
        press(tv, "Enter")

    check(wait(lambda: screen(tv) == "final"), "final screen")
    tv.wait_for_timeout(3800)
    check(decor(tv)["snow"], "snow on the final podium")
    check(tv.locator(".qz-pod:not(.is-hidden)").count() == 3, "podium: three places")
    tvshot(tv, "73-podium-newyear"); shot(A, "p73-final-newyear")
    check(wait(lambda: L("Победа", "You win") in A.inner_text("#view")), "winner's phone says «Победа!»")
    goto_id(tv, "fb0"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby") and L("Новогодний квиз", "Christmas quiz") in ctext(tv, ".tv-title"), "«Ещё игра» keeps the festive lobby")
    check(wait(lambda: L("Новогодний квиз", "Christmas quiz") in A.inner_text("#header")), "phones are back in the festive lobby")
    press(tv, "Escape"); tv.wait_for_timeout(200); press(tv, "ArrowRight"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "home") and tv.evaluate("Quiz.mode") == "normal", "closing the room returns home in the normal mode")
    check(tv.evaluate("Quiz.cfg.cats.length") == 0 and tv.evaluate("Quiz.cfg.diff") == "any", "normal settings untouched by the festive game")


if __name__ == "__main__":
    main()
