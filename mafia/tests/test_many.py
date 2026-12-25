#!/usr/bin/env python3
"""«Мафия» with 14 players and the rare roles: custom set (Дон + 2 мафии, Комиссар who shoots, Доктор, Маньяк,
Телохранитель, Журналист, Камикадзе, 5 мирных), unanimous mafia, roles of the eliminated hidden, «за любого» vote.
Dense TV layouts, the bodyguard taking the blow, the maniac, the Комиссар's shot, the journalist, the kamikaze taking
someone along, a unanimous-mode miss, and «Завершить партию».

    python3 tests/test_many.py
"""
import os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_party import Phone, TV_dialog, goto_dialog
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="mafia-many-")
NAMES = ["Аня", "Борис", "Вика", "Гоша", "Дима", "Ева", "Жора", "Зоя", "Илья", "Кира", "Лёва", "Маша", "Никита", "Оля"]
CFG = {"preset": "custom", "custom": {"maf": 2, "don": 1, "com": 1, "doc": 1, "beauty": 0, "maniac": 1, "guard": 1, "journ": 1, "kami": 1},
       "theme": "city", "intro": False, "night": 120, "speech": 30, "vote": 45, "nominate": "free", "tie": "none", "last": "day",
       "lastSecs": 30, "reveal": False, "comShoot": True, "unanimous": True, "fest": "off", "snow": True}


def main():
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
    tv_ctx.add_init_script("window.MAFIA_TODAY = '2026-06-15';")
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    phones = {}

    def G():
        return tv.evaluate("Mf.party.state()")

    def pid(n):
        for k, p in G()["players"].items():
            if p["name"] == n:
                return k

    def name_of(p):
        return G()["players"][p]["name"]

    def holders(role):
        g = G()
        return [g["players"][k]["name"] for k, r in g["roles"].items() if r == role]

    def alive_names():
        g = G()
        return [g["players"][k]["name"] for k in g["alive"]]

    def phase():
        return G()["phase"]

    def tvshot(name, pause=400):
        shot(tv, name, pause)
        o, t = overflow(tv), small_text(tv)
        check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
        sb = scene_bad(tv)
        check(not sb, "layout %s: the skyline stays behind and never shows through" % name, sb[:4])

    def press_id(i):
        check(goto_id(tv, i), "TV: focus reaches [%s]" % i, fid(tv))
        tv.keyboard.press("Enter")
        tv.wait_for_timeout(250)

    tv.goto(("file://%s?" + LANGQ + "hub=%s") % (SRC, HUB))
    tv.evaluate("cfg => localStorage.setItem('tv.mafia.cfg', JSON.stringify(cfg))", CFG)
    tv.reload()
    wait(lambda: T("на связи", "online") in hubchip(tv), 8)
    tv.keyboard.press("Enter")
    wait(lambda: screen(tv) == "lobby" and G() and G().get("code"), 8)
    code = G()["code"]
    for n in NAMES:
        ph = Phone(browser, iphone, n)
        ph.join(code)
        phones[n] = ph
    check(wait(lambda: len(G()["order"]) == 14, 15), "14 phones joined")
    tvshot("a1-lobby-14")
    explore(tv, "lobby 14")
    press_id("start")
    check(wait(lambda: phase() == "deal", 6), "dealt for 14")
    cnt = {}
    for r in G()["roles"].values():
        cnt[r] = cnt.get(r, 0) + 1
    check(cnt == {"maf": 2, "don": 1, "com": 1, "doc": 1, "maniac": 1, "guard": 1, "journ": 1, "kami": 1, "civ": 5}, "custom set dealt", cnt)
    for n in NAMES:
        phones[n].tap(T(r"^Запомнил", "^Got it"))
    check(wait(lambda: phase() == "night", 8), "night 1 (no intro night)")
    tvshot("a2-night-14")
    DON, MAF, COM, DOC, MAN, GUA, JOU, KAM = (holders(r)[0] for r in ("don", "maf", "com", "doc", "maniac", "guard", "journ", "kami"))
    MAF2 = holders("maf")[1]
    CIV = holders("civ")
    print("    roles: Дон %s, мафия %s %s, Ком %s, Док %s, Маньяк %s, Тел %s, Жур %s, Кам %s" % (DON, MAF, MAF2, COM, DOC, MAN, GUA, JOU, KAM))
    counts = set(len(phones[n].buttons()) for n in alive_names() if phones[n].wait_kicker(T("ход 1 из 2", "move 1 of 2")))
    check(len(counts) == 1, "14 players: every night list has the same number of buttons (paged)", counts)
    plan = {DON: [CIV[0], COM], MAF: [CIV[0], None], MAF2: [CIV[0], None], GUA: [CIV[0], None], DOC: [CIV[1], None],
            MAN: [CIV[2], None], COM: [MAF, CIV[3]], JOU: [DON, MAF]}
    for n in alive_names():
        ph = phones[n]
        for i, tgt in enumerate(plan.get(n, [None, None])):
            ph.wait_kicker(T(r"ход %d из 2", "move %d of 2") % (i + 1))
            ph.tap(T(r"^(Пропустить ход|Никого|Себя)", "^(Skip the move|Nobody|Myself)")) if tgt is None else ph.pick(tgt)
    check(wait(lambda: phase() == "dawn", 15), "N1 -> dawn")
    tv.wait_for_timeout(4300)
    dead = sorted(name_of(p) for p in G()["res"]["deaths"])
    check(dead == sorted([GUA, CIV[2], CIV[3]]), "bodyguard took the blow, the maniac and the Комиссар's shot hit", dead)
    caps = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.mf-death-cap')).map(e => e.textContent)")
    check(caps and all(c == T("покидает игру", "is out of the game") for c in caps), "roles hidden: the dawn shows no roles", caps)
    status = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.mf-seat.is-out .mf-seat-status')).map(e => e.textContent)")
    check(status and all(s == T("вне игры", "out") for s in status), "roles hidden: crossed-out seats say «вне игры»", status)
    tvshot("a3-dawn-3-deaths")
    r = phones[JOU].card()
    check(T("из одной команды", "same team") in r[2], "Журналист: Дон and mafioso on one team", r[2])
    r = phones[COM].card()
    check(MAF in r[2] and T("мафия", "mafia") in r[2], "Комиссар checked", r[2])
    r = phones[GUA].page
    press_id("next")
    wait(lambda: phase() == "speech", 6)
    tvshot("a4-speech-14")
    for _ in range(14):
        g = G()
        if g["phase"] != "speech":
            break
        sp = name_of(g["D"]["order"][g["D"]["i"]])
        phones[sp].wait_kicker(T("Твоя речь", "Your speech"))
        phones[sp].tap(T(r"^Закончить речь$", "^End my speech$"))
        wait(lambda: G()["phase"] != "speech" or name_of(G()["D"]["order"][G()["D"]["i"]]) != sp, 5)
    check(wait(lambda: phase() == "vote", 6), "free vote with 11 candidates")
    for n in alive_names():
        phones[n].wait_kicker(T("Голосование", "Vote"))
        phones[n].tap(T(r"^Никого$", "^Nobody$")) if n == KAM else phones[n].pick(KAM)
    shot(phones[CIV[0]].page, "a-phone-vote-paged")
    check(wait(lambda: phase() == "verdict", 6), "verdict")
    tvshot("a5-verdict-14", 900)
    press_id("next")
    check(wait(lambda: phase() == "last", 5), "the kamikaze's last word")
    check(phones[KAM].wait_kicker(T("Камикадзе", "Kamikaze")), "the kamikaze's phone asks whom to take")
    shot(phones[KAM].page, "a-phone-kami")
    phones[KAM].pick(MAN)
    check(wait(lambda: pid(MAN) not in G()["alive"], 5), "the kamikaze takes the maniac along")
    tvshot("a6-kami")
    sub = tv.evaluate("() => TV.current().root.querySelector('.mf-sub').textContent")
    check(T("забирает с собой", "takes along") in sub and MAN in sub and T("Маньяк", "Maniac") not in sub, "TV: «забирает с собой» without the hidden role", sub)
    press_id("next")
    check(wait(lambda: phase() == "last" and name_of(G()["L"]["queue"][0]["id"]) == MAN, 5), "the taken player gets a last word too")
    press_id("next")
    check(wait(lambda: phase() == "night", 5), "night 2")
    # unanimous mode: the mafia disagree -> a miss
    plan = {DON: [CIV[0], None], MAF: [CIV[1], None], MAF2: [CIV[0], None]}
    for n in alive_names():
        ph = phones[n]
        for i, tgt in enumerate(plan.get(n, [None, None])):
            ph.wait_kicker(T(r"ход %d из 2", "move %d of 2") % (i + 1))
            ph.tap(T(r"^(Пропустить ход|Никого|Себя)", "^(Skip the move|Nobody|Myself)")) if tgt is None else ph.pick(tgt)
    check(wait(lambda: phase() == "dawn", 15), "N2 -> dawn")
    tv.wait_for_timeout(4300)
    check(not G()["res"]["deaths"], "unanimous mode: no agreement, no victim")
    tv.keyboard.press("Escape")
    TV_dialog(tv)
    goto_dialog(tv, T("Завершить партию", "End the game"))
    tv.keyboard.press("Enter")
    goto_dialog(tv, T("Завершить", "End"))
    tv.keyboard.press("Enter")
    check(wait(lambda: phase() == "end" and screen(tv) == "final", 6), "-> final")
    tl = tv.evaluate("() => TV.current().root.querySelector('.mf-timeline').textContent")
    check(T("Телохранитель", "Bodyguard") in tl and T("принимает удар", "takes the hit") in tl and T("промах", "a miss") in tl and T("Камикадзе", "Kamikaze") in tl and T("Журналист", "Journalist") in tl, "timeline: guard, miss, kamikaze, journalist", tl[:400])
    tvshot("a7-final-14")
    explore(tv, "final 14")
    press_id("tl-1")
    press(tv, "ArrowDown", 4)
    shot(tv, "a8-final-14-scrolled")
    browser.close()


if __name__ == "__main__":
    main()
