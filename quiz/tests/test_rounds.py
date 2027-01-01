#!/usr/bin/env python3
"""0.3.0 round types end to end: a local hub (port 8944), the TV page driven ONLY with the keyboard, four emulated
iPhones. A fixed plan (test hook Quiz.testKinds) plays every new kind once, then «Кто быстрее» with the answer
time running out, and the final «Ставка» with typed stakes / ва-банк. Also: the picture pack from the hub with
local images (Commons URLs routed to local PNGs), a broken picture replaced by an ordinary question, layout checks
and screenshots of the TV and the phones.

    python3 tests/test_rounds.py
"""
import json, os, struct, sys, tempfile, zlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="quiz-rounds-")
NAMES = ["Аня", "Борис", "Виктория", "Гоша"]
KINDS = ["image", "tf", "order", "odd", "clues", "multi", "duel", "letters", "buzzer", "image", "image", "stake"]


def png(w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    def chunk(t, d):
        c = struct.pack(">I", len(d)) + t + d
        return c + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


def main():
    make_pack(TMP)           # both packs: questions and pictures
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            run(pw)
    finally:
        stop_hub(hub)
    errors[:] = [e for e in errors if "Broken_file" not in e[1]]      # the deliberately broken picture
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors on the TV or the phones")
    sys.exit(summary())


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    from test_newyear import FAKE_DATE
    tv_ctx.add_init_script(FAKE_DATE % "2026-07-01T12:00:00")     # not in the festive season: the test does not depend on today
    served = []
    def commons(route):
        served.append(route.request.url)
        if "Broken" in route.request.url:
            route.fulfill(status=404, body="no")
        else:
            route.fulfill(status=200, content_type="image/png", body=png(320, 200, (40, 120, 200)))
    tv_ctx.route("https://commons.wikimedia.org/**", commons)
    tv = tv_ctx.new_page(); watch(tv, "tv")
    phones = []
    for n in NAMES:
        p = browser.new_context(**iphone).new_page(); watch(p, "phone:" + n); phones.append(p)
    A, B, C, D = phones

    def tvshot(name):
        shot(tv, name)
        o, t = overflow(tv), small_text(tv)
        check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
        clip = tv.evaluate("""() => { const bad = []; const root = TV.current().root; const strip = root.querySelector('.qz-strip');
          let limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
          if (strip && !strip.hidden && strip.children.length) limit = strip.getBoundingClientRect().top;
          root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.closest('.tv-scroll') && !el.classList.contains('tv-scroll')) || el.closest('.is-hidden') || el.classList.contains('is-hidden') || el.closest('.qz-img-zoom')) return; const r = el.getBoundingClientRect(); if (r.height && r.bottom > limit + 1) bad.push(el.className + ' bottom ' + Math.round(r.bottom) + ' > ' + Math.round(limit)); });
          return bad; }""")
        check(not clip, "layout %s: content does not run into the strip / key hints" % name, clip[:4])

    def phase():
        return tv.evaluate("Quiz.party._show && Quiz.party._show.s ? Quiz.party._show.s.phase : null")

    def S():
        return tv.evaluate("(function(){var s=Quiz.party._show.s;return JSON.parse(JSON.stringify({i:s.i,kind:s.kind,phase:s.phase,q:s.q,duel:s.duel,t:s.t,shown:s.shown,steps:s.steps,shownClues:s.shownClues,img:s.img}))})()")

    def G():
        return tv.evaluate("Quiz.party.state()")

    def pid(name):
        for k, p in G()["players"].items():
            if p["name"] == name:
                return k

    def score(name):
        return G()["players"][pid(name)]["score"]

    def scores():
        return {n: score(n) for n in NAMES}

    def wait_phase(*names, timeout=15):
        return wait(lambda: phase() in names, timeout)

    def join(ph, code, name):
        ph.goto("%s/?r=%s" % (HUB, code))
        ph.fill("#name", name)
        ph.tap("#go")

    def opts(ph, n=2):
        return wait(lambda: ph.locator(".opts .btn:not(:disabled)").count() >= n, 10)

    def tap(ph, idx, n=2):
        opts(ph, n)
        ph.locator(".opts .btn").nth(idx).tap()

    def tap_text(ph, text):
        wait(lambda: ph.locator(".opts .btn:not(:disabled)", has_text=text).count() >= 1, 10)
        ph.locator(".opts .btn:not(:disabled)", has_text=text).first.tap()

    def to_scores():
        press(tv, "Enter")
        check(wait_phase("scores"), "scoreboard after the round")
        press(tv, "Enter")

    # ------------------------------------------------------------------ lobby
    print("\n[1] lobby with four phones, «Раунды» option, fixed plan of every new round type")
    tv.goto("file://" + SRC + "?hub=" + HUB + LANGQ)
    check(wait(lambda: L("на связи", "connected") in hubchip(tv)), "home: hub detected")
    check(wait(lambda: tv.evaluate("Quiz.info.photos") > 5), "picture pack from the hub loaded", tv.evaluate("Quiz.info"))
    wait(lambda: fid(tv) == "phones"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "lobby")
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".qz-code").strip()))
    for ph, n in zip(phones, NAMES):
        join(ph, code, n)
    check(wait(lambda: tv.locator(".qz-player").count() == 4), "four players in the lobby")
    check(goto_id(tv, "rounds"), "focus «Раунды»")
    labels = []
    for _ in range(3):
        labels.append(tv.inner_text('[data-id="rounds"] .tv-btn-note').strip()); press(tv, "Enter")
    check(labels == [L("микс раундов", "mixed rounds"), L("классика", "classic"), L("только вопросы", "questions only")], "«Раунды» cycles микс / классика / только вопросы", labels)
    check(tv.inner_text('[data-id="rounds"] .tv-btn-note').strip() == L("микс раундов", "mixed rounds"), "back to «микс раундов»")
    tvshot("50-lobby-rounds")
    explore(tv, "lobby (7 options)")
    tv.evaluate("Quiz.testKinds = %s" % json.dumps(KINDS))
    # Q1: a photo of the hub pack with the pixel effect; Q10: a broken photo (replaced by an ordinary question);
    # Q11: a bundled flag with the zoom effect
    tv.evaluate("""() => { Quiz.testPlan = function (plan) { var P=Quiz.pool.image, i, ph=null, fl=null;
      for (i=0;i<P.length;i++){ if(!ph && P[i].image.kind==='photo') ph=P[i]; if(!fl && P[i].id==='if-jp') fl=P[i]; }
      plan[0].q = Quiz.prepare(ph); plan[0].q.fx = 'pixel';
      var q=plan[9].q; q.image={kind:'photo',file:'Broken_file.jpg',w:4,h:3,licence:'CC BY 4.0',author:'Тест'}; q.fx='none';
      plan[10].q = Quiz.prepare(fl); plan[10].q.fx = 'zoom'; }; }""")
    check(goto_id(tv, "start"), "focus start"); press(tv, "Enter")
    if not check(wait(lambda: screen(tv) == "show"), "the show starts"):
        print(errors); raise SystemExit(summary())
    plan = [x["kind"] for x in G()["plan"]]
    check(plan == KINDS, "plan follows the test hook", plan)
    check(tv.evaluate("Quiz.party.state().plan[0].q.image.kind") == "photo", "Q1 is a hub photo")

    for qi, kind in enumerate(plan):
        check(wait(lambda: phase() == "intro" and S()["i"] == qi, 20), "Q%d (%s): intro" % (qi + 1, kind))
        s = S()
        if qi in (0, 1, 2, 4, 5, 6, 7):
            tvshot("5%d-intro-%s" % (qi, kind)) if qi < 10 else None
        before = scores()
        if kind == "image":
            press(tv, "Enter")
            if qi == 9:
                check(wait(lambda: S()["kind"] == "choice", 12), "broken picture: replaced by an ordinary question")
                check(wait_phase("read"), "…which is asked normally")
                press(tv, "Enter"); wait_phase("answer")
                r = S()["q"]
                for ph in phones: tap(ph, r["right"], 4)
                check(wait_phase("reveal"), "replacement question revealed")
                to_scores(); continue
            check(wait_phase("read"), "image: picture shown before the answers")
            check(tv.evaluate("!!document.querySelector('.qz-img-frame')"), "image: picture frame on screen")
            q = S()["q"]
            check(S()["img"] == "ok", "image: preloaded before the question started")
            if qi == 0:
                check(any("Special:FilePath" in u for u in served), "photo: loaded from Commons (routed to a local PNG)")
                cols = tv.evaluate("(function(){var c=document.querySelector('.qz-img-px');return c?c.width:0})()")
                check(0 < cols <= 10, "pixel effect: a tiny canvas scaled up (%d columns), no blur filter" % cols)
                check(tv.evaluate("getComputedStyle(document.querySelector('.qz-img-px')).imageRendering") == "pixelated", "pixel effect: image-rendering pixelated")
                cr = tv.inner_text(".qz-img-credit")
                check(cr.startswith(L("Фото: ", "Photo: ")) and "Wikimedia Commons" in cr and q["image"]["licence"] in cr, "photo: attribution line under the picture", cr)
                tvshot("51-image-read"); 
            if qi == 10:
                tr = tv.evaluate("document.querySelector('.qz-img-zoom').style.transform")
                check("scale(3.4)" in tr, "zoom effect: starts zoomed in on a detail", tr)
                tvshot("62-image-zoom-read")
            check(not tv.evaluate("Array.prototype.some.call(document.querySelectorAll('.qz-imgq *'), function(e){var f=getComputedStyle(e).filter; return f && f !== 'none';})"), "image: no CSS filters anywhere")
            press(tv, "Enter")
            check(wait_phase("answer"), "image: answers open")
            check(wait(lambda: all(p.locator(".opts .btn:not(:disabled)").count() == 4 for p in phones)), "image: four buttons on every phone")
            tv.wait_for_timeout(1200)
            tvshot("51-image-answer"); shot(A, "p51-image")
            tap(A, q["right"], 4); tap(B, q["right"], 4); tap(C, (q["right"] + 1) % 4, 4)
            tv.wait_for_timeout(300)
            tap(D, q["right"], 4)
            check(wait_phase("reveal"), "image: reveal")
            g = {n: score(n) - before[n] for n in NAMES}
            check(g["Аня"] >= g["Борис"] >= 100 and g["Виктория"] == 0, "image: right answers score, the faster not less", g)
            check(g["Аня"] > 150, "image with an effect: a fast answer gets more than the usual 150 (%d)" % g["Аня"])
            tv.wait_for_timeout(700)
            check(tv.evaluate("!document.querySelector('.qz-img-px')"), "image: the full picture at the reveal (effect over)")
            if qi == 0:
                check("Wikimedia Commons" in tv.inner_text(".qz-img-credit"), "photo: attribution stays on the reveal")
                tvshot("51-image-reveal"); shot(A, "p51-image-reveal")
            else:
                check(tv.evaluate("document.querySelector('.qz-img-zoom').style.transform") == "scale(1)", "zoom effect: fully zoomed out at the reveal")
                tvshot("62-image-zoom-reveal")
            to_scores()
        elif kind == "tf":
            press(tv, "Enter")
            for k in range(3):
                check(wait(lambda: phase() == "answer" and S()["t"] == k, 12), "tf %d: statement on screen" % (k + 1))
                item = S()["q"]["items"][k]
                right = L("Правда", "True") if item["truth"] else L("Ложь", "False")
                wrong = L("Ложь", "False") if item["truth"] else L("Правда", "True")
                b0 = scores()
                if k == 0:
                    tvshot("52-tf-open"); shot(A, "p52-tf")
                tap_text(A, right); tap_text(B, right); tap_text(C, wrong)
                if k < 2:
                    tap_text(D, right)
                check(wait_phase("tf-reveal", timeout=14), "tf %d: reveal (%s)" % (k + 1, "all in" if k < 2 else "time up"))
                g = {n: score(n) - b0[n] for n in NAMES}
                check(50 <= g["Борис"] <= g["Аня"] <= 80 and g["Виктория"] == 0, "tf %d: 50 + up to 30 for speed" % (k + 1), g)
                if k == 0:
                    tv.wait_for_timeout(400); tvshot("52-tf-reveal"); shot(C, "p52-tf-wrong")
                press(tv, "Enter")
            check(wait_phase("scores"), "tf: the scoreboard after three statements")
            press(tv, "Enter")
        elif kind == "order":
            press(tv, "Enter")
            check(wait_phase("read"), "order: four cards first")
            press(tv, "Enter")
            check(wait_phase("answer"), "order: phones arrange")
            q = S()["q"]
            wait(lambda: A.locator(".rows .row").count() == 4)
            shot(A, "p53-order"); tvshot("53-order-open")
            # Аня sorts it right with the arrow buttons; Борис sends the order as shown
            want = [it["text"] for it in sorted(q["items"], key=lambda it: it["id"])]
            for target in range(4):
                lbls = [x.strip() for x in A.locator(".rows .row .lbl").all_inner_texts()]
                at = lbls.index(want[target])
                for _ in range(at - target):
                    A.locator(".rows .row").nth(at).locator(".mv.up").tap(); at -= 1
                    A.wait_for_timeout(60)
            lbls = [x.strip() for x in A.locator(".rows .row .lbl").all_inner_texts()]
            check(lbls == want, "order: Аня arranged the items with the phone's arrows", lbls)
            [p.locator("#view .btn.primary").tap() for p in (A, B, C, D)]
            check(wait_phase("reveal"), "order: reveal when all are in")
            g = {n: score(n) - before[n] for n in NAMES}
            shown_hits = sum(1 for i, k in enumerate(q["shown"]) if k == i)
            check(g["Аня"] == 200, "order: all four in place = 4 × 40 + 40", g)
            check(g["Борис"] == shown_hits * 40, "order: partial credit for the shown order (%d in place)" % shown_hits, g)
            tv.wait_for_timeout(1000); tvshot("53-order-reveal"); shot(A, "p53-order-reveal")
            to_scores()
        elif kind == "odd":
            press(tv, "Enter"); check(wait_phase("read"), "odd: question"); press(tv, "Enter"); check(wait_phase("answer"), "odd: answers")
            q = S()["q"]
            tvshot("54-odd-answer")
            for ph in phones[:3]: tap(ph, q["right"], 4)
            tap(D, (q["right"] + 2) % 4, 4)
            check(wait_phase("reveal"), "odd: reveal")
            g = {n: score(n) - before[n] for n in NAMES}
            check(all(g[n] >= 100 for n in NAMES[:3]) and g["Гоша"] == 0, "odd: scored like a question", g)
            tv.wait_for_timeout(500); tvshot("54-odd-reveal")
            to_scores()
        elif kind == "clues":
            press(tv, "Enter")
            check(wait_phase("answer"), "clues: first clue and the options at once")
            q = S()["q"]
            tvshot("55-clues-1"); shot(A, "p55-clues")
            tap(A, q["right"], 4)                                       # after the first clue: 150
            check(wait(lambda: S()["shownClues"] == 2, 12), "clues: the second clue appears")
            tv.wait_for_timeout(300)
            tap(B, q["right"], 4)                                       # after the second: 100
            check(wait(lambda: S()["shownClues"] == 3, 12), "clues: the third clue appears")
            tvshot("55-clues-3")
            tap(C, q["right"], 4); tap(D, (q["right"] + 1) % 4, 4)
            check(wait_phase("reveal"), "clues: reveal")
            g = {n: score(n) - before[n] for n in NAMES}
            check((g["Аня"], g["Борис"], g["Виктория"], g["Гоша"]) == (150, 100, 60, 0), "clues: 150 / 100 / 60 by the clue on screen", g)
            tv.wait_for_timeout(500); tvshot("55-clues-reveal"); shot(B, "p55-clues-reveal")
            to_scores()
        elif kind == "multi":
            press(tv, "Enter"); check(wait_phase("read"), "multi: six options on the TV"); press(tv, "Enter")
            check(wait_phase("answer"), "multi: phones pick")
            q = S()["q"]
            right = q["right"]; wrong = [i for i in range(6) if i not in right]
            check(wait(lambda: all(p.locator(".opts .btn").count() == 7 for p in phones)), "multi: six toggles + «Готово» on every phone")
            tvshot("56-multi-open")
            for k in right:
                tap_text(A, q["opts"][k]); wait(lambda: A.locator(".opts .btn", has_text="✓ " + q["opts"][k]).count() == 1, 6)
            check(A.locator(".opts .btn", has_text="✓").count() == len(right), "multi: chosen options are marked ✓ on the phone")
            shot(A, "p56-multi-picked")
            tap_text(A, L("Готово", "Done"))
            tap_text(B, q["opts"][right[0]]); wait(lambda: B.locator(".opts .btn", has_text="✓").count() == 1, 6)
            tap_text(B, q["opts"][wrong[0]]); wait(lambda: B.locator(".opts .btn", has_text="✓").count() == 2, 6)
            tap_text(B, q["opts"][wrong[0]]); wait(lambda: B.locator(".opts .btn", has_text="✓").count() == 1, 6)   # toggled off again
            tap_text(B, q["opts"][wrong[1]]); wait(lambda: B.locator(".opts .btn", has_text="✓").count() == 2, 6)
            tap_text(B, L("Готово", "Done"))
            tap_text(C, q["opts"][wrong[0]]); wait(lambda: C.locator(".opts .btn", has_text="✓").count() == 1, 6)
            tap_text(C, L("Готово", "Done"))
            tap_text(D, q["opts"][right[0]])      # never presses «Готово»: the time-up takes what was chosen
            check(wait_phase("reveal", timeout=40), "multi: reveal at the time-up")
            g = {n: score(n) - before[n] for n in NAMES}
            check(g["Аня"] == 40 * len(right) + 60, "multi: exact set = 40 each + 60", g)
            check(g["Борис"] == 10, "multi: one right, one wrong = 40 − 30", g)
            check(g["Виктория"] == 0, "multi: only wrong = 0 (never below)", g)
            check(g["Гоша"] == 40, "multi: time-up counts the current choice", g)
            tv.wait_for_timeout(500); tvshot("56-multi-reveal"); shot(A, "p56-multi-reveal"); shot(B, "p56-multi-partial")
            to_scores()
        elif kind == "duel":
            press(tv, "Enter")
            check(wait_phase("read"), "duel: question with the duel banner")
            s = S(); duel = s["duel"]
            names = {pid(n): n for n in NAMES}
            d1, d2 = names[duel[0]], names[duel[1]]
            check(d1 != d2, "duel: two different players (%s, %s)" % (d1, d2))
            tvshot("57-duel-read")
            press(tv, "Enter"); check(wait_phase("answer"), "duel: answers open")
            q = S()["q"]
            P = dict(zip(NAMES, phones))
            spect = [n for n in NAMES if n not in (d1, d2)]
            check(wait(lambda: all(P[n].locator(".opts .btn").count() == 2 for n in spect)), "duel: spectators get the two names to bet on")
            check(wait(lambda: all(P[n].locator(".opts .btn").count() == 4 for n in (d1, d2))), "duel: duelists get the answers")
            shot(P[spect[0]], "p57-duel-bet"); shot(P[d1], "p57-duel-answer")
            tap_text(P[spect[0]], d1); tap_text(P[spect[1]], d2)
            tap(P[d1], q["right"], 4); tv.wait_for_timeout(300); tap(P[d2], q["right"], 4)
            check(wait_phase("reveal"), "duel: reveal")
            g = {n: score(n) - before[n] for n in NAMES}
            check(g[d1] == 200 and g[d2] == 50, "duel: faster right 200, second right 50", g)
            check(g[spect[0]] == 50 and g[spect[1]] == 0, "duel: the right bet wins 50", g)
            tv.wait_for_timeout(500); tvshot("57-duel-reveal"); shot(P[spect[0]], "p57-duel-bet-won")
            to_scores()
        elif kind == "letters":
            press(tv, "Enter"); check(wait_phase("read"), "letters: blanks on screen"); press(tv, "Enter")
            check(wait_phase("answer"), "letters: phones type")
            q = S()["q"]
            ans = q["answer"]
            wait(lambda: A.locator("#view input.input").count() == 1)
            shot(A, "p58-letters")
            A.fill("#view input.input", ans.lower().replace("е", "ё", 0)); A.locator("#view form .btn.primary").tap()
            check(wait(lambda: anyof(A.inner_text("#view"), "Верно", "Right", "Correct")), "letters: an exact answer is accepted at once")
            typo = ans[:-1] + ("ы" if ans[-1] != "ы" else "а") if len(ans) >= 5 else ans
            B.fill("#view input.input", "  " + typo.upper() + " "); B.locator("#view form .btn.primary").tap()
            if len(ans) >= 5:
                check(wait(lambda: anyof(B.inner_text("#view"), "Верно", "Right", "Correct")), "letters: one typo is forgiven (%s → %s)" % (typo, ans))
            C.fill("#view input.input", "совсем не то"); C.locator("#view form .btn.primary").tap()
            check(wait(lambda: L("Попыток осталось: 4", "Tries left: 4") in C.inner_text("#view")), "letters: a wrong guess leaves 4 tries", C.inner_text("#view")[:200])
            check(wait(lambda: S()["shown"] >= 1, 20), "letters: letters open over time")
            tvshot("58-letters-open"); shot(C, "p58-letters-wrong")
            for _ in range(4):
                C.fill("#view input.input", "мимо"); C.locator("#view form .btn.primary").tap(); C.wait_for_timeout(250)
            check(wait(lambda: L("Попытки закончились", "No tries left") in C.inner_text("#view")), "letters: five wrong tries end the round for the player")
            D.fill("#view input.input", ans); D.locator("#view form .btn.primary").tap()
            check(wait_phase("reveal"), "letters: reveal when everyone is done")
            g = {n: score(n) - before[n] for n in NAMES}
            check(g["Аня"] == 200 and 50 <= g["Гоша"] <= 200 and g["Виктория"] == 0, "letters: 200 without letters, less later, 0 for out", g)
            tv.wait_for_timeout(600); tvshot("58-letters-reveal")
            to_scores()
        elif kind == "buzzer":
            tv.evaluate("Quiz.cfg.buzzSecs = 10")
            press(tv, "Enter"); check(wait_phase("read"), "buzzer: question"); press(tv, "Enter")
            check(wait_phase("buzz"), "buzzer: buttons live")
            q = S()["q"]
            wait(lambda: all(p.locator(".buzz:not(:disabled)").count() == 1 for p in phones))
            B.locator(".buzz").tap()
            check(wait_phase("judge"), "buzzer: Борис pressed first")
            check(wait(lambda: L("10 секунд", "10 seconds") in B.inner_text("#view")), "buzzer: the phone tells the answer time", B.inner_text("#view")[:200])
            check(wait(lambda: B.locator("#timer:not([hidden])").count() == 1), "buzzer: countdown bar on that phone")
            tv.wait_for_timeout(1300)
            check(tv.evaluate("Quiz.party._show.timer.classList.contains('qz-timer--judge') && !Quiz.party._show.timer.classList.contains('is-hidden')"), "buzzer: big answer countdown on the TV")
            n0 = int(tv.inner_text(".qz-timer .tv-num").strip())
            check(7 <= n0 <= 9, "buzzer: TV counts down from 10 (%d)" % n0)
            tvshot("59-buzz-judge-countdown"); shot(B, "p59-buzz-your-time")
            check(wait_phase("buzz", timeout=14), "buzzer: time over -> buttons reopen for the others")
            check(score("Борис") - before["Борис"] == max(-50, -before["Борис"]), "buzzer: time over counts as wrong (−50)")
            left = tv.evaluate("Quiz.party._show.s.cd.left()")
            check(left >= 5, "buzzer: the others get the remaining question time (%s s)" % left)
            check(wait(lambda: B.locator(".buzz:disabled").count() == 1), "buzzer: Борис is locked out")
            A.locator(".buzz").tap()
            check(wait_phase("judge"), "buzzer: Аня buzzes")
            press(tv, str(q["right"] + 1))
            check(wait_phase("reveal"), "buzzer: the host marks the answer before the time runs out")
            check(score("Аня") - before["Аня"] == 150, "buzzer: +150")
            to_scores()
        elif kind == "stake":
            press(tv, "Enter")
            check(wait_phase("stake"), "stake: phones are asked")
            sc = scores()
            check(wait(lambda: all(p.locator(".opts .btn").count() >= 2 for p in phones)), "stake: phones show the stake choice")
            shot(A, "p60-stake-choice")
            caps = {n: max(300, sc[n]) for n in NAMES}
            check((L("Ва-банк · ", "All in · ") + fmt(caps["Аня"])) in A.inner_text(".opts"), "stake: «Ва-банк» = all the points", A.inner_text(".opts"))
            tap_text(A, L("Ва-банк", "All in"))
            tap_text(B, L("Своя ставка", "My own stake"))
            check(wait(lambda: B.locator(".pad .btn").count() == 12), "stake: «Своя ставка» opens a keypad")
            own = min(120, caps["Борис"])
            for ch in str(own): B.locator(".pad .btn", has_text=ch).first.tap()
            shot(B, "p60-stake-own")
            B.locator(".pad .btn.go").tap()
            tv.wait_for_timeout(500)
            check(L("ставки 2 из 4", "stakes 2 of 4") in tv.inner_text(".qz-strip-label").lower(), "stake: TV shows who has staked", tv.inner_text(".qz-strip-label"))
            check(fmt(caps["Аня"]) not in tv.inner_text(".qz-strip") and str(own) not in tv.inner_text(".qz-strip"), "stake: no amounts on the TV before the reveal")
            tvshot("60-stake")
            tap_text(C, L("Своя ставка", "My own stake"))
            wait(lambda: C.locator(".pad .btn").count() == 12)
            for ch in "99999": C.locator(".pad .btn", has_text=ch).first.tap()      # more than allowed: the phone refuses
            C.locator(".pad .btn.go").tap(); C.wait_for_timeout(300)
            check(C.locator(".pad").count() == 1, "stake: a stake over the cap is refused on the phone")
            for _ in range(5): C.locator(".pad .btn", has_text="⌫").first.tap() if C.locator(".pad .btn", has_text="⌫").count() else None
            C.locator(".pad .btn", has_text="0").first.tap() if C.inner_text(".numshow").strip() in ("", "0") else None
            tv.wait_for_timeout(200)
            tap_text(D, L("Половина", "Half")) if D.locator(".opts .btn", has_text=L("Половина", "Half")).count() else tap_text(D, L("Ва-банк", "All in"))
            check(wait_phase("read", timeout=25), "stake: the question after all stakes (or the timer)")
            press(tv, "Enter"); check(wait_phase("answer"), "stake: answers")
            q = S()["q"]
            stakes = tv.evaluate("(function(){var s=Quiz.party._show.s,o={};for(var k in s.stakes)o[k]=s.stakes[k];return o})()")
            tap(A, q["right"], 4); tap(B, (q["right"] + 1) % 4, 4); tap(C, q["right"], 4); tap(D, q["right"], 4)
            check(wait_phase("reveal"), "stake: reveal")
            g = {n: score(n) - sc[n] for n in NAMES}
            check(g["Аня"] == caps["Аня"], "stake: ва-банк won doubles the score (or +300)", (g, caps))
            check(g["Борис"] == -min(own, sc["Борис"]), "stake: a lost typed stake is burnt", (g, own))
            check(L("Ставки:", "Stakes:") in tv.inner_text(".qz-expl"), "stake: amounts shown at the reveal", tv.inner_text(".qz-expl"))
            tv.wait_for_timeout(500); tvshot("60-stake-reveal"); shot(A, "p60-stake-won")
            press(tv, "Enter"); wait_phase("scores"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "final", 15), "final screen after the mixed game")
    tv.wait_for_timeout(3500); tvshot("61-final-mix")
    check(any("Special:FilePath" in u and "width=1280" in u for u in served), "photos requested from Commons at width 1280", served[:3])
    browser.close()


def fmt(n):
    s = str(abs(int(n))); out = ""
    while len(s) > 3:
        out = L("\u00a0", ",") + s[-3:] + out; s = s[:-3]
    return s + out


if __name__ == "__main__":
    main()
