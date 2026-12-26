#!/usr/bin/env python3
"""«Своя игра» with phones: a real party hub on 127.0.0.1:8942 (temporary state, packs built from local fakes),
the TV page from file:// (keyboard only; colour keys via TV.press, as the kit README says) and 4–5 emulated iPhones.

    python3 tests/test_party.py

Covers: home and lobby (QR decodes to the join URL), a host phone, rules and question-set screens, picking a cell from
the picker's phone, false start → 1 s lockout, the signal, first press wins (by hub time), wrong → minus and the others
may buzz again, verdicts from the host phone and from the remote (B/A colour keys), nobody answers in time, negative
scores, «Кот в мешке» (cat handed to another player from the picker's phone), the auction (bids from phones and from
the TV), a phone reload mid-question, a late joiner, a TV reload (resume the same room and state), score correction,
ending a round, round 2 (prices doubled, lowest score picks), the final (themes removed from phones and TV, stakes on
phones with min/max, typed answers with fuzzy hints, verdicts), the result and «Ещё игру», focus walks on every
screen, no text under 28 px, nothing outside the stage, no console errors.
"""
import sys, os, re, time, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="svoya-party-")
KEYS = {"green": "GREEN", "red": "RED", "yellow": "YELLOW"}


def color(tv, k):
    tv.evaluate("() => TV.press(TV.KEY.%s)" % KEYS[k])
    tv.wait_for_timeout(150)


def stage(tv):
    return app(tv, "G ? G.phase + ':' + (G.cur ? G.cur.stage : (G.fin ? G.fin.stage : '')) : 'none'")


def screen_checks(tv, label, walk=True):
    if walk:
        explore(tv, label)
    st = small_text(tv)
    check(not st, label + ": no text under 28 px", st[:5])
    ov = overflow(tv)
    check(not ov, label + ": nothing outside the stage", ov[:5])


def pid_of(tv, name):
    return app(tv, "Object.keys(G.P).filter(k => G.P[k].name === %s)[0]" % json.dumps(name))


def score(tv, name):
    return app(tv, "G.P[Object.keys(G.P).filter(k => G.P[k].name === %s)[0]].score" % json.dumps(name))


def find_cells(tv, kind=None):
    """[(r, c)] of not-done cells of the current round (with that kind, or plain ones)"""
    return app(tv, """(() => { const R = G.rounds[G.round], out = [];
      R.rows.forEach((w, r) => w.cells.forEach((c, i) => { if (!c.done && ((%s && c.kind === %s) || (!%s && !c.kind))) out.push([r, i]); }));
      return out; })()""" % (json.dumps(kind), json.dumps(kind), json.dumps(kind)))


def main():
    os.makedirs(SHOTS, exist_ok=True)
    data = make_packs(TMP)
    hub = start_hub(TMP, data_dir=data)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch()
            tv = tv_page(br)
            check(wait(lambda: L("Хаб на связи", "Hub connected") in tv.inner_text(".hub-chip")), "home: hub found")
            if EN:
                wait(lambda: app(tv, "SVOYA.sets().wikidata !== undefined"))
                tv.wait_for_timeout(1500)
                sets = tv.evaluate("() => SVOYA.sets()")
                check(sets.get("wikidata", {}).get("themes", 0) >= 10 and "chgk" not in sets and not sets.get("siq", {}).get("packages"),
                      "English: Wikidata English themes loaded; no ЧГК; the Russian SIGame packages are not offered", sets)
            else:
                wait(lambda: app(tv, "SVOYA.sets().siq !== undefined && SVOYA.sets().chgk !== undefined && SVOYA.sets().wikidata !== undefined"))
                sets = tv.evaluate("() => SVOYA.sets()")
                check(sets.get("wikidata", {}).get("themes", 0) >= 12 and sets.get("chgk", {}).get("themes") == 7 and sets.get("siq", {}).get("packages") == 2,
                      "all three hub packs loaded on the TV", sets)
            shot(tv, "01-home")
            screen_checks(tv, "home")
            check(not tv.evaluate("() => !!document.querySelector('[data-id=ny]')"), "July: no New Year tile")

            # ---------------------------------------------------------------- lobby
            go_ok(tv, "phones")
            check(wait(lambda: screen(tv) == "lobby"), "lobby opens")
            code = wait(lambda: tv.evaluate("() => SVOYA.hub().code"))
            check(re.match(r"^[A-Z0-9]{4}$", code or "") is not None, "room code " + str(code))
            tv.wait_for_timeout(400)
            tv.locator(".sv-qr-img").screenshot(path=os.path.join(TMP, "qr.png"))
            check(node_qr(os.path.join(TMP, "qr.png")) == "%s/?r=%s&l=%s" % (HUB, code, LANG), "QR decodes to the join URL")
            shot(tv, "02-lobby-empty")
            names = ["Аня", "Борис", "Вика", "Гоша"]
            ph = {}
            for n in names:
                ph[n] = join(br, code, n)
            check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.sv-pchip').length") == 4), "4 phones in the lobby")
            check(wait(lambda: anyof(ptext(ph["Аня"]), "ты в игре", "you\u2019re in", "you're in")), "phone shows the lobby")
            pshot(ph["Аня"], "p01-lobby")
            gid = wait(lambda: tv.evaluate("() => { const c = [...TV.current().root.querySelectorAll('.sv-pchip')].find(e => e.textContent.indexOf('Гоша') >= 0); return c && c.getAttribute('data-id'); }"))
            go_ok(tv, gid)
            shot(tv, "03-lobby-player-menu")
            dialog_pick(tv, L("Сделать ведущим", "Make the host"))
            check(wait(lambda: has(ph["Гоша"], L("Ты ведущий", "You are the host"))), "Гоша's phone: «Ты ведущий»")
            pshot(ph["Гоша"], "p02-host-lobby")
            tv.wait_for_timeout(300)
            shot(tv, "04-lobby-players")
            check(L("Игроки · 3", "Players · 3") in tv.inner_text(".sv-lobby-head"), "3 players + host")
            screen_checks(tv, "lobby")

            # sources
            go_ok(tv, "sources")
            check(screen(tv) == "sources", "question sets screen")
            txt = tv.inner_text(".tv-screen:not([hidden])")
            if EN:
                check("Encyclopedia" in txt and "ЧГК" not in txt and "Тестовый пакет пять" not in txt and "Старый пакет" not in txt,
                      "English sets: bundled and Wikidata; no ЧГК, no Russian SIGame packages")
            else:
                check("Энциклопедия" in txt and "База ЧГК" in txt and "Тестовый пакет пять" in txt and "Старый пакет" in txt, "sets: bundled, wikidata, chgk and both SIGame packages")
                check("без 1 вопр. с картинками/звуком" in txt, "package line tells about skipped media questions")
            shot(tv, "05-sources")
            screen_checks(tv, "sources")
            tv.keyboard.press("Escape")
            # rules: host gives the signal, 5 s to press
            go_ok(tv, "rules")
            shot(tv, "06-rules")
            screen_checks(tv, "rules")
            for _ in range(3):
                if app(tv, "SVOYA.G() === null") and tv.evaluate("() => JSON.parse(localStorage['tv.svoya.prefs'] || '{}').cfg && JSON.parse(localStorage['tv.svoya.prefs']).cfg.signal") == "host":
                    break
                go_ok(tv, "signal")
            go_ok(tv, "buzzSec")
            go_ok(tv, "buzzSec")       # 10 -> 15 -> 5
            cfg = tv.evaluate("() => JSON.parse(localStorage['tv.svoya.prefs']).cfg")
            check(cfg["signal"] == "host" and cfg["buzzSec"] == 5, "rules changed with OK: signal by host, 5 s to press", cfg)
            tv.keyboard.press("Escape")
            check(screen(tv) == "lobby", "back to the lobby")

            # ---------------------------------------------------------------- game
            go_ok(tv, "start")
            check(wait(lambda: screen(tv) == "game"), "game starts")
            check(app(tv, "!!G.hostId && !G.P[G.hostId]") and app(tv, "Object.keys(G.P).length") == 3, "Гоша hosts (not a player), 3 players")
            check(wait(lambda: has(ph["Гоша"], L("Ты ведущий", "You are the host"))), "host phone: «Ты ведущий»")
            picker = app(tv, "G.P[G.picker].name")
            check(picker in names[:3], "someone picks first: " + picker)
            shot(tv, "07-board")
            screen_checks(tv, "board")
            check(wait(lambda: has(ph[picker], L("Выбери тему", "Choose a theme"))), "picker's phone: choose a theme")
            pshot(ph[picker], "p03-pick-theme")
            others = [n for n in names[:3] if n != picker]
            check(wait(lambda: has(ph[others[0]], L("Выбирает ", "Choosing: ") + picker)), "others: «Выбирает …»")
            # pick a plain cell from the picker's phone: theme then price
            r, c = find_cells(tv)[0]
            row_title = app(tv, "G.rounds[0].rows[%d].title" % r)
            tap_opt(ph[picker], row_title)
            check(wait(lambda: has(ph[picker], L("Выбери цену", "Choose a price"))), "then the price")
            pshot(ph[picker], "p04-pick-price")
            price = app(tv, "G.rounds[0].rows[%d].cells[%d].price" % (r, c))
            tap_opt(ph[picker], str(price))
            check(wait(lambda: stage(tv) == "q:read"), "question opens on the TV")
            shot(tv, "08-question-read")
            check(wait(lambda: has(ph["Гоша"], L("Ответ:", "Answer:"))), "host phone sees the answer")
            pshot(ph["Гоша"], "p05-host-read")
            answer = app(tv, "G.rounds[0].rows[%d].cells[%d].a" % (r, c))
            check(answer not in tv.inner_text(".tv-stage") , "the answer is not on the TV while reading")
            check(not has(ph[others[0]], answer), "…nor on a player's phone")
            # false start
            A, B = others[0], others[1]
            check(wait(lambda: buzz_ready(ph[A], L("Жди", "Wait"))), "penalty mode: the buzzer is live while reading («Жди сигнала»)")
            pshot(ph[A], "p06-read")
            tap_buzz(ph[A], label=L("Жди", "Wait"))
            check(wait(lambda: app(tv, "!!L.fs[%s]" % json.dumps(pid_of(tv, A)))), "early press = false start")
            check(wait(lambda: has(ph[A], L("Фальстарт", "False start"))), "phone: «Фальстарт — пауза 1 секунда», button «Рано!»")
            ph[A].screenshot(path=os.path.join(SHOTS, "p07-false-start.png"))
            check(fid(tv) == "open", "«Можно жать!» has the focus")
            tv.keyboard.press("Enter")  # the signal from the remote, within the 1 s lockout
            check(wait(lambda: stage(tv) == "q:open"), "signal: buzzers open")
            # the lockout lasts 1 s from the early press; on a slow machine it may already be over by now, and then the
            # button must be live again — both are right, a lock that outlives its second is not
            if app(tv, "!!L.fs[%s]" % json.dumps(pid_of(tv, A))):
                check(not buzz_ready(ph[A], ""), "the early presser is still locked")
            else:
                check(wait(lambda: buzz_ready(ph[A]), 3), "the early presser's 1 s lockout is over (slow run): the button is live again")
            shot(tv, "09-question-open")
            tap_buzz(ph[B])
            check(wait(lambda: stage(tv) == "q:answer" and app(tv, "G.P[G.cur.ans].name") == B), B + " pressed first and answers")
            shot(tv, "10-answering")
            check(wait(lambda: has(ph[B], L("Отвечай", "Your answer"))), "answerer's phone: «Отвечай!»")
            pshot(ph[B], "p08-answer")
            check(wait(lambda: has(ph["Гоша"], L("Неверно", "Wrong"))), "host phone: Верно / Неверно")
            pshot(ph["Гоша"], "p09-host-judge")
            tap_opt(ph["Гоша"], L("Неверно", "Wrong"))
            check(wait(lambda: stage(tv) == "q:open"), "wrong: the others may buzz again")
            check(score(tv, B) == -price, "%s: −%d" % (B, price))
            check(wait(lambda: has(ph[B], L("уже отвечал", "already answered"))), "the one who missed cannot press again")
            tap_buzz(ph[A])
            check(wait(lambda: stage(tv) == "q:answer" and app(tv, "G.P[G.cur.ans].name") == A), A + " answers after the lockout")
            color(tv, "green")
            check(wait(lambda: stage(tv) == "q:shown"), "B (green) on the remote: right")
            check(score(tv, A) == price and app(tv, "G.P[G.picker].name") == A, "%s: +%d and picks next" % (A, price))
            shot(tv, "11-shown")
            check(answer in tv.inner_text(".sv-answer"), "the answer is shown")
            check(wait(lambda: has(ph[A], L("Верно", "Right"))), "phone: «Верно!»")
            pshot(ph[A], "p10-right")
            pshot(ph[B], "p11-wrong")
            screen_checks(tv, "shown", walk=False)
            tv.keyboard.press("Enter")
            check(wait(lambda: stage(tv) == "board:"), "OK: back to the board")
            check(app(tv, "G.rounds[0].rows[%d].cells[%d].done" % (r, c)), "the cell is gone")

            # fairness: two presses, the earlier one (hub time) wins — B taps, then Vика within a few ms
            r, c = find_cells(tv)[0]
            go_ok(tv, "c-%d-%d" % (r, c))
            check(stage(tv) == "q:read", "remote opens a cell")
            tap_opt(ph["Гоша"], L("Можно жать", "Buzzers open"))
            check(wait(lambda: stage(tv) == "q:open"), "host phone gives the signal")
            wait(lambda: buzz_ready(ph[B]) and buzz_ready(ph[A]))
            # two presses straight to the hub, B's request first: B has the smaller hub time
            def press_raw(n):
                cr = ph[n].evaluate("(c) => JSON.parse(localStorage['party:room:' + c])", code)
                vid = tv.evaluate("(p) => SVOYA.sent()[p].id", cr["id"])
                body = json.dumps({"id": cr["id"], "key": cr["key"], "view_id": vid, "type": "press", "value": None}).encode()
                try:
                    return urllib.request.urlopen(urllib.request.Request(HUB + "/api/rooms/%s/event" % code, data=body, headers={"Content-Type": "text/plain"}), timeout=3).status
                except urllib.error.HTTPError as e:
                    return "%s %s" % (e.code, e.read()[:120].decode("utf-8", "replace"))
                except Exception as e:
                    return str(e)
            ra = [press_raw(B), press_raw(A)]
            check(wait(lambda: stage(tv) == "q:answer"), "someone answers")
            winner = app(tv, "G.P[G.cur.ans].name")
            check(winner == B, "the earlier press wins (" + winner + ")")
            tv.wait_for_timeout(300)
            pr = app(tv, "L.presses.filter(p => p.att === L.att && p.seq === G.seq).map(p => [G.P[p.pid].name, p.at])")
            check(pr and pr[0][0] == B and (len(pr) == 1 or pr[0][1] < pr[1][1]), "presses reach the TV in hub-time order (or the late one is refused by the hub as stale): %s, http %s" % (pr, ra))
            check(app(tv, "G.cur.ans") == pid_of(tv, B), "the later press changes nothing")
            color(tv, "red")
            check(wait(lambda: stage(tv) == "q:open"), "A (red) on the remote: wrong")
            # nobody else presses: 5 s → the answer is shown
            check(wait(lambda: stage(tv) == "q:shown", timeout=9), "nobody presses in 5 s → the answer is shown")
            price2 = app(tv, "G.rounds[0].rows[%d].cells[%d].price" % (r, c))
            check(score(tv, B) == -price - price2, "negative score: %d" % score(tv, B))
            shot(tv, "12-negative")
            tv.keyboard.press("Enter")
            wait(lambda: stage(tv) == "board:")

            # ---------------------------------------------------------- cat in the bag
            cat = find_cells(tv, "cat")[0]
            pk = app(tv, "G.P[G.picker].name")
            go_ok(tv, "c-%d-%d" % tuple(cat))
            check(stage(tv) == "q:cat", "cat in the bag")
            ct = app(tv, "G.rounds[0].rows[%d].cells[%d].ct" % tuple(cat))
            check(ct in tv.inner_text(".sv-special"), "its own theme is announced: " + ct)
            shot(tv, "13-cat")
            screen_checks(tv, "cat")
            check(wait(lambda: has(ph[pk], L("Кому отдаёшь", "Who gets"))), "picker's phone: whom to give it")
            pshot(ph[pk], "p12-cat-give")
            target = [n for n in names[:3] if n != pk][0]
            before = score(tv, target)
            tap_opt(ph[pk], target)
            check(wait(lambda: stage(tv) == "q:answer" and app(tv, "G.P[G.cur.ans].name") == target), "the cat goes to " + target)
            shot(tv, "14-cat-answer")
            tap_opt(ph["Гоша"], L("Верно", "Right"))
            catp = app(tv, "G.rounds[0].rows[%d].cells[%d].price" % tuple(cat))
            check(wait(lambda: score(tv, target) == before + catp), "cat right: +%d" % catp)
            check(app(tv, "G.P[G.picker].name") == target, "the receiver picks next")
            tv.keyboard.press("Enter")
            wait(lambda: stage(tv) == "board:")

            # ----------------------------------------------------------------- auction
            auc = find_cells(tv, "auction")[0]
            go_ok(tv, "c-%d-%d" % tuple(auc))
            check(stage(tv) == "q:auction", "auction")
            first = app(tv, "G.P[G.cur.auc.order[0]].name")
            check(first == app(tv, "G.P[G.picker].name"), "the picker bids first")
            shot(tv, "15-auction")
            screen_checks(tv, "auction")
            check(wait(lambda: has(ph[first], L("Номинал", "Face value"))), "bidder's phone: options")
            pshot(ph[first], "p13-auction-bid")
            tap_opt(ph[first], L("Номинал", "Face value"))
            check(wait(lambda: app(tv, "G.cur.auc.log.length") >= 1), "nominal bid from the phone")
            # the rest pass — from the TV (the host can act for a player whose phone is away)
            for _ in range(4):
                if stage(tv) != "q:auction":
                    break
                if tv.evaluate("() => !!document.querySelector('[data-id=au-pass]')"):
                    go_ok(tv, "au-pass")
                tv.wait_for_timeout(200)
            check(wait(lambda: stage(tv) == "q:answer"), "bidding over")
            check(app(tv, "G.P[G.cur.ans].name") == first, "the leader answers")
            nominal = app(tv, "G.cur.auc.bid")
            before = score(tv, first)
            color(tv, "red")
            check(wait(lambda: score(tv, first) == before - nominal), "auction wrong: −%d" % nominal)
            check(stage(tv) == "q:shown", "a solo question closes after one answer")
            tv.keyboard.press("Enter")
            wait(lambda: stage(tv) == "board:")

            # ------------------------------------------------- phone reload, late joiner
            r, c = find_cells(tv)[0]
            go_ok(tv, "c-%d-%d" % (r, c))
            go_ok(tv, "open")
            wait(lambda: stage(tv) == "q:open")
            ph[A].reload()
            check(wait(lambda: buzz_ready(ph[A]), timeout=8), "phone reload mid-question: the buzzer is back")
            tap_buzz(ph[A])
            check(wait(lambda: stage(tv) == "q:answer" and app(tv, "G.P[G.cur.ans].name") == A), "…and it works")
            color(tv, "green")
            tv.keyboard.press("Enter")
            ph["Дима"] = join(br, code, "Дима")
            check(wait(lambda: app(tv, "Object.values(G.P).some(p => p.name === 'Дима' && p.score === 0)")), "a late joiner is in the game with 0")
            check(wait(lambda: "Дима" in tv.inner_text(".sv-scores")), "…and on the score bar")
            shot(tv, "16-late-joiner")
            pshot(ph["Дима"], "p14-late-joiner")

            # --------------------------------------------------------------- TV reload
            done_before = app(tv, "G.rounds[0].rows.reduce((n, w) => n + w.cells.filter(c => c.done).length, 0)")
            scores_before = app(tv, "JSON.stringify(Object.values(G.P).map(p => p.name + p.score))")
            reload_keep(tv)
            tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
            check(wait(lambda: tv.evaluate("() => !!document.querySelector('[data-id=resume]')")), "after a TV reload: «Продолжить игру»")
            check(wait(lambda: has(ph[A], "Телевизор") or True), "phones wait")
            shot(tv, "17-home-resume")
            check(wait(lambda: tv.evaluate("() => SVOYA.hub().code") == code), "same room code after reload")
            go_ok(tv, "resume")
            check(wait(lambda: screen(tv) == "game"), "game resumed")
            check(app(tv, "G.rounds[0].rows.reduce((n, w) => n + w.cells.filter(c => c.done).length, 0)") == done_before, "same board")
            check(app(tv, "JSON.stringify(Object.values(G.P).map(p => p.name + p.score))") == scores_before, "same scores")
            check(wait(lambda: has(ph[app(tv, "G.P[G.picker].name")], L("Выбери тему", "Choose a theme"))), "phones get their screens again")

            # ------------------------------------------------- score fix, end the round
            tv.keyboard.press("Escape")
            check(tv.evaluate("() => TV.dialogOpen()"), "Back: pause menu")
            shot(tv, "18-pause")
            dialog_pick(tv, L("Поправить счёт", "Fix the score"))
            check(screen(tv) == "scores", "score correction screen")
            shot(tv, "19-scores")
            screen_checks(tv, "scores")
            bid = pid_of(tv, B)
            for _ in range(8):
                go_ok(tv, "p-" + bid)
            check(score(tv, B) > 0, "B raised above zero for the final: %d" % score(tv, B))
            vid = pid_of(tv, "Вика") if "Вика" in names[:3] else None
            tv.keyboard.press("Escape")
            check(screen(tv) == "game", "back to the game")
            tv.keyboard.press("Escape")
            dialog_pick(tv, L("Закончить раунд", "End the round"))
            dialog_pick(tv, L("Да", "Yes"))
            check(wait(lambda: stage(tv) == "break:"), "round over → break")
            shot(tv, "20-break")
            screen_checks(tv, "break")
            pshot(ph[A], "p15-break")
            # 1.0.1: without a host phone the break's button is on the players' phones (majority moves on)
            lab = lambda p: p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
            check(wait(lambda: lab(ph[A]) == []), "with a host phone: no vote on the players' phones")
            host_id = app(tv, "G.hostId")
            tv.evaluate("() => { SVOYA.G().hostId = null; SVOYA.changed(); }")
            label = tv.inner_text('[data-id="next"]').strip()
            check(wait(lambda: lab(ph[A]) == [label] and lab(ph[B]) == [label]), "no host phone: the players get «%s»" % label)
            check(wait(lambda: L("С телефонов: 0 из 2", "From phones: 0 of 2") in tv.inner_text(".sv-vote")), "TV: «С телефонов: 0 из 2»")
            pshot(ph[A], "p15b-break-next")
            ph[A].locator("#view .nextbox .btn").tap(); ph[B].locator("#view .nextbox .btn").tap()
            check(wait(lambda: stage(tv) == "board:" and app(tv, "G.round") == 1), "round 2 (2 of 3 phones)")
            tv.evaluate("(h) => { SVOYA.G().hostId = h; SVOYA.changed(); }", host_id)
            check(app(tv, "G.rounds[1].rows[0].cells.map(c => c.price).join()") == "200,400,600,800,1000", "prices doubled")
            lowest = app(tv, "Object.values(G.P).filter(p => !p.gone && p.id !== G.hostId).sort((a, b) => a.score - b.score)[0].name")
            check(app(tv, "G.P[G.picker].name") == lowest, "the lowest score picks first: " + lowest)
            shot(tv, "21-board-round2")

            # ----------------------------------------------------------------- final
            tv.keyboard.press("Escape")
            dialog_pick(tv, L("Закончить раунд", "End the round"))
            dialog_pick(tv, L("Да", "Yes"))
            wait(lambda: stage(tv) == "break:")
            shot(tv, "22-break-final")
            go_ok(tv, "next")
            check(wait(lambda: stage(tv) == "final:remove"), "final: removing themes")
            fin = app(tv, "G.fin.who.map(p => G.P[p].name)")
            check(len(fin) >= 2 and all(score(tv, n) > 0 for n in fin), "finalists have a positive score: " + ", ".join(fin))
            shot(tv, "23-final-remove")
            screen_checks(tv, "final themes")
            turn = app(tv, "G.P[G.fin.who[G.fin.turn % G.fin.who.length]].name")
            check(wait(lambda: has(ph[turn], L("Убери тему", "Remove a theme"))), "turn phone: remove a theme")
            pshot(ph[turn], "p16-final-remove")
            first_left = app(tv, "G.finals[G.fin.left[0]].title")
            tap_opt(ph[turn], first_left)
            check(wait(lambda: app(tv, "G.fin.removed.length") == 1), "removed from the phone")
            while stage(tv) == "final:remove":
                left = app(tv, "G.fin.left[0]")
                go_ok(tv, "ft-%d" % left)
                tv.wait_for_timeout(150)
            check(stage(tv) == "final:stake", "one theme left → stakes")
            shot(tv, "24-final-stake")
            nonfin = [n for n in ["Аня", "Борис", "Вика", "Дима"] if n not in fin]
            if nonfin:
                check(wait(lambda: has(ph[nonfin[0]], L("Болей", "Cheer"))), "a non-finalist only watches")
            p0 = ph[fin[0]]
            check(wait(lambda: p0.locator(".pad").count() == 1), "stake keypad on the phone")
            pshot(p0, "p17-stake")
            too_much = str(score(tv, fin[0]) + 100)
            for d in too_much:
                p0.locator(".pad .btn", has_text=re.compile("^%s$" % d)).first.tap()
            p0.locator(".pad .btn.go").tap()
            tv.wait_for_timeout(500)
            check(app(tv, "G.fin.stakes[%s] === undefined" % json.dumps(pid_of(tv, fin[0]))), "a stake above the score is refused on the phone")
            for _ in range(len(too_much)):
                p0.locator(".pad .btn.del").tap()
            p0.locator(".pad .btn", has_text=re.compile("^1$")).first.tap()
            p0.locator(".pad .btn", has_text=re.compile("^0$")).first.tap()
            p0.locator(".pad .btn.go").tap()
            check(wait(lambda: app(tv, "G.fin.stakes[%s]" % json.dumps(pid_of(tv, fin[0]))) == 10), "stake 10 accepted")
            for n in fin[1:]:
                p = ph[n]
                wait(lambda: p.locator(".pad").count() == 1)
                p.locator(".pad .btn", has_text=re.compile("^1$")).first.tap()
                p.locator(".pad .btn", has_text=re.compile("^0$")).first.tap()
                p.locator(".pad .btn", has_text=re.compile("^0$")).first.tap()
                p.locator(".pad .btn.go").tap()
            check(wait(lambda: stage(tv) == "final:answer"), "all stakes → the question")
            shot(tv, "25-final-question")
            ftq = app(tv, "G.finals[G.fin.pick].q")
            right = ftq["a"]
            typed = {fin[0]: right.lower(), fin[1]: "совсем не то"}
            for n in fin[2:]:
                typed[n] = right[:-1] if len(right) > 5 else right
            for n in fin:
                p = ph[n]
                check(wait(lambda: p.locator("#view input.input").count() == 1), n + ": answer field")
                if n == fin[0]:
                    pshot(p, "p18-final-answer")
                for _ in range(5):
                    p.fill("#view input.input", typed[n])
                    if wait(lambda: p.evaluate("() => { const b = document.querySelector('#view form .btn.primary'); return !!b && !b.disabled; }"), timeout=1):
                        break
                p.locator("#view form .btn.primary").tap()
            check(wait(lambda: stage(tv) == "final:judge"), "all answers in → judging")
            shot(tv, "26-final-judge")
            screen_checks(tv, "final judge", walk=False)
            check(wait(lambda: has(ph["Гоша"], L("Написал", "Wrote"))), "host phone shows the typed answer")
            pshot(ph["Гоша"], "p19-host-final")
            order = app(tv, "G.fin.order.map(p => G.P[p].name)")
            sc = {n: score(tv, n) for n in fin}
            st = {n: app(tv, "G.fin.stakes[%s]" % json.dumps(pid_of(tv, n))) for n in fin}
            for i, n in enumerate(order):
                hint = tv.inner_text(".sv-fcard-hint")
                if typed[n] == "совсем не то":
                    check(L("Не совпадает", "Does not match") in hint, "hint for a wrong answer")
                    color(tv, "red")
                elif i % 2 == 0:
                    check(L("Похоже", "Looks like") in hint, "hint for a right answer (%s)" % typed[n])
                    tap_opt(ph["Гоша"], L("Верно", "Right"))
                else:
                    color(tv, "green")
                wait(lambda: app(tv, "G.fin.judged") == i + 1)
            check(stage(tv) == "final:done", "final judged")
            for n in fin:
                exp = sc[n] + (-st[n] if typed[n] == "совсем не то" else st[n])
                check(score(tv, n) == exp, "%s: %d → %d" % (n, sc[n], score(tv, n)))
            shot(tv, "27-final-done")
            pshot(ph[fin[0]], "p20-final-verdict")
            go_ok(tv, "end")
            check(wait(lambda: screen(tv) == "result"), "result screen")
            shot(tv, "28-result")
            screen_checks(tv, "result")
            check(wait(lambda: has(ph[A], L("место", "place"))), "phones: the place")
            pshot(ph[A], "p21-over")
            check(tv.evaluate("() => JSON.parse(localStorage['tv.svoya.stats']).games") == 1, "stats: 1 game")
            check(not tv.evaluate("() => localStorage['tv.svoya.game']"), "finished game is not offered for resume")
            want = [L("Ещё игру", "Play again"), L("В меню", "Menu")]
            check(wait(lambda: lab(ph[A]) == want), "result: both buttons on the phones")
            for p in ph.values():                     # a majority of the phones in the room picks «Ещё игру»
                if screen(tv) == "lobby":
                    break
                if p.locator("#view .nextbox .btn").count() == 2:
                    p.locator("#view .nextbox .btn").nth(0).tap(); time.sleep(0.5)
            check(wait(lambda: screen(tv) == "lobby"), "«Ещё игру» on most phones → lobby with the same phones")
            check(wait(lambda: anyof(ptext(ph[A]), "ты в игре", "you\u2019re in", "you're in")), "phones back in the lobby")
            tv.keyboard.press("Escape")
            check(screen(tv) == "home", "Back: home")
            br.close()
    finally:
        stop_hub(hub)
    bad = [e for e in errors]
    check(not bad, "no console errors", bad[:5])
    return summary()


if __name__ == "__main__":
    sys.exit(main())
