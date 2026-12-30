#!/usr/bin/env python3
"""The host role (party.js 1.5.0): room.hostRole() + the phone page's host box.

Run:  python3 tests/host_test.py      (own hub on port 8798; PARTY_TEST_PORT=… to change;
      PARTY_SERVER_CMD="dotnet …/HubTest.dll {port} party" runs it against the C# hub)

Covers: nobody hosts -> «Become the host» takes it at once; a request to the host (the host agrees -> at once; the
host says no and a majority of the others still passes it); a hand-over the other player declines / accepts; the
host steps down; the host leaves for good -> the next player is offered the role, a «no» passes it on; the host
offline and nobody else to ask -> the request passes at once; the TV sets the host; closing the role (game on)
hides the box and ignores presses; host actions never reach onEvent; a view sent while open keeps the box (also
together with a «Next» vote); the TV badge; English texts.
"""
import json, os, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(ROOT, "shots")
PORT = int(os.environ.get("PARTY_TEST_PORT") or 8798)
HUB = "http://127.0.0.1:%d" % PORT
TMP = tempfile.mkdtemp(prefix="party-host-")
STATE = os.path.join(TMP, "state.json")
results, console_errors = [], []
SERVER = [None]
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
NAMES = ["Аня", "Борис", "Вика", "Гоша"]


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


def box(p):
    try:
        return p.inner_text("#view .hostbox")
    except Exception:
        return ""


def tap(p, label):
    """tap the host-box button whose text starts with label"""
    btns = p.locator("#view .hostbox .btn")
    for i in range(btns.count()):
        if btns.nth(i).inner_text().strip().startswith(label) and btns.nth(i).is_enabled():
            btns.nth(i).tap()
            return True
    return False


def labels(p):
    return p.evaluate("() => Array.from(document.querySelectorAll('#view .hostbox .btn')).map(b => b.textContent)")


def main():
    os.makedirs(SHOTS, exist_ok=True)
    start_server()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        tv = browser.new_context(viewport={"width": 1280, "height": 720}).new_page(); watch(tv, "tv")
        tv.goto("file://" + os.path.join(HERE, "host-harness.html") + "?hub=" + HUB + "&game=hostrole")
        code = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"))
        check(code, "room created", code)
        check(tv.evaluate("Party.version") >= "1.5.0", "party.js 1.5.0 or newer")
        tv.evaluate("""() => { H.changes = []; H.role = H.room.hostRole({ about: 'Ведущий читает вопросы и судит.', none: 'Без ведущего — судит пульт',
            onChange: function (id, how) { H.changes.push([id ? H.room.player(id).name : null, how]); } });
            H.role.open(); H.b = H.role.badge(); document.body.appendChild(H.b);
            H.lobby = function (ids) { (ids || H.room.players().map(function (p) { return p.id; })).forEach(function (id) {
              H.room.send(id, { type: 'lobby', id: 'lob', header: 'Проверка' }); }); }; }""")
        check(tv.evaluate("H.b.textContent") == "Без ведущего — судит пульт", "TV badge without a host: the game's text", tv.evaluate("H.b.textContent"))

        phones = []
        for n in NAMES[:3]:
            p = browser.new_context(**IPHONE).new_page(); watch(p, "phone:" + n)
            p.goto("%s/?r=%s" % (HUB, code)); p.fill("#name", n); p.tap("#go")
            phones.append(p)
        check(wait(lambda: tv.evaluate("H.joins.length") == 3), "3 phones joined")
        ids = [tv.evaluate("byName(%s)" % json.dumps(n)) for n in NAMES[:3]]
        tv.evaluate("H.lobby()")
        A, B, V = phones
        print("\n[1] nobody hosts: «Become the host» takes it at once")
        check(wait(lambda: all("Ведущего пока нет" in box(p) for p in phones)), "every phone: «Ведущего пока нет»", box(A))
        check("Ведущий читает вопросы и судит." in box(A), "the game's «about» text is shown")
        check(labels(A) == ["Стать ведущим"], "one button «Стать ведущим»", labels(A))
        shot(B, "h1-no-host")
        tap(A, "Стать ведущим")
        check(wait(lambda: tv.evaluate("H.role.id()") == ids[0]), "Аня is the host")
        check(tv.evaluate("H.changes") == [["Аня", "claim"]], "onChange(Аня, 'claim')", tv.evaluate("H.changes"))
        check(wait(lambda: "Ты ведущий" in box(A)), "Аня: «Ты ведущий»", box(A))
        check(wait(lambda: "Аня" in box(B) and "Хочу быть ведущим" in box(B)), "Борис: «Ведущий Аня» + «Хочу быть ведущим»", box(B))
        check(tv.evaluate("H.b.textContent") == "★ Ведущий: Аня", "TV badge «★ Ведущий: Аня»", tv.evaluate("H.b.textContent"))
        check(labels(A) == ["Передать роль", "Не вести"], "host: «Передать роль», «Не вести»", labels(A))
        shot(A, "h2-you-host")
        check(tv.evaluate("H.events.length") == 0, "host presses never reach onEvent")

        print("\n[2] a request: the host says no, the majority of the others still passes it")
        tap(B, "Хочу быть ведущим")
        check(wait(lambda: "Борис хочет быть ведущим" in box(A)), "Аня sees «Борис хочет быть ведущим»", box(A))
        check(labels(A) == ["Передать: Борис", "Оставить себе"], "…with «Передать: Борис» / «Оставить себе»", labels(A))
        check(wait(lambda: "Ждём: согласится Аня" in box(B)), "Борис waits for Аня or the others", box(B))
        check(wait(lambda: "За: 0 из 1" in box(V) and "Я за" in labels(V)), "Вика: «Я за», «За: 0 из 1»", box(V))
        check("Борис просит роль (0 из 1)" in tv.evaluate("H.b.textContent"), "TV badge shows the request", tv.evaluate("H.b.textContent"))
        shot(A, "h3-request-host")
        shot(V, "h4-request-other")
        tap(A, "Оставить себе")
        check(wait(lambda: "Аня против" in box(B)), "Борис: «Аня против…»", box(B))
        check(tv.evaluate("H.role.id()") == ids[0], "still Аня")
        tap(V, "Я за")
        check(wait(lambda: tv.evaluate("H.role.id()") == ids[1]), "Вика agreed: 1 of 1 -> Борис is the host")
        check(tv.evaluate("H.changes[H.changes.length - 1]") == ["Борис", "vote"], "onChange(Борис, 'vote')")
        check(wait(lambda: "Ты ведущий" in box(B) and "Борис" in box(A)), "phones follow")

        print("\n[3] hand-over: declined, then accepted")
        tap(B, "Передать роль")
        check(wait(lambda: labels(B) == ["Аня", "Вика", "Назад"]), "Борис picks whom: Аня, Вика, Назад", labels(B))
        shot(B, "h5-hand-over")
        tap(B, "Вика")
        check(wait(lambda: "Борис передаёт тебе роль ведущего. Будешь ведущим?" in box(V)), "Вика is asked", box(V))
        check(wait(lambda: "Ждём ответа: Вика" in box(B)), "Борис: «Ждём ответа: Вика»", box(B))
        shot(V, "h6-offer")
        tap(V, "Нет, спасибо")
        check(wait(lambda: "Передать роль" in labels(B)), "declined: Борис is still the host")
        check(tv.evaluate("H.role.id()") == ids[1], "still Борис")
        tap(B, "Передать роль"); wait(lambda: "Вика" in labels(B)); tap(B, "Вика")
        wait(lambda: "Да, буду вести" in labels(V))
        tap(V, "Да, буду вести")
        check(wait(lambda: tv.evaluate("H.role.id()") == ids[2]), "accepted: Вика is the host")
        check(tv.evaluate("H.changes[H.changes.length - 1]") == ["Вика", "offer"], "onChange(Вика, 'offer')")

        print("\n[4] the host agrees to a request: at once")
        wait(lambda: "Хочу быть ведущим" in labels(A))
        tap(A, "Хочу быть ведущим")
        wait(lambda: "Передать: Аня" in labels(V))
        tap(V, "Передать: Аня")
        check(wait(lambda: tv.evaluate("H.role.id()") == ids[0]), "Вика hands over to Аня")
        check(tv.evaluate("H.changes[H.changes.length - 1]") == ["Аня", "agree"], "onChange(Аня, 'agree')")
        tv.evaluate("H.lobby()")
        check(wait(lambda: "Ты ведущий" in box(A) and "Аня" in box(B)), "a new view sent while open keeps the box")

        print("\n[5] the TV sets the host, and «no host»")
        tv.evaluate("(id) => H.role.set(id)", ids[1])
        check(wait(lambda: "Ты ведущий" in box(B)), "TV: Борис", box(B))
        check(tv.evaluate("H.changes[H.changes.length - 1]") == ["Борис", "tv"], "onChange(Борис, 'tv')")
        tv.evaluate("H.role.set(null)")
        check(wait(lambda: all("Ведущего пока нет" in box(p) for p in phones)), "TV: no host")
        tap(A, "Стать ведущим")
        check(wait(lambda: tv.evaluate("H.role.id()") == ids[0]), "Аня takes it again")
        wait(lambda: "Не вести" in labels(A))
        tap(A, "Не вести")
        check(wait(lambda: tv.evaluate("H.role.id()") is None), "Аня steps down")
        check(tv.evaluate("H.changes[H.changes.length - 1]") == [None, "drop"], "onChange(null, 'drop')")

        print("\n[6] the host leaves for good: the next player is offered the role")
        g = browser.new_context(**IPHONE).new_page(); watch(g, "phone:Гоша")
        g.goto("%s/?r=%s" % (HUB, code)); g.fill("#name", "Гоша"); g.tap("#go")
        wait(lambda: tv.evaluate("H.joins.length") == 4)
        ids.append(tv.evaluate("byName('Гоша')")); phones.append(g)
        tv.evaluate("H.lobby()")
        wait(lambda: "Стать ведущим" in labels(A))
        tap(A, "Стать ведущим")
        wait(lambda: tv.evaluate("H.role.id()") == ids[0])
        A.tap("#menu"); A.tap("#quit")                       # Аня leaves
        check(wait(lambda: tv.evaluate("H.role.id()") is None), "Аня left: no host")
        check(tv.evaluate("H.changes[H.changes.length - 1]") == [None, "left"], "onChange(null, 'left')")
        check(wait(lambda: "Аня вышел(а) из игры. Будешь ведущим?" in box(B)), "Борис (next in order) is asked", box(B))
        check(wait(lambda: "Предложили: Борис" in box(V) and "Стать ведущим" in labels(V)), "the others see the offer and can still take it", box(V))
        check("предлагаем: Борис" in tv.evaluate("H.b.textContent"), "TV badge «предлагаем: Борис…»", tv.evaluate("H.b.textContent"))
        shot(B, "h7-host-left")
        tap(B, "Нет, спасибо")
        check(wait(lambda: "Будешь ведущим?" in box(V)), "Борис said no: Вика is asked", box(V))
        tap(V, "Да, буду вести")
        check(wait(lambda: tv.evaluate("H.role.id()") == ids[2]), "Вика accepts")

        print("\n[7] the host offline, nobody else to ask: a request passes at once")
        g.tap("#menu"); g.tap("#quit")                       # Гоша leaves: Борис + Вика
        wait(lambda: tv.evaluate("H.room.players().length") == 2)
        V.goto("about:blank")                                # Вика's phone goes away
        check(wait(lambda: tv.evaluate("H.role.online()") is False, 30), "Вика offline", tv.evaluate("H.role.state()"))
        check(wait(lambda: "нет связи" in box(B)), "Борис sees «нет связи»", box(B))
        check("нет связи" in tv.evaluate("H.b.textContent"), "TV badge: offline", tv.evaluate("H.b.textContent"))
        tap(B, "Хочу быть ведущим")
        check(wait(lambda: tv.evaluate("H.role.id()") == ids[1]), "Борис is the host at once")

        print("\n[8] closed (a game is on): no box, presses ignored; open again")
        tv.evaluate("H.role.close()")
        check(wait(lambda: B.locator("#view .hostbox").count() == 0), "the box is gone")
        tv.evaluate("H.lobby()")
        time.sleep(0.6)
        check(B.locator("#view .hostbox").count() == 0, "views sent while closed have no box")
        code_ = code
        B.evaluate("""(c) => { var me = JSON.parse(localStorage.getItem('party:room:' + c));
            fetch('/api/rooms/' + c + '/event', {method: 'POST', body: JSON.stringify({id: me.id, key: me.key, view_id: 'lob', type: 'action', value: '_host:drop'})}); }""", code_)
        time.sleep(0.6)
        check(tv.evaluate("H.role.id()") == ids[1] and tv.evaluate("H.events.length") == 0, "a press while closed changes nothing and never reaches onEvent")
        tv.evaluate("H.role.open()")
        check(wait(lambda: "Ты ведущий" in box(B)), "open again: the box is back")

        print("\n[9] together with a «Next» vote")
        tv.evaluate("H.nv = H.room.nextVote({ text: 'Начать', onPass: function () { H.started = 1; } }); H.lobby()")
        check(wait(lambda: B.locator("#view .hostbox").count() == 1 and B.locator("#view .nextbox .btn").count() == 1), "host box and «Начать» on one screen")
        shot(B, "h8-with-next")
        B.locator("#view .nextbox .btn").tap()
        check(wait(lambda: tv.evaluate("H.started") == 1), "the vote still passes")

        print("\n[10] English")
        tv2 = browser.new_context(viewport={"width": 1280, "height": 720}).new_page(); watch(tv2, "tv-en")
        tv2.goto("file://" + os.path.join(HERE, "host-harness.html") + "?hub=" + HUB + "&game=hostrole-en&lang=en")
        code2 = wait(lambda: tv2.evaluate("H.ready.length && H.ready[0].code"))
        tv2.evaluate("H.role = H.room.hostRole({ about: 'The host reads the questions and judges.' }).open(); document.body.appendChild(H.b = H.role.badge())")
        pe = []
        for n in ["Sam", "Alex"]:
            p = browser.new_context(**IPHONE).new_page(); watch(p, "phone:" + n)
            p.goto("%s/?r=%s&l=en" % (HUB, code2)); p.fill("#name", n); p.tap("#go")
            pe.append(p)
        wait(lambda: tv2.evaluate("H.joins.length") == 2)
        tv2.evaluate("H.room.players().forEach(function (p) { H.room.send(p.id, { type: 'lobby', id: 'l1' }); })")
        check(wait(lambda: "No host yet" in box(pe[0]) and labels(pe[0]) == ["Become the host"]), "«No host yet» / «Become the host»", box(pe[0]))
        check(tv2.evaluate("H.b.textContent") == "No host", "TV badge «No host»")
        tap(pe[0], "Become the host")
        check(wait(lambda: "You are the host" in box(pe[0]) and labels(pe[1]) == ["I want to be the host"]), "«You are the host» / «I want to be the host»")
        check(tv2.evaluate("H.b.textContent") == "★ Host: Sam", "TV badge «★ Host: Sam»", tv2.evaluate("H.b.textContent"))
        shot(pe[0], "h9-host-en")
        tap(pe[1], "I want to be the host")
        check(wait(lambda: "Alex wants to be the host" in box(pe[0]) and labels(pe[0]) == ["Hand over to Alex", "Keep it"]), "«Alex wants to be the host»", labels(pe[0]))
        tap(pe[0], "Hand over to Alex")
        check(wait(lambda: "You are the host" in box(pe[1])), "Alex hosts")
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
