#!/usr/bin/env python3
"""Remote-only test: no hub at all. The page is opened from file:// and driven ONLY with the keyboard
(arrows, Enter, Escape = Back, digits).

    python3 tests/test_remote.py
"""
import json, os, subprocess, sys, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

URL = "file://" + SRC + "?hub=" + HUB + LANGQ          # nothing listens on the hub port in this test
requests = []


def new_tv(browser, **kw):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, **kw)
    pg = ctx.new_page()
    watch(pg, "tv")
    pg.on("request", lambda r: requests.append(r.url))
    return pg


def hot(pg):
    return pg.evaluate("(function(){var s=Quiz._hot.st;var q=s.qs[Math.min(s.i,s.total-1)];return {i:s.i,total:s.total,phase:s.phase,right:q.right,id:q.id,opts:q.opts,text:q.text,n:s.n,scores:s.players.map(function(p){return p.score})}})()")


def tvshot(pg, name):
    shot(pg, name)
    o, t = overflow(pg), small_text(pg)
    check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
    check(pg.evaluate("TV.current().root.querySelectorAll('.tv-hints .tv-hint').length") >= 1, "layout %s: key hints are shown" % name)
    clip = pg.evaluate("""() => { const bad = []; const root = TV.current().root; const limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
      root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.closest('.tv-scroll') && !el.classList.contains('tv-scroll')) || el.closest('.is-hidden') || el.classList.contains('is-hidden') || (function(el){ var sc = el.closest('.tv-scroll'); if (!sc) return false; var a = el.getBoundingClientRect(), b = sc.getBoundingClientRect(); return a.bottom <= b.top + 1 || a.top >= b.bottom - 1; })(el)) return; const r = el.getBoundingClientRect(); const sc = el.closest('.tv-scroll'); const vb = sc ? Math.min(r.bottom, sc.getBoundingClientRect().bottom) : r.bottom; if (r.height && vb > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + ' > ' + Math.round(limit)); });
      return bad; }""")
    check(not clip, "layout %s: content does not run into the key hints" % name, clip[:4])


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        tv = new_tv(browser)

        print("\n[1] home without a hub")
        tv.goto(URL)
        check(wait(lambda: L("недоступен", "unavailable") in hubchip(tv)), "home says the hub is unavailable")
        check(fid(tv) == "hotseat", "focus starts on the remote-only mode")
        check(L("Недоступно", "Unavailable") in tv.inner_text('[data-id="phones"]'), "phone mode is marked unavailable with a one-line reason", tv.inner_text('[data-id="phones"]'))
        tvshot(tv, "01-home-no-hub")
        explore(tv, "home")
        check(goto_id(tv, "phones"), "the unavailable tile can still be focused"); press(tv, "Enter")
        check(wait(lambda: tv.evaluate("TV.dialogOpen()")), "OK on it re-checks and explains")
        tvshot(tv, "02-home-hub-dialog")
        explore(tv, "hub dialog")
        press(tv, "Escape"); check(not tv.evaluate("TV.dialogOpen()"), "Back closes the dialog")
        press(tv, "Escape"); tv.wait_for_timeout(200)
        check(tv.evaluate("TV.dialogOpen()"), "Back on the home screen asks before exiting")
        tvshot(tv, "03-exit-dialog")
        press(tv, "Escape")

        print("\n[2] how to play, settings, hub address, categories")
        goto_id(tv, "howto"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "howto"), "how to play opens")
        tvshot(tv, "04-howto"); explore(tv, "howto")
        press(tv, "Escape"); check(wait(lambda: screen(tv) == "home"), "Back returns home")
        goto_id(tv, "settings"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "settings"), "settings open")
        tvshot(tv, "05-settings"); explore(tv, "settings")
        check(goto_id(tv, "sound"), "focus sound"); press(tv, "Enter")
        check(L("выключен", "off") in tv.inner_text('[data-id="sound"]') and tv.evaluate("TV.sound()") is False, "sound can be switched off")
        press(tv, "Enter"); check(tv.evaluate("TV.sound()") is True, "…and on again")
        goto_id(tv, "pace"); press(tv, "Enter"); check("OK" in tv.inner_text('[data-id="pace"]'), "pace option toggles")
        press(tv, "Enter")
        goto_id(tv, "addr"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "hubaddr"), "hub address editor opens")
        explore(tv, "hub address")
        for _ in range(24): goto_id(tv, "k⌫"); press(tv, "Enter", pause=0)
        check(tv.inner_text(".qz-addr-display").strip() == "", "address can be erased with the on-screen key")
        for ch in "19216815": press(tv, ch, pause=0)
        check(tv.inner_text(".qz-addr-display").strip() == "19216815", "digits of the remote type into the address")
        goto_id(tv, "save"); press(tv, "Enter"); tv.wait_for_timeout(200)
        check(screen(tv) == "hubaddr", "an invalid address is not saved")
        tvshot(tv, "06-hub-address-invalid")
        for _ in range(10): goto_id(tv, "k⌫"); press(tv, "Enter", pause=0)
        for ch in "127.0.0.1:%d" % PORT:
            if ch.isdigit(): press(tv, ch, pause=0)
            else: goto_id(tv, "k" + ch); press(tv, "Enter", pause=0)
        check(tv.inner_text(".qz-addr-display").strip() == "127.0.0.1:%d" % PORT, "full address typed with digits and on-screen keys")
        tvshot(tv, "06-hub-address")
        goto_id(tv, "save"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "settings"), "a valid address is saved and the editor closes")
        check(tv.evaluate("TV.store.get('hub')") == "http://127.0.0.1:%d" % PORT, "address is stored")
        press(tv, "Escape"); wait(lambda: screen(tv) == "home")

        print("\n[3] hot-seat: two teams, four questions each")
        goto_id(tv, "hotseat"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "hsetup"), "hot-seat setup opens")
        tvshot(tv, "07-hotseat-setup"); explore(tv, "hot-seat setup")
        tv.evaluate("Quiz.cfg.hsPlayers=1;Quiz.cfg.hsLen=10;Quiz.saveCfg()"); tv.evaluate("TV.refresh()")
        goto_id(tv, "players"); press(tv, "Enter"); check(tv.evaluate("Quiz.cfg.hsPlayers") == 2, "number of players cycles 1 -> 2")
        goto_id(tv, "per"); press(tv, "Enter"); check(tv.evaluate("Quiz.cfg.hsLen") == 4, "questions per player cycles 10 -> 4")
        goto_id(tv, "cats"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "cats"), "categories open")
        explore(tv, "categories")
        goto_id(tv, "c-film"); press(tv, "Enter"); goto_id(tv, "c-music"); press(tv, "Enter")
        check(tv.evaluate("Quiz.cfg.cats.slice().sort().join()") == "film,music", "two categories picked")
        tvshot(tv, "08-categories")
        press(tv, "Escape"); wait(lambda: screen(tv) == "hsetup")
        check(tv.inner_text('[data-id="cats"]').strip().endswith(L("2 из %d", "2 of %d") % tv.evaluate("Quiz.CATS.length")), "setup shows the category choice")
        goto_id(tv, "start"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "hgame"), "game starts")
        cats = tv.evaluate("Quiz._hot.st.qs.map(function(q){return q.cat})")
        check(len(cats) == 8 and set(cats) <= {"film", "music"}, "8 questions, only from the chosen categories", cats)
        for i in range(8):
            h = hot(tv)
            check(h["phase"] == "handover" and h["i"] == i, "Q%d: pass-the-remote screen hides the question" % (i + 1))
            if i == 0: tvshot(tv, "09-hotseat-handover")
            if i == 1: explore(tv, "handover")
            press(tv, "Enter"); wait(lambda: hot(tv)["phase"] == "ask")
            h = hot(tv)
            if i == 0:
                tv.wait_for_timeout(400); tvshot(tv, "10-hotseat-question"); explore(tv, "hot-seat question")
            if i % 2 == 0:
                press(tv, str(h["right"] + 1))                        # team 1 answers right with a digit
            else:
                goto_id(tv, "a%d" % ((h["right"] + 1) % 4)); press(tv, "Enter")   # team 2 answers wrong with arrows + OK
            # reveal; on a slow machine the auto-advance (3.6–7 s) may already have moved on
            check(wait(lambda: hot(tv)["phase"] == "reveal" or hot(tv)["i"] > i), "Q%d: reveal" % (i + 1))
            if i == 0: tv.wait_for_timeout(300); tvshot(tv, "11-hotseat-right")
            if i == 1: tv.wait_for_timeout(300); tvshot(tv, "11-hotseat-wrong")
            if hot(tv)["phase"] == "reveal" and hot(tv)["i"] == i: press(tv, "Enter")
        check(wait(lambda: screen(tv) == "final"), "final screen after the last question")
        tv.wait_for_timeout(2500); tvshot(tv, "12-hotseat-final")
        check(tv.inner_text(".qz-pod--1 .qz-pod-name").strip() == L("Красные", "Red"), "the team with the right answers wins")
        explore(tv, "hot-seat final")
        goto_id(tv, "fb1"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "home"), "«В меню» goes home")

        print("\n[4] solo: a perfect game, a record that survives a reload, then a lost game")
        tv.evaluate("Quiz.cfg.hsPlayers=1;Quiz.cfg.hsLen=4;Quiz.cfg.cats=[];Quiz.cfg.secs=15;Quiz.saveCfg()")
        goto_id(tv, "hotseat"); press(tv, "Enter"); wait(lambda: screen(tv) == "hsetup"); goto_id(tv, "start"); press(tv, "Enter")
        wait(lambda: screen(tv) == "hgame")
        for i in range(4):
            wait(lambda: hot(tv)["phase"] == "ask" and hot(tv)["i"] == i)
            press(tv, str(hot(tv)["right"] + 1)); wait(lambda: hot(tv)["phase"] == "reveal"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "final"), "solo: result screen")
        tv.wait_for_timeout(500); tvshot(tv, "13-solo-result-win")
        best = tv.evaluate("TV.store.get('stats').soloBest4")
        check(best and best >= 400 + 60, "solo win: 4 correct answers with streak bonus (%s)" % best)
        check(L("новый рекорд", "new record") in tv.inner_text(".tv-result").lower() and L("ни одной ошибки", "not a single mistake") in tv.inner_text(".tv-result").lower(), "solo win: record and verdict shown", tv.inner_text(".tv-result"))
        explore(tv, "solo result")
        reload_keep(tv); wait(lambda: screen(tv) == "home")
        check(tv.evaluate("TV.store.get('stats').soloBest4") == best, "the record survives a reload")
        check(L("Сыграно игр", "Games played") in tv.inner_text(".qz-home-stats"), "home shows statistics")
        goto_id(tv, "hotseat"); press(tv, "Enter"); wait(lambda: screen(tv) == "hsetup"); goto_id(tv, "start"); press(tv, "Enter")
        wait(lambda: screen(tv) == "hgame")
        # Back in the middle: ask, continue, then really leave
        press(tv, "Escape"); tv.wait_for_timeout(200)
        check(tv.evaluate("TV.dialogOpen()"), "Back in a running game asks before abandoning")
        tvshot(tv, "14-abandon-dialog")
        left = tv.inner_text(".qz-timer .tv-num"); tv.wait_for_timeout(1500)
        check(tv.inner_text(".qz-timer .tv-num") == left, "the timer is paused while the dialog is open")
        press(tv, "Enter"); check(not tv.evaluate("TV.dialogOpen()") and screen(tv) == "hgame", "«Продолжить» returns to the game")
        for i in range(3):
            wait(lambda: hot(tv)["phase"] == "ask" and hot(tv)["i"] == i)
            press(tv, str((hot(tv)["right"] + 1) % 4 + 1)); wait(lambda: hot(tv)["phase"] == "reveal"); press(tv, "Enter")
        wait(lambda: hot(tv)["phase"] == "ask" and hot(tv)["i"] == 3)
        print("     (waiting 15 s for the timer to run out)")
        check(wait(lambda: hot(tv)["phase"] == "reveal", 20), "no answer: the timer ends the question")
        check(L("Время вышло", "Time is up") in tv.inner_text(".qz-expl"), "time-out is announced with the right answer", tv.inner_text(".qz-expl"))
        tvshot(tv, "15-timeout")
        press(tv, "Enter"); check(wait(lambda: screen(tv) == "final"), "lost game: result screen")
        tv.wait_for_timeout(400); tvshot(tv, "16-solo-result-lost")
        check(tv.inner_text(".tv-result-score").strip().startswith("0") and L("рекорд", "record") not in tv.inner_text(".tv-result .tv-eyebrow").lower(), "lost game: 0 points, no record")
        check(tv.evaluate("TV.store.get('stats').soloBest4") == best, "the record is not overwritten by a worse game")
        press(tv, "Escape"); check(wait(lambda: screen(tv) == "home"), "Back from the result goes home")
        goto_id(tv, "hotseat"); press(tv, "Enter"); wait(lambda: screen(tv) == "hsetup"); goto_id(tv, "start"); press(tv, "Enter"); wait(lambda: screen(tv) == "hgame")
        press(tv, "Escape"); press(tv, "ArrowRight"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "home"), "abandon: «Выйти в меню» leaves the game")

        print("\n[5] daily game: the same for everyone, played once for the record")
        goto_id(tv, "daily"); press(tv, "Enter"); check(wait(lambda: screen(tv) == "hgame"), "daily game starts")
        d1 = tv.evaluate("Quiz._hot.st.qs.map(function(q){return q.id + ':' + q.opts.join('|')})")
        tv2 = new_tv(browser)                      # another TV, empty storage, different "seen" history
        tv2.goto(URL); wait(lambda: screen(tv2) == "home"); goto_id(tv2, "daily"); press(tv2, "Enter"); wait(lambda: screen(tv2) == "hgame")
        d2 = tv2.evaluate("Quiz._hot.st.qs.map(function(q){return q.id + ':' + q.opts.join('|')})")
        check(len(d1) == 10 and d1 == d2, "two TVs get the same ten questions with the same option order")
        own = tv.evaluate("(function(){var b=(Quiz.EN?QUIZ_BUNDLED_EN:QUIZ_BUNDLED).items, m={}; for (var i=0;i<b.length;i++) m[b[i].id]=b[i].category; return m})()")
        ids = [x.split(":")[0] for x in d1]
        check(all(i in own and own[i] != "newyear" for i in ids), "daily questions come from the bundled set (no festive ones)", ids)
        tv2.evaluate("TV.dayNumber = (function (f) { return function () { return f() + 1; }; })(TV.dayNumber)")
        tv2.evaluate("TV.home()"); goto_id(tv2, "daily"); press(tv2, "Enter"); wait(lambda: screen(tv2) == "hgame")
        d3 = tv2.evaluate("Quiz._hot.st.qs.map(function(q){return q.id})")
        check(d3 != [x.split(":")[0] for x in d1], "the next day has a different set")
        tv2.close()
        tvshot(tv, "17-daily-question")
        for i in range(10):
            wait(lambda: hot(tv)["phase"] == "ask" and hot(tv)["i"] == i)
            h = hot(tv)
            press(tv, str((h["right"] if i < 7 else (h["right"] + 1) % 4) + 1)); wait(lambda: hot(tv)["phase"] == "reveal"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "final"), "daily: result screen")
        tv.wait_for_timeout(400); tvshot(tv, "18-daily-result")
        daily = tv.evaluate("TV.store.get(Quiz.DAILY_KEY)")
        check(daily["right"] == 7 and daily["day"] == tv.evaluate("TV.dayNumber()") and daily["streak"] == 1, "daily result stored", daily)
        reload_keep(tv); wait(lambda: screen(tv) == "home")
        check(L("сыгран", "played") in tv.inner_text('[data-id="daily"]'), "after a reload the home screen shows today's result", tv.inner_text('[data-id="daily"]'))
        check(tv.evaluate("TV.store.get('stats').dailyBest") == daily["score"], "daily record persisted", [tv.evaluate("TV.store.get('stats')"), daily])
        goto_id(tv, "daily"); press(tv, "Enter"); tv.wait_for_timeout(200)
        check(tv.evaluate("TV.dialogOpen()"), "a second attempt is offered as practice")
        tvshot(tv, "19-daily-again")
        press(tv, "Enter"); wait(lambda: screen(tv) == "hgame")
        for i in range(10):
            wait(lambda: hot(tv)["phase"] == "ask" and hot(tv)["i"] == i)
            press(tv, str(hot(tv)["right"] + 1)); wait(lambda: hot(tv)["phase"] == "reveal"); press(tv, "Enter")
        wait(lambda: screen(tv) == "final")
        check(tv.evaluate("TV.store.get(Quiz.DAILY_KEY).score") == daily["score"], "the practice run does not replace the first result")
        press(tv, "Enter"); check(wait(lambda: screen(tv) == "home"), "daily result: «В меню»")

        print("\n[6] questions do not repeat until the pool is exhausted")
        res = tv.evaluate("""(function(){ Quiz.resetSeen(); var all = {}, dup = 0, n = 0, total = Quiz.poolSize('choice');
          for (var g = 0; g < Math.floor(total / 12); g++) { var qs = Quiz.pick('choice', 12, {}); for (var i = 0; i < qs.length; i++) { n++; if (all[qs[i].id]) dup++; all[qs[i].id] = 1; Quiz.markSeen(qs[i].id); } }
          var left = total - n; var next = Quiz.pick('choice', 12, {}); var fresh = 0; for (var j = 0; j < next.length; j++) { if (!all[next[j].id]) fresh++; }
          var cats = {}; var one = Quiz.pick('choice', 11, {}); for (var k = 0; k < one.length; k++) cats[one[k].category] = 1;
          return {total: total, drawn: n, dup: dup, left: left, fresh: fresh, nextLen: next.length, seen: Quiz.seenCount(), cats: Object.keys(cats).length}; })()""")
        check(res["dup"] == 0 and res["drawn"] == res["total"] - res["left"], "%d questions drawn in games of 12 without a single repeat" % res["drawn"], res)
        check(res["fresh"] == res["left"] and res["nextLen"] == 12, "the next game takes the %d unseen ones first, then starts over" % res["left"], res)
        res2 = tv.evaluate("(function(){ var a = Quiz.pick('choice', 5, {cats: ['food'], diff: 'hard'}); return a.map(function(q){return q.category + q.difficulty}); })()")
        check(len(res2) == 5 and all(x.startswith("food") for x in res2), "a narrow filter widens the difficulty before the category", res2)
        res3 = tv.evaluate("(function(){ var n = 0, i; for (i = 0; i < Quiz.pool.choice.length; i++) if (Quiz.pool.choice[i].category === 'food') n++; var a = Quiz.pick('choice', n + 8, {cats: ['food']}); var f = 0; for (i = 0; i < a.length; i++) if (a[i].category === 'food') f++; return [a.length, f, n]; })()")
        check(res3[0] == res3[2] + 8 and res3[1] == res3[2], "a category that is too small is topped up from the others instead of repeating", res3)
        tv.evaluate("Quiz.markSeen('h01'); Quiz.markSeen('g02')")
        reload_keep(tv); wait(lambda: screen(tv) == "home")
        check(tv.evaluate("Quiz.seenCount()") >= 2, "the seen list survives a reload")
        goto_id(tv, "settings"); press(tv, "Enter"); goto_id(tv, "seen"); press(tv, "Enter"); tv.wait_for_timeout(200)
        tvshot(tv, "20-forget-dialog")
        press(tv, "ArrowRight"); press(tv, "Enter")
        check(tv.evaluate("Quiz.seenCount()") == 0, "«Забыть показанные вопросы» clears the list")

        print("\n[7] long texts fit")
        tv.evaluate("TV.home()")
        longq = "Какому писателю присудили Нобелевскую премию в 1958 году, но он был вынужден от неё отказаться из-за давления властей, и какой его роман при этом упоминал комитет в своём решении?"
        tv.evaluate("""(t) => { TV.go('hgame', {players: 1, per: 4}); var st = Quiz._hot.st; st.timer.stop();
          st.qs[0].text = t; st.qs[0].opts = ['«Ирония судьбы, или С лёгким паром!»', '«Иван Васильевич меняет профессию»', 'Вольфганг Амадей Моцарт и Антонио Сальери', 'Николай Римский-Корсаков']; Quiz._hot.ask(); }""", longq)
        tv.wait_for_timeout(500); tvshot(tv, "21-long-question")
        fits = tv.evaluate("""() => { var bad = []; document.querySelectorAll('.qz-ans .tv-tile-title').forEach(function (e) { var r = e.getBoundingClientRect(), p = e.parentNode.getBoundingClientRect(); if (r.bottom > p.bottom || r.top < p.top || e.scrollWidth > e.clientWidth + 1) bad.push(e.textContent); }); return bad; }""")
        check(not fits, "long answers stay inside their tiles", fits)
        tv.evaluate("TV.home()")

        browser.close()

    print("\n[8] network and package")
    other = [u for u in requests if not u.startswith("file://") and not u.startswith(HUB)]
    hubreq = [u for u in requests if u.startswith(HUB)]
    check(not other, "no request to anything but local files and the hub address", other[:5])
    check(all(u.endswith("/health") or "/packs/quiz_questions.json" in u or "/packs/quiz_images.json" in u for u in hubreq), "the only hub traffic is the availability probe and the two pack requests (all refused)", sorted(set(hubreq)))
    r = subprocess.run([sys.executable, os.path.join(FAMILY, "kit", "build.py"), ROOT], capture_output=True, text=True)
    wgt = os.path.join(ROOT, "dist", json.load(open(os.path.join(ROOT, "game.json")))["id"] + ".wgt")
    check(r.returncode == 0 and os.path.exists(wgt), "build.py produces dist/%s" % os.path.basename(wgt), r.stdout + r.stderr)
    names = zipfile.ZipFile(wgt).namelist() if os.path.exists(wgt) else []
    need = ["config.xml", "index.html", "icon.png", "tvkit.css", "tvkit.js", "party.js", "questions.js", "core.js", "ui.js", "phones.js", "show2.js", "hotseat.js", "main.js", "game.css",
            "extra.js", "images.js", "img/flags/fr.svg", "img/flags/LICENSE-flag-icons.txt"]
    check(all(n in names for n in need), "the package contains config.xml, index.html, icon.png, the kit and the game files", [n for n in need if n not in names])
    js = "".join(open(os.path.join(ROOT, "src", f), encoding="utf-8").read() for f in ("core.js", "ui.js", "phones.js", "show2.js", "hotseat.js", "main.js", "extra.js", "images.js"))
    import re
    es6 = re.findall(r"=>|\blet\s|\bconst\s|\bclass\s|`|\?\.|\basync\s|\bawait\s", js)
    check(not es6, "game code is ES5-style (no arrow functions, let/const, classes, template literals)", es6[:5])
    for name, text in errors:
        print("  error [%s]: %s" % (name, text))
    check(not errors, "no console errors, no failed requests other than the refused hub probe")
    sys.exit(summary())


if __name__ == "__main__":
    main()
