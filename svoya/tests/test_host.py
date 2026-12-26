#!/usr/bin/env python3
"""«Своя игра» — choosing the host (1.0.1, party.js hostRole): a real hub on 127.0.0.1:8942, the TV page and 4 iPhones.

    python3 tests/test_host.py          (GAME_LANG=ru for Russian)

Covers: the lobby says «No host — judge with the remote»; «Become the host» on a phone; the TV line and the Host button
follow; a request from another phone that the host agrees to; the host button on the TV (remote dialog) picks
another player and «No host»; a hand-over from the host's phone accepted by the other player; the host leaves the
lobby -> the next player is asked and accepts; the game starts without the host as a player; the host's phone shows
the answer, the judge buttons (acting at once) and the scores, and no host box during the game; the players have no
«Next» while the host is online; the host leaves mid-game -> the TV says so and the remote judges.
"""
import sys, os, time, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="svoya-host-")


def hbox(p):
    try:
        return p.inner_text("#view .hostbox")
    except Exception:
        return ""


def htap(p, label, timeout=6):
    end = time.time() + timeout
    while time.time() < end:
        btns = p.locator("#view .hostbox .btn:not([disabled])")
        for i in range(btns.count()):
            try:
                if btns.nth(i).inner_text().strip().startswith(label):
                    btns.nth(i).tap(timeout=1500)
                    return True
            except Exception:
                pass
        time.sleep(0.1)
    raise AssertionError("no host-box button «%s» on: %s" % (label, hbox(p)[:200]))


def tip(tv):
    return tv.inner_text(".sv-tip")


def host_name(tv):
    return tv.evaluate("() => { const r = SVOYA.role && SVOYA.role(); return r ? r.name() : null; }")


def main():
    os.makedirs(SHOTS, exist_ok=True)
    data = make_packs(TMP)
    hub = start_hub(TMP, data_dir=data)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch()
            tv = tv_page(br)
            check(wait(lambda: L("Хаб на связи", "Hub connected") in tv.inner_text(".hub-chip")), "home: hub found")
            go_ok(tv, "phones")
            check(wait(lambda: screen(tv) == "lobby"), "lobby opens")
            code = wait(lambda: tv.evaluate("() => SVOYA.hub().code"))
            check(wait(lambda: L("Ведущего нет — судим пультом", "No host — judge with the remote") in tip(tv)), "TV: «No host — judge with the remote»", tip(tv))
            names = ["Аня", "Борис", "Вика", "Гоша"]
            ph = {}
            for n in names:
                ph[n] = join(br, code, n)
            check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.sv-pchip').length") == 4), "4 phones in the lobby")
            check(wait(lambda: all(L("Ведущего пока нет", "No host yet") in hbox(ph[n]) for n in names)), "phones: «No host yet»", hbox(ph["Аня"]))
            check(L("видит ответы", "sees the answers") in hbox(ph["Аня"]), "phones say what the host does")
            pshot(ph["Вика"], "h01-no-host")

            print("\n[1] a phone takes the role")
            htap(ph["Вика"], L("Стать ведущим", "Become the host"))
            check(wait(lambda: host_name(tv) == "Вика"), "Вика is the host")
            check(wait(lambda: L("Ведущий: Вика", "Host: Вика") in tip(tv)), "TV line «★ Host: Вика»", tip(tv))
            check(wait(lambda: "Вика" in tv.inner_text("[data-id=host]")), "TV Host button note: Вика")
            check(wait(lambda: L("Игроки · 3", "Players · 3") in tv.inner_text(".sv-lobby-head")), "3 players + the host")
            check(wait(lambda: L("Ты ведущий", "You are the host") in ptext(ph["Вика"])), "Вика's phone: «You are the host»")
            shot(tv, "h02-lobby-host")
            pshot(ph["Вика"], "h03-host-lobby")

            print("\n[2] a request: the host agrees")
            htap(ph["Гоша"], L("Хочу быть ведущим", "I want to be the host"))
            check(wait(lambda: L("Гоша хочет быть ведущим", "Гоша wants to be the host") in hbox(ph["Вика"])), "Вика sees Гоша's request")
            check(wait(lambda: L("Гоша просит роль", "Гоша asks to host") in tip(tv)), "the TV line shows the request", tip(tv))
            shot(tv, "h04-lobby-request")
            htap(ph["Вика"], L("Передать: Гоша", "Hand over to Гоша"))
            check(wait(lambda: host_name(tv) == "Гоша"), "Гоша is the host")

            print("\n[3] the remote: the Host button")
            go_ok(tv, "host")
            check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "a dialog opens")
            shot(tv, "h05-host-dialog")
            dialog_pick(tv, "Борис")
            check(wait(lambda: host_name(tv) == "Борис"), "picked Борис with the remote")
            check(wait(lambda: L("Ты ведущий", "You are the host") in hbox(ph["Борис"])), "Борис's phone follows")
            go_ok(tv, "host")
            dialog_pick(tv, L("Без ведущего (судит пульт)", "No host (the remote judges)"))
            check(wait(lambda: host_name(tv) is None), "no host")
            check(wait(lambda: L("нет — судит пульт", "none — the remote judges") in tv.inner_text("[data-id=host]")), "button note: none")
            htap(ph["Аня"], L("Стать ведущим", "Become the host"))
            check(wait(lambda: host_name(tv) == "Аня"), "Аня takes it")

            print("\n[4] a hand-over from the host's phone")
            htap(ph["Аня"], L("Передать роль", "Hand over"))
            htap(ph["Аня"], "Вика")
            check(wait(lambda: L("Будешь ведущим?", "Will you be the host?") in hbox(ph["Вика"])), "Вика is asked")
            pshot(ph["Вика"], "h06-offer")
            htap(ph["Вика"], L("Да, буду вести", "Yes, I"))
            check(wait(lambda: host_name(tv) == "Вика"), "Вика accepted")

            print("\n[5] the host leaves the lobby: the next player is asked")
            ph["Вика"].tap("#menu"); ph["Вика"].tap("#quit")
            check(wait(lambda: host_name(tv) is None), "Вика left: no host")
            check(wait(lambda: L("Будешь ведущим?", "Will you be the host?") in hbox(ph["Аня"])), "Аня (first in order) is asked", hbox(ph["Аня"]))
            htap(ph["Аня"], L("Нет, спасибо", "No, thanks"))
            check(wait(lambda: L("Будешь ведущим?", "Will you be the host?") in hbox(ph["Борис"])), "Аня said no: Борис is asked")
            htap(ph["Борис"], L("Да, буду вести", "Yes, I"))
            check(wait(lambda: host_name(tv) == "Борис"), "Борис hosts")
            del ph["Вика"]
            ph["Вика2"] = join(br, code, "Вика2")
            check(wait(lambda: L("ведущий", "host") in hbox(ph["Вика2"]).lower() and "Борис" in hbox(ph["Вика2"])), "a late joiner sees who hosts", ph["Вика2"].evaluate("() => document.getElementById('view').innerHTML.slice(0, 400) + ' | game hidden: ' + document.getElementById('game').hidden + ' join hidden: ' + document.getElementById('join').hidden"))

            print("\n[6] the game: the host's phone")
            go_ok(tv, "start")
            check(wait(lambda: screen(tv) == "game"), "game starts")
            check(app(tv, "G.P[G.hostId] === undefined && SVOYA.room().player(G.hostId).name === 'Борис'"), "Борис hosts, not a player")
            check(app(tv, "Object.keys(G.P).length") == 3, "3 players")
            check(wait(lambda: all(ph[n].locator("#view .hostbox").count() == 0 for n in ph)), "no host box during the game")
            check(wait(lambda: "★" in ph["Борис"].inner_text("#score")), "host phone: «★ host» pill", ph["Борис"].inner_text("#score"))
            check(wait(lambda: "Аня 0" in ptext(ph["Борис"])), "host phone: the scores on the board", ptext(ph["Борис"])[:300])
            pshot(ph["Борис"], "h07-host-board")
            picker = app(tv, "G.P[G.picker].name")
            pp = ph[picker]
            cells = app(tv, "(() => { const R = G.rounds[G.round], out = []; R.rows.forEach((w, r) => w.cells.forEach((c, i) => { if (!c.done && !c.kind) out.push([r, i]); })); return out; })()")
            r, c = cells[0]
            tap_opt(pp, app(tv, "G.rounds[0].rows[%d].title" % r))
            tap_opt(pp, str(app(tv, "G.rounds[0].rows[%d].cells[%d].price" % (r, c))))
            check(wait(lambda: app(tv, "G.phase") == "q"), "the question opens")
            answer = app(tv, "G.rounds[0].rows[%d].cells[%d].a" % (r, c))
            check(wait(lambda: answer in ptext(ph["Борис"])), "host sees the answer")
            tap_opt(ph["Борис"], L("Можно жать", "Buzzers open"))
            check(wait(lambda: app(tv, "G.cur.stage") == "open"), "host opened the buzzers")
            tap_buzz(pp)
            check(wait(lambda: app(tv, "G.cur.stage") == "answer"), picker + " answers")
            pshot(ph["Борис"], "h08-host-judge")
            tap_opt(ph["Борис"], L("Верно", "Right"))
            check(wait(lambda: app(tv, "G.cur.stage") == "shown"), "host: right — at once")
            others = [n for n in ph if n not in ("Борис",)]
            time.sleep(0.5)
            check(all(ph[n].locator(".nextbox").count() == 0 for n in others), "players have no «Next»: the host leads")
            tap_opt(ph["Борис"], L("Дальше", "Next"))
            check(wait(lambda: app(tv, "G.phase") == "board"), "host: next")

            print("\n[7] the host leaves mid-game: the remote judges")
            ph["Борис"].tap("#menu"); ph["Борис"].tap("#quit")
            check(wait(lambda: app(tv, "G.hostId") is None), "no host in the game")
            check(wait(lambda: L("Ведущий вышел", "The host has left") in tv.inner_text(".tv-toast, #tv-toast, body")), "TV: «The host has left — judge with the remote»")
            check(host_name(tv) is None, "role empty")
            check(app(tv, "Object.keys(G.P).length") == 3, "still 3 players")
            br.close()
    finally:
        stop_hub(hub)
    sys.exit(summary())


if __name__ == "__main__":
    main()
