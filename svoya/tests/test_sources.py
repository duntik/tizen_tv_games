#!/usr/bin/env python3
"""Question sets from the hub on the TV: a SIGame package played as written (its rounds, prices, cat with its own
theme and price, no-risk question, its final), a game from the ЧГК pack (source URL under every question),
a game from the Wikidata pack, the localStorage cache when the hub is gone.
    python3 tests/test_sources.py"""
import sys, os, json, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="svoya-src-")


def stage(tv):
    return app(tv, "G ? G.phase + ':' + (G.cur ? G.cur.stage : (G.fin ? G.fin.stage : '')) : 'none'")


def color(tv, k):
    tv.evaluate("() => TV.press(TV.KEY.%s)" % k.upper())
    tv.wait_for_timeout(120)


def toggle(tv, data_id):
    go_ok(tv, data_id)


def main():
    os.makedirs(SHOTS, exist_ok=True)
    data = make_packs(TMP)
    hub = start_hub(TMP, data_dir=data)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch()
            tv = tv_page(br)
            check(wait(lambda: tv.evaluate("() => SVOYA.sets().siq && SVOYA.sets().chgk && SVOYA.sets().wikidata") is not None), "packs loaded")
            wait(lambda: tv.evaluate("() => !!(SVOYA.sets().siq && SVOYA.sets().chgk && SVOYA.sets().wikidata)"))
            go_ok(tv, "remote")
            go_ok(tv, "sources")
            go_ok(tv, "pkg-0")
            check(tv.evaluate("() => JSON.parse(localStorage['tv.svoya.prefs']).pkg") != "", "package selected")
            shot(tv, "50-sources-package")
            tv.keyboard.press("Escape")
            check("Пакет «Тестовый пакет пять»" in tv.inner_text("[data-id=sources]"), "setup shows the package")
            go_ok(tv, "start")
            check(wait(lambda: screen(tv) == "game"), "package game starts")
            check(app(tv, "G.rounds.map(r => r.name).join('|')") == "Разминка|Вода", "package rounds as written")
            check(app(tv, "G.rounds[0].rows.map(w => w.title).join('|')") == "Столицы|Кошки", "package themes")
            check(app(tv, "G.rounds[0].rows[0].cells.map(c => c.price).join()") == "100,200,250,500", "package prices (cat with its own price)")
            check(app(tv, "G.finals.length === 1 && G.finals[0].title === 'Океаны'"), "package final")
            shot(tv, "51-package-board")
            explore(tv, "package board")
            go_ok(tv, "c-0-2")
            check(stage(tv) == "q:cat" and "«Котики»" in tv.inner_text(".sv-special"), "package cat: its theme «Котики»")
            tv.keyboard.press("Enter")
            check(stage(tv) == "q:answer", "cat given")
            color(tv, "green")
            tv.keyboard.press("Enter")
            go_ok(tv, "c-1-2")
            check(stage(tv) == "q:answer" and app(tv, "G.cur.kind") == "norisk", "no-risk question: the picker answers at once")
            shot(tv, "52-norisk")
            p = app(tv, "G.cur.ans")
            before = app(tv, "G.P[%s].score" % json.dumps(p))
            color(tv, "red")
            check(app(tv, "G.P[%s].score" % json.dumps(p)) == before, "no-risk wrong: no penalty")
            tv.keyboard.press("Enter")
            go_ok(tv, "c-0-3")
            check(stage(tv) == "q:auction", "package auction (stake)")
            tv.keyboard.press("Escape")
            dialog_pick(tv, "Выйти в меню")
            dialog_pick(tv, "Выйти")
            tv.evaluate("() => localStorage.removeItem('tv.svoya.game')")

            # chgk only
            tv.reload()
            tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
            wait(lambda: tv.evaluate("() => !!(SVOYA.sets().chgk)"))
            go_ok(tv, "remote")
            go_ok(tv, "sources")
            go_ok(tv, "src-chgk")
            go_ok(tv, "src-bundled")
            pr = tv.evaluate("() => JSON.parse(localStorage['tv.svoya.prefs'])")
            check(pr["sources"] == ["chgk"] and pr["pkg"] == "", "only the ЧГК set", pr)
            shot(tv, "53-sources-chgk")
            tv.keyboard.press("Escape")
            # 7 chgk themes: short game (5 + spare for the cat)
            for _ in range(3):
                if tv.evaluate("() => JSON.parse(localStorage['tv.svoya.prefs']).cfg.length") == "short":
                    break
                go_ok(tv, "length")
            go_ok(tv, "start")
            check(wait(lambda: screen(tv) == "game"), "ЧГК game starts")
            check(app(tv, "G.rounds[0].rows.every(w => w.id.indexOf('chgk:') === 0)"), "all themes from the ЧГК pack")
            r, c = app(tv, "(() => { const R = G.rounds[0]; for (let i = 0; i < R.rows.length; i++) for (let j = 0; j < 5; j++) if (!R.rows[i].cells[j].kind) return [i, j]; })()")
            go_ok(tv, "c-%d-%d" % (r, c))
            src = tv.inner_text(".sv-q-src") if tv.evaluate("() => !!document.querySelector('.sv-q-src')") else ""
            check("db.chgk.info/tour/svoy24".replace("db.chgk.info", "127.0.0.1") in src or "/tour/svoy24" in src, "source URL under the question: " + src)
            shot(tv, "54-chgk-question")
            check(not small_text(tv), "ЧГК question: no text under 28 px")
            tv.keyboard.press("Escape")
            dialog_pick(tv, "Выйти в меню")
            dialog_pick(tv, "Выйти")
            tv.evaluate("() => localStorage.removeItem('tv.svoya.game')")

            # wikidata only, then the hub disappears: the cached pack is used
            go_ok(tv, "remote")
            go_ok(tv, "sources")
            go_ok(tv, "src-wikidata")
            go_ok(tv, "src-chgk")
            check(tv.evaluate("() => JSON.parse(localStorage['tv.svoya.prefs']).sources") == ["wikidata"], "only Wikidata")
            tv.keyboard.press("Escape")
            go_ok(tv, "start")
            check(wait(lambda: screen(tv) == "game") and app(tv, "G.rounds[0].rows.every(w => w.id.indexOf('wikidata:') === 0)"), "Wikidata game")
            grp = app(tv, "G.rounds[0].rows.map(w => w.title)")
            check(len(set(t.split(" · ")[0] for t in grp)) == len(grp), "one theme per template on a board: %s" % grp)
            shot(tv, "55-wikidata-board")
            tv.keyboard.press("Escape")
            dialog_pick(tv, "Выйти в меню")
            dialog_pick(tv, "Выйти")
            stop_hub(hub)
            hub = None
            tv.reload()
            tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
            check(wait(lambda: tv.evaluate("() => SVOYA.sets().wikidata && SVOYA.sets().wikidata.source") == "cache", timeout=10), "hub gone: the Wikidata pack comes from the TV cache")
            br.close()
    finally:
        if hub:
            stop_hub(hub)
    bad = [e for e in errors if "ERR_CONNECTION_REFUSED" not in e[1]]
    check(not bad, "no console errors", bad[:5])
    return summary()


if __name__ == "__main__":
    sys.exit(main())
