#!/usr/bin/env python3
"""«Next» from the phones (party.js 1.4.0): room.nextVote() + the phone page's «Next» button.

Run:  python3 tests/next_test.py      (own hub on port 8797; PARTY_TEST_PORT=… to change;
      PARTY_SERVER_CMD="dotnet …/HubTest.dll {port} party" runs it against the C# hub)

Covers: the majority rule ceil(n/2) for 1..6 players with real phones, the button under a revealed choice (the
answer and the result banner stay), a press after the view's timer ran out and after the player had answered,
idempotent presses, the TV badge and the phone's counter, a view sent while the vote is open keeping the button,
a phone reload, players leaving (the majority shrinks and the vote can pass), closing the vote (the TV's own OK),
presses never reaching onEvent, a vote with no phones, the same key reusing the vote, English texts.
"""
import json, os, subprocess, sys, tempfile, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(ROOT, "shots")
PORT = int(os.environ.get("PARTY_TEST_PORT") or 8797)
HUB = "http://127.0.0.1:%d" % PORT
TMP = tempfile.mkdtemp(prefix="party-next-")
STATE = os.path.join(TMP, "state.json")
results, console_errors = [], []
SERVER = [None]
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
NAMES = ["Аня", "Борис", "Вика", "Гоша", "Даша", "Егор"]


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + str(extra)[:300]) if (extra and not cond) else ""), flush=True)
    return bool(cond)


def start_server():
    alt = os.environ.get("PARTY_SERVER_CMD")
    if alt:
        cmd = alt.replace("{port}", str(PORT)).replace("{state}", STATE).split()
    else:
        cmd = [sys.executable, os.path.join(ROOT, "server.py"), "--port", str(PORT), "--host", "127.0.0.1",
               "--state", STATE, "--no-packs"]
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            break
        except Exception:
            time.sleep(0.1)
    SERVER[0] = p
    return p


def wait(fn, timeout=6.0, step=0.05):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(step)
    try:
        return fn()
    except Exception:
        return None


def watch(page, name):
    page.on("console", lambda m: m.type == "error" and console_errors.append((name, m.text)))
    page.on("pageerror", lambda e: console_errors.append((name, "PAGEERROR " + str(e))))


def shot(page, name):
    page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(SHOTS, name + ".png"))


def next_labels(p):
    return p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")


def main():
    os.makedirs(SHOTS, exist_ok=True)
    start_server()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        tv = browser.new_context(viewport={"width": 1280, "height": 720}).new_page(); watch(tv, "tv")
        tv.goto("file://" + os.path.join(HERE, "host-harness.html") + "?hub=" + HUB + "&game=next")
        code = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"))
        check(code, "room created", code)
        tv.evaluate("""() => { H.passed = 0; H.changes = []; window.open_ = function (o) {
            o = o || {}; o.onPass = function (id) { H.passed++; H.win = id; }; o.onChange = function (s) { H.changes.push(s); };
            H.vote = H.room.nextVote(o); return H.vote.state(); }; }""")

        print("\n[1] the majority rule")
        need = tv.evaluate("[0,1,2,3,4,5,6,7,8].map(Party.nextNeed)")
        check(need == [0, 1, 1, 2, 2, 3, 3, 4, 4], "Party.nextNeed 0..8 -> 0 1 1 2 2 3 3 4 4", need)
        check(tv.evaluate("Party.version") >= "1.4.0", "party.js 1.4.0 or newer")
        st = tv.evaluate("open_({})")
        check({k: st[k] for k in ("open", "votes", "need", "total")} == {"open": True, "votes": 0, "need": 0, "total": 0}, "no phones: a vote has nobody to count and never passes", st)
        tv.evaluate("H.room.nextVote(null)")
        check(tv.evaluate("H.room.vote() === null && !H.vote.isOpen()"), "room.nextVote(null) closes it")

        phones = []
        for i, n in enumerate(NAMES):
            p = browser.new_context(**IPHONE).new_page(); watch(p, "phone:" + n)
            p.goto("%s/?r=%s" % (HUB, code))
            p.fill("#name", n)
            p.tap("#go")
            phones.append(p)
        check(wait(lambda: tv.evaluate("H.joins.length") == 6), "6 phones joined", tv.evaluate("H.joins"))
        ids = [tv.evaluate("byName(%s)" % json.dumps(n)) for n in NAMES]

        def send(target, view, patch=False):
            tv.evaluate("(a) => H.room[a[2] ? 'update' : 'send'](a[0], a[1])", [target, view, patch])

        def nbtn(p):
            return p.locator(".nextbox .btn")

        print("\n[2] 1..6 players: the vote passes exactly at ceil(n/2) presses")
        for n in range(1, 7):
            vid = "q%d" % n
            tv.evaluate("H.events.length = 0; H.passed = 0")
            send("all", {"type": "choice", "id": vid, "text": "Вопрос %d" % n, "timer": {"seconds": 1},
                         "options": [{"id": "a", "text": "Раз"}, {"id": "b", "text": "Два"}]})
            wait(lambda: all(p.locator(".opts .btn").count() == 2 for p in phones))
            phones[0].locator(".opts .btn").nth(0).tap()
            wait(lambda: len(tv.evaluate("H.events")) == 1)
            time.sleep(1.4)                       # the timer is over: an ordinary event would be «late» now
            send("all", {"reveal": {"correct": "a", "text": "+100"}}, True)
            wait(lambda: phones[0].locator(".result").count() == 1)
            st = tv.evaluate("(ids) => open_({players: ids})", ids[:n])
            want = (n + 1) // 2
            check(st["need"] == want and st["total"] == n, "%d players: need %d" % (n, want), st)
            ok = wait(lambda: all(nbtn(phones[i]).count() == 1 for i in range(n)) and all(nbtn(phones[i]).count() == 0 for i in range(n, 6)))
            check(ok, "%d players: the button is on their phones only" % n)
            if n == 3:
                shot(phones[0], "n1-choice-reveal-next")
                check(phones[0].locator(".result.good").count() == 1 and phones[0].locator(".opts .btn.is-right").count() == 1,
                      "the answer and «Верно!» stay under the button")
                check(phones[1].locator(".opts .btn:disabled").count() == 2, "options stay disabled")
                check(wait(lambda: "Дальше: 0 из 2" in phones[1].inner_text(".nextbox")), "phone counter «Дальше: 0 из 2»", phones[1].inner_text(".nextbox"))
            for k in range(want):
                check(tv.evaluate("H.passed") == 0, "%d players: not yet after %d presses" % (n, k))
                nbtn(phones[k]).tap()
                if k == 0:
                    check(wait(lambda: phones[0].locator(".nextbox .status.ok").count() == 1), "%d players: the presser sees «Ждём остальных»" % n)
                    if want > 1:
                        check(wait(lambda: tv.evaluate("H.vote.state().votes") == 1), "%d players: TV counted 1" % n)
                        if n == 3:
                            # a second press (another request for the same view) is ignored
                            phones[0].evaluate("""(a) => fetch('/api/rooms/' + a[0] + '/event', {method: 'POST', body: JSON.stringify({
                                id: JSON.parse(localStorage.getItem('party:room:' + a[0])).id, key: JSON.parse(localStorage.getItem('party:room:' + a[0])).key,
                                view_id: a[1], type: 'action', value: '_next', cid: 'again'})})""", [code, vid])
                            time.sleep(0.5)
                            check(tv.evaluate("H.vote.state().votes") == 1 and tv.evaluate("H.passed") == 0, "a second press of the same player counts once")
                            check(wait(lambda: "Дальше: 1 из 2" in phones[2].inner_text(".nextbox")), "other phones see «Дальше: 1 из 2»")
                            badge = tv.evaluate("(function(){ var b = H.vote.mount(document.body); return b.textContent; })()")
                            check(badge == "Дальше с телефонов: 1 из 2", "TV badge «Дальше с телефонов: 1 из 2»", badge)
                            phones[1].reload()
                            check(wait(lambda: nbtn(phones[1]).count() == 1 and phones[1].locator(".result").count() == 1),
                                  "a reloaded phone gets the button back (with the reveal)")
                            phones[0].reload()
                            check(wait(lambda: phones[0].locator(".nextbox .status.ok").count() == 1), "a reloaded phone that pressed still shows «Ждём остальных»")
            check(wait(lambda: tv.evaluate("H.passed") == 1), "%d players: passed after %d presses" % (n, want))
            check(not tv.evaluate("H.vote.isOpen()") and tv.evaluate("H.room.vote()") is None, "%d players: the vote closed itself" % n)
            if n == 3:
                check(tv.evaluate("document.querySelector('.party-next') === null"), "the TV badge is removed when it passes")
            evs = tv.evaluate("H.events")
            check(len(evs) == 1 and evs[0]["type"] == "answer", "%d players: presses never reach onEvent" % n, evs)
            if n < 6 and want < n:
                nbtn(phones[want]).tap()       # pressing after it passed: nothing more
                time.sleep(0.4)
                check(tv.evaluate("H.passed") == 1, "%d players: a late press does not pass it twice" % n)

        print("\n[3] the TV moves on by itself (remote OK): presses after that do nothing")
        tv.evaluate("H.passed = 0")
        send("all", {"type": "message", "id": "m1", "title": "Счёт", "text": "Ты на 1-м месте"})
        wait(lambda: all(p.locator(".msg").count() == 1 for p in phones))
        tv.evaluate("open_({})")
        check(wait(lambda: all(nbtn(p).count() == 1 for p in phones)), "a message view gets the button too (all 6)")
        shot(phones[2], "n2-message-next")
        check(tv.evaluate("H.vote.state().need") == 3, "6 players online: need 3")
        nbtn(phones[0]).tap(); nbtn(phones[1]).tap()
        wait(lambda: tv.evaluate("H.vote.state().votes") == 2)
        tv.evaluate("H.vote.close()")           # what a game does on the remote's OK
        send("all", {"type": "message", "id": "m2", "title": "Вопрос 2", "text": "Смотри на экран"})
        check(wait(lambda: all(nbtn(p).count() == 0 for p in phones)), "the next screen has no button")
        time.sleep(0.3)
        check(tv.evaluate("H.passed") == 0, "closed vote never passes")

        print("\n[4] a view sent while the vote is open keeps the button; the same key = the same vote")
        tv.evaluate("H.passed = 0")
        tv.evaluate("open_({key: 'k1'})")
        wait(lambda: all(nbtn(p).count() == 1 for p in phones))
        nbtn(phones[3]).tap()
        wait(lambda: tv.evaluate("H.vote.state().votes") == 1)
        send("all", {"type": "message", "title": "Раунд окончен", "text": "Новый текст", "locked": True, "timer": {"seconds": 1}})
        check(wait(lambda: "Новый текст" in phones[0].inner_text("#view") and nbtn(phones[0]).count() == 1), "a new view sent to everyone carries the button")
        check(wait(lambda: phones[3].locator(".nextbox .status.ok").count() == 1 and "Новый текст" in phones[3].inner_text("#view")),
              "…and the player who pressed still shows «Ждём остальных»")
        same = tv.evaluate("H.room.nextVote({key: 'k1', onPass: function () { H.passed += 10; }}) === H.vote")
        check(same and tv.evaluate("H.vote.state().votes") == 1, "the same key returns the open vote (votes kept)")
        time.sleep(1.3)                          # the sent view had a timer of 1 s: it must have been dropped
        nbtn(phones[4]).tap()
        check(wait(lambda: tv.evaluate("H.vote.state().votes") == 2), "a press after that view's timer still counts")
        nbtn(phones[5]).tap()
        check(wait(lambda: tv.evaluate("H.passed") == 10), "passes with the new onPass")

        print("\n[5] players leaving: the majority shrinks")
        tv.evaluate("H.passed = 0")
        tv.evaluate("(ids) => open_({players: ids})", ids[:3])
        wait(lambda: all(nbtn(phones[i]).count() == 1 for i in range(3)))
        nbtn(phones[0]).tap()
        wait(lambda: tv.evaluate("H.vote.state().votes") == 1)
        check(tv.evaluate("(function (s) { return [s.votes, s.need, s.total]; })(H.vote.state())") == [1, 2, 3], "3 players, 1 pressed: need 2")
        phones[2].tap("#menu"); phones[2].tap("#quit")          # Вика leaves for good
        check(wait(lambda: tv.evaluate("H.passed") == 1), "Вика left: 2 players, need 1 -> passes", tv.evaluate("H.vote.state()"))
        tv.evaluate("H.passed = 0")
        tv.evaluate("(ids) => open_({players: ids})", ids[:2] + ids[3:5])      # Аня Борис Гоша Даша
        wait(lambda: nbtn(phones[3]).count() == 1)
        check(tv.evaluate("H.vote.state().need") == 2, "4 players: need 2")
        phones[4].goto("about:blank")                            # Даша's phone goes away (offline)
        check(wait(lambda: tv.evaluate("H.vote.state().total") == 3, 30), "offline phone stops counting (3 left)", tv.evaluate("H.vote.state()"))
        nbtn(phones[3]).tap()
        check(wait(lambda: tv.evaluate("H.vote.state().votes") == 1), "Гоша pressed")
        time.sleep(0.3)
        check(tv.evaluate("H.passed") == 0, "1 of 3 is not enough")
        phones[1].context.close()                                # Борис gone too (offline)
        check(wait(lambda: tv.evaluate("H.passed") == 1, 30), "Борис offline: 2 players, need 1 -> passes", tv.evaluate("H.vote.state()"))

        print("\n[5b] several choices (final screen: Play again / Menu)")
        alive = [0, 3, 5]                        # Аня, Гоша, Егор are still online
        tv.evaluate("H.passed = 0; H.win = null")
        send([ids[i] for i in alive], {"type": "message", "id": "fin", "title": "Итоги", "text": "Ты на 2-м месте"})
        wait(lambda: all(phones[i].locator(".msg").count() == 1 for i in alive))
        st = tv.evaluate("(ids) => open_({players: ids, options: [{id: 'again', text: 'Ещё партия'}, {id: 'menu', text: 'В меню'}]})", [ids[i] for i in alive])
        check(st["need"] == 2 and st["counts"] == {"again": 0, "menu": 0}, "3 players, two choices: need 2 for one of them", st)
        mb = lambda i: phones[i].locator(".nextbox.many .btn")
        check(wait(lambda: all(mb(i).count() == 2 for i in alive)), "every phone shows both choices")
        check(mb(0).nth(0).inner_text().startswith("Ещё партия") and mb(0).nth(1).inner_text().startswith("В меню"), "same labels as the TV", mb(0).nth(0).inner_text())
        tv.evaluate("document.body.appendChild(H.vote.badge()); document.body.appendChild(H.vote.badge('again'))")
        mb(0).nth(0).tap()                       # Аня: again
        check(wait(lambda: tv.evaluate("H.vote.state().counts.again") == 1), "Аня votes «Ещё партия»")
        check(wait(lambda: "1 из 2" in mb(3).nth(0).inner_text() and "0 из 2" in mb(3).nth(1).inner_text()), "the other phones see the counts")
        check(wait(lambda: phones[0].locator(".nextbox .btn.is-picked").count() == 1 and "✓" in mb(0).nth(0).inner_text()), "Аня's choice is marked")
        shot(phones[0], "n4-choices")
        bt = tv.evaluate("H.vote.badge().textContent + ' | ' + H.vote.badge('again').textContent")
        check(bt == "С телефонов, нужно 2: Ещё партия 1 · В меню 0 | 1 из 2", "TV: «С телефонов, нужно 2: Ещё партия 1 · В меню 0» and «1 из 2» by the button", bt)
        mb(3).nth(1).tap()                       # Гоша: menu
        check(wait(lambda: tv.evaluate("H.vote.state().counts.menu") == 1) and tv.evaluate("H.passed") == 0, "1 : 1 — nobody has the majority yet")
        mb(0).nth(1).tap()                       # Аня changes her mind: menu
        check(wait(lambda: tv.evaluate("H.passed") == 1), "Аня switched to «В меню»: 2 of 3 -> passes")
        check(tv.evaluate("H.win") == "menu", "onPass gets the winning choice (menu)", tv.evaluate("H.win"))
        check(tv.evaluate("document.querySelectorAll('.party-next').length") == 0, "TV badges removed")
        # one labelled button
        tv.evaluate("H.passed = 0; H.win = null")
        tv.evaluate("(ids) => open_({players: ids, text: 'Следующий раунд'})", [ids[i] for i in alive])
        check(wait(lambda: nbtn(phones[5]).count() == 1 and nbtn(phones[5]).inner_text() == "Следующий раунд"), "a single button with the TV's label")
        check(wait(lambda: "Нажали 0 из 2" in phones[5].inner_text(".nextbox")), "…and «Нажали 0 из 2»")
        check(tv.evaluate("H.vote.badge().textContent") == "С телефонов: 0 из 2", "TV: «С телефонов: 0 из 2»")
        nbtn(phones[5]).tap(); nbtn(phones[3]).tap()
        check(wait(lambda: tv.evaluate("H.passed") == 1 and tv.evaluate("H.win") == "next"), "passes with id 'next'")
        tv.evaluate("(ids) => open_({players: ids, options: [{id: 'go', text: 'Начать'}]})", [ids[i] for i in alive])
        check(wait(lambda: nbtn(phones[5]).count() == 1 and nbtn(phones[5]).inner_text() == "Начать"), "options with one choice = one labelled button")
        nbtn(phones[5]).tap(); nbtn(phones[0]).tap()
        check(wait(lambda: tv.evaluate("H.win") == "go"), "…passing with its id")

        print("\n[5c] room.voteButtons: the TV's own buttons, clicked like the remote's OK")
        tv.evaluate("""() => { H.clicked = []; var box = document.createElement('div'); box.id = 'btns'; document.body.appendChild(box);
            ['Следующий раунд', 'В меню'].forEach(function (t, i) { var b = document.createElement('div'); b.textContent = t; b.className = 'b' + i;
              b.addEventListener('click', function () { H.clicked.push(t); }); box.appendChild(b); });
            H.vote = H.room.voteButtons([box.children[0], box.children[1]]); }""")
        check(wait(lambda: next_labels(phones[0]) == ["Следующий раунд", "В меню"]), "phones get the TV buttons' labels", next_labels(phones[0]))
        mbtn = lambda i: phones[i].locator(".nextbox.many .btn")
        mbtn(0).nth(0).tap(); mbtn(3).nth(0).tap()
        check(wait(lambda: tv.evaluate("H.clicked") == ["Следующий раунд"]), "majority -> that TV button is clicked", tv.evaluate("H.clicked"))
        tv.evaluate("() => { H.clicked = []; H.vote = H.room.voteButtons([document.querySelector('#btns .b0')]); }")
        check(wait(lambda: nbtn(phones[0]).count() == 1 and nbtn(phones[0]).inner_text() == "Следующий раунд"), "one TV button -> one labelled phone button")
        tv.evaluate("() => { document.querySelector('#btns').hidden = true; }")
        check(wait(lambda: not tv.evaluate("H.vote.isOpen()"), 3), "the button left the screen -> the vote is over")
        nbtn(phones[0]).tap() if nbtn(phones[0]).count() else None
        time.sleep(0.4)
        check(tv.evaluate("H.clicked") == [], "…and a late press clicks nothing")
        tv.evaluate("() => { document.querySelector('#btns').remove(); }")

        print("\n[6] English")
        tv2 = browser.new_context(viewport={"width": 1280, "height": 720}).new_page(); watch(tv2, "tv-en")
        tv2.goto("file://" + os.path.join(HERE, "host-harness.html") + "?hub=" + HUB + "&game=next-en&lang=en")
        code2 = wait(lambda: tv2.evaluate("H.ready.length && H.ready[0].code"))
        pe = browser.new_context(**IPHONE).new_page(); watch(pe, "phone:Sam")
        pe.goto("%s/?r=%s&l=en" % (HUB, code2)); pe.fill("#name", "Sam"); pe.tap("#go")
        wait(lambda: tv2.evaluate("H.joins.length") == 1)
        tv2.evaluate("H.room.send('all', {type: 'message', id: 'e1', title: 'Score', text: 'You are 1st'})")
        wait(lambda: pe.locator(".msg").count() == 1)
        tv2.evaluate("H.v = H.room.nextVote({onPass: function () { H.p = 1; }}); document.body.appendChild(H.v.badge())")
        check(wait(lambda: nbtn(pe).count() == 1 and nbtn(pe).inner_text() == "Next" and "Next: 0 of 1" in pe.inner_text(".nextbox")),
              "phone: «Next» and «Next: 0 of 1»", pe.inner_text("#view"))
        check(tv2.evaluate("H.v.badge().textContent") == "Next from phones: 0 of 1", "TV badge in English", tv2.evaluate("H.v.badge().textContent"))
        shot(pe, "n3-next-en")
        nbtn(pe).tap()
        check(wait(lambda: tv2.evaluate("H.p") == 1), "one player: one press is enough")

        browser.close()
    bad_console = [e for e in console_errors if "status of 409" not in e[1] and "ERR_" not in e[1]]
    for e in bad_console:
        print("   UNEXPECTED", e)
    check(not bad_console, "no unexpected console errors")
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    for l in bad:
        print("  FAILED:", l)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    try:
        main()
    finally:
        if SERVER[0] is not None and SERVER[0].poll() is None:
            SERVER[0].kill()
