#!/usr/bin/env python3
"""Kit 1.3 languages: TV.lang, TV.L, TV.setLang, TV.langButton and the kit's own English text.

    python3 kit/tests/test_lang.py          # screenshots -> kit/shots/lang-*.png

* fresh TV -> English; html lang; known before TV.init
* TV.L(ru, en) fallbacks
* exit dialog, default layout hints and the 'Назад' key cap in English (and Russian with ?lang=ru)
* TV.langButton: label, focusable, OK switches + reloads + remembers (global key tv.lang, not per game)
* ?lang= overrides without storing; setLang rewrites ?lang= so the reload does not switch back
* bad values ignored; '"ru"' (JSON) accepted; ES5 parse of tvkit.js with acorn
"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

KIT = Path(__file__).resolve().parent.parent
DEMO = (KIT / "demo" / "src" / "index.html").as_uri()
SHOTS = KIT / "shots"

passed = []
failed = []


def check(cond, name, extra=None):
    if cond:
        passed.append(name)
        print("  ok  " + name)
    else:
        failed.append(name)
        print("  FAIL  " + name + ("  -- %r" % (extra,) if extra is not None else ""))


def focus_text(page):
    return page.evaluate("() => { const f = TV.focused(); return f ? f.textContent.trim() : null; }")


def es5_check():
    acorn = None
    for cand in ["/opt/npm-tools/node_modules/acorn", str(KIT.parent / "cloud" / "tests" / "node_modules" / "acorn")]:
        if os.path.isdir(cand):
            acorn = cand
            break
    if not acorn:
        print("  (acorn not found: ES5 check skipped)")
        return
    js = ("var a=require(%s),fs=require('fs');a.parse(fs.readFileSync(%s,'utf8'),{ecmaVersion:5,sourceType:'script'});"
          "console.log('ok')" % (json.dumps(acorn), json.dumps(str(KIT / "tvkit.js"))))
    r = subprocess.run(["node", "-e", js], capture_output=True, text=True)
    check(r.returncode == 0 and "ok" in r.stdout, "tvkit.js parses as ES5 (acorn)", r.stderr[-300:])


def main():
    SHOTS.mkdir(exist_ok=True)
    es5_check()
    tmp = Path(tempfile.mkdtemp(prefix="tvkit-lang-"))
    bare = tmp / "bare.html"
    bare.write_text("""<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"></head><body>
<script src="%s"></script>
<script>window.__before = {lang: TV.lang, html: document.documentElement.lang, version: TV.version};</script>
</body></html>""" % (KIT / "tvkit.js").as_uri(), encoding="utf-8")

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "close" not in m.text else None)

        print("fresh TV")
        page.goto(DEMO)
        page.evaluate("() => localStorage.clear()")
        page.reload()
        check(page.evaluate("TV.version") == "1.4.0", "kit reports 1.4.0")
        check(page.evaluate("TV.lang") == "en", "first start is English")
        check(page.evaluate("document.documentElement.lang") == "en", "<html lang> is set to en (the page says ru)")
        check(page.evaluate("localStorage.getItem('tv.lang')") is None, "nothing is stored before a choice")

        print("TV.L")
        check(page.evaluate("TV.L('Играть', 'Play')") == "Play", "TV.L picks en")
        check(page.evaluate("TV.L('Играть')") == "Играть", "TV.L without en -> ru")
        check(page.evaluate("TV.L('Играть', null)") == "Играть", "TV.L with en = null -> ru")
        check(page.evaluate("TV.L('Играть', '')") == "", "TV.L with en = '' -> '' (explicit)")
        check(page.evaluate("TV.L([1], [2])[0]") == 2, "TV.L works for non-strings (data tables)")

        print("kit text in English")
        page.keyboard.press("Escape")
        check(page.evaluate("TV.dialogOpen()"), "Back at the root opens the exit dialog")
        check(page.inner_text(".tv-dialog-title") == "Exit the game?", "exit dialog: “Exit the game?”", page.inner_text(".tv-dialog-title"))
        texts = page.eval_on_selector_all(".tv-dialog .tv-btn", "l => l.map(x => x.textContent)")
        check(texts == ["Stay", "Exit"], "exit dialog buttons: Stay / Exit", texts)
        check(focus_text(page) == "Stay", "the safe button is focused")
        dtext = page.inner_text(".tv-dialog-text")
        check("will close" in dtext, "exit dialog text in English", dtext)
        page.wait_for_timeout(300)
        page.screenshot(path=str(SHOTS / "lang-en-exit-dialog.png"))
        page.keyboard.press("Escape")
        check(not page.evaluate("TV.dialogOpen()"), "Back closes it")
        hints = page.evaluate("""() => { const h = TV.hints([['Назад', 'exit'], ['OK', 'play'], ['ОК', 'x'], ['◀ ▶', 'move']]);
                                         return Array.prototype.map.call(h.querySelectorAll('.tv-kbd'), x => x.textContent); }""")
        check(hints == ["Back", "OK", "OK", "◀ ▶"], "key caps: 'Назад' -> Back, 'ОК' -> OK, others untouched", hints)
        lay = page.evaluate("""() => { const d = document.createElement('div'); const ui = TV.layout(d, {});
                                       return ui.hints.textContent; }""")
        check(lay == "OKselectBackback", "TV.layout default hints: OK select · Back back", lay)

        print("TV.langButton")
        page.evaluate("""() => { const b = TV.langButton('tv-btn--small'); b.id = 'lb';
                                 const box = TV.current().root.querySelector('.tv-body') || TV.current().root;
                                 box.appendChild(b); TV.focus(b, true); }""")
        lb = page.evaluate("""() => { const b = document.getElementById('lb');
                                      return {t: b.textContent, f: b.hasAttribute('data-focus'), id: b.getAttribute('data-id'), c: b.className}; }""")
        check(lb["t"] == "Language: English", "label «Language: English»", lb)
        check(lb["f"] and lb["id"] == "tv-lang", "focusable, data-id tv-lang", lb)
        check("tv-btn" in lb["c"] and "tv-btn--lang" in lb["c"] and "tv-btn--small" in lb["c"], "kit button + extra class", lb["c"])
        page.wait_for_timeout(300)
        page.screenshot(path=str(SHOTS / "lang-en-button.png"))
        page.evaluate("window.__marker = 1")
        with page.expect_navigation():
            page.keyboard.press("Enter")
        page.wait_for_function("window.TV && TV.current && TV.current()")
        check(page.evaluate("window.__marker") is None, "OK on the button reloads the page")
        check(page.evaluate("TV.lang") == "ru", "…in Russian")
        check(page.evaluate("localStorage.getItem('tv.lang')") == "ru", "…remembered in localStorage['tv.lang'] = 'ru'")
        check(page.evaluate("document.documentElement.lang") == "ru", "<html lang> = ru")
        page.keyboard.press("Escape")
        check(page.inner_text(".tv-dialog-title") == "Выйти из игры?", "exit dialog in Russian: «Выйти из игры?»")
        texts = page.eval_on_selector_all(".tv-dialog .tv-btn", "l => l.map(x => x.textContent)")
        check(texts == ["Остаться", "Выйти"], "Остаться / Выйти", texts)
        page.keyboard.press("Escape")
        cap = page.evaluate("() => TV.hints([['Назад', 'выход']]).querySelector('.tv-kbd').textContent")
        check(cap == "Назад", "key cap stays «Назад» in Russian", cap)
        check(page.evaluate("TV.langButton().textContent") == "Язык: Русский", "button label «Язык: Русский»")
        check(page.evaluate("TV.setLang('de')") is False and page.evaluate("TV.setLang('')") is False, "unknown languages are refused")
        page.evaluate("window.__marker = 2")
        check(page.evaluate("TV.setLang('ru')") is True and page.evaluate("window.__marker") == 2, "same language: no reload")

        print("global, not per game")
        page.goto(bare.as_uri())
        b = page.evaluate("window.__before")
        check(b["lang"] == "ru" and b["html"] == "ru", "another page (no TV.init yet) already knows the stored language", b)

        print("?lang= override")
        page.goto(DEMO + "?lang=en")
        check(page.evaluate("TV.lang") == "en", "?lang=en wins over the stored ru")
        check(page.evaluate("localStorage.getItem('tv.lang')") == "ru", "…and is not stored")
        with page.expect_navigation():
            page.evaluate("TV.setLang('ru')")
        page.wait_for_function("window.TV && TV.current && TV.current()")
        check("lang=ru" in page.url and page.evaluate("TV.lang") == "ru", "setLang rewrites ?lang= so the reload keeps the choice", page.url)
        page.goto(DEMO + "?lang=xx")
        check(page.evaluate("TV.lang") == "ru", "a bad ?lang= is ignored")
        page.evaluate("localStorage.setItem('tv.lang', JSON.stringify('en'))")
        page.goto(DEMO)
        check(page.evaluate("TV.lang") == "en", "a JSON-quoted stored value is accepted")
        page.evaluate("localStorage.setItem('tv.lang', 'fr')")
        page.goto(DEMO)
        check(page.evaluate("TV.lang") == "en", "a bad stored value -> English")
        page.evaluate("localStorage.clear()")
        page.goto(DEMO + "?lang=ru")
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        page.screenshot(path=str(SHOTS / "lang-ru-exit-dialog.png"))

        check(errors == [], "no page errors", errors)
        browser.close()

    print("\n%d checks, %d failed" % (len(passed) + len(failed), len(failed)))
    for f in failed:
        print("  FAILED: " + f)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
