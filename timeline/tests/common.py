"""Shared helpers for the Timeline tests (keyboard-only Playwright)."""
import os
import sys
from pathlib import Path

GAME = Path(__file__).resolve().parent.parent
KIT = GAME.parent / "kit"
PARTY = GAME.parent / "party"
# Language under test (BRIEF3): English by default (a fresh TV), `ru` on the command line -> ?lang=ru
LANG = "ru" if "ru" in sys.argv[1:] else "en"
EN = LANG == "en"
SHOTS = GAME / "shots" / LANG
EN_MAP = {'0 из 10': '0 of 10', '1 из 10': '1 of 10', '2 из 10': '2 of 10', '2 из 4': '2 of 4', '8 из 10': '8 of 10', 'IИграть': 'IPlay', 'Авто': 'Auto', 'Безупречно': 'Flawless', 'В меню': 'Menu', 'Всегда': 'Always', 'Всемирная история': 'World history', 'Вся компания': 'Everyone', 'Всё вместе': 'Everything', 'Выйти': 'Exit', 'Выключен': 'Off', 'Выпуск': 'No.', 'Ещё раз': 'Play again', 'Закончить игру?': 'Stop the game?', 'Закрыть комнату?': 'Close the room?', 'Зал:': 'Hall:', 'Зал: Всё вместе': 'Hall: Everything', 'Зал: История России': 'Hall: British history', 'Звук': 'Sound', 'Игра 1': 'Game 1', 'Игра 10': 'Game 10', 'Игра 2': 'Game 2', 'Игра дня': 'Daily game', 'Играть': 'Play', 'Играть дальше': 'Keep playing', 'Идёт': 'Falling', 'К итогам': 'To the results', 'Как играть': 'How to play', 'Колода пройдена': 'Deck cleared', 'Космос': 'Space', 'На связи': 'Online', 'Настройки': 'Settings', 'Начать игру': 'Start the game', 'Не отвечает': 'Not answering', 'Недоступно': 'Unavailable', 'Нет ответа': 'No answer', 'Новогодние игры': 'Festive games', 'Новогодний зал': 'Festive hall', 'Новогодний режим': 'Festive mode', 'Новогодняя игра 1': 'Festive game 1', 'Новогодняя хронология': 'Festive timeline', 'Новый рекорд': 'New hall record', 'Ответили: 1 из 3': 'Answered: 1 of 3', 'Победа': 'You won', 'Пока никого': 'Nobody yet', 'Правильное место': 'The right place', 'Прервать': 'Stop', 'Прервать игру?': 'Stop the game?', 'Продолжить игру · раунд 4 из 6': 'Continue the game · round 4 of 6', 'Раундов: 6': 'Rounds: 6', 'Раундов: 8': 'Rounds: 8', 'Рекорд: 13': 'Record: 13', 'Рекорд: 3': 'Record: 3', 'Русские реалити': 'Reality TV', 'С телефонами': 'With phones', 'Сбросить': 'Reset', 'Сегодня: 7 из 10': 'Today: 7 of 10', 'Снег': 'Snow', 'Хаб не отвечает': 'The hub does not answer', 'до': 'to', 'до н. э.': 'BC', 'место': 'place', 'мимо': 'wrong', 'наше кино': 'christmas films', 'не сохранится': 'not be saved', 'не хватило': 'Short of', 'нет ответа': 'no answer', 'подключите': 'Connect', 'с хаба: +12': 'from the hub: +12', 'уже сыграна': 'already played'}


def T(ru, en=None):
    """the text the game shows in the language under test"""
    if not EN:
        return ru
    return en if en is not None else EN_MAP[ru]
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}

passed = []


def check(cond, name, extra=""):
    if not cond:
        raise AssertionError("FAIL: %s %s" % (name, extra))
    passed.append(name)
    print("  ok  " + name, flush=True)


def url(hub):
    return (GAME / "src" / "index.html").as_uri() + "?hub=" + hub + ("&lang=ru" if LANG == "ru" else "")


JS_TAG = """() => {
  const list = TV.focusables();
  list.forEach((el, i) => { if (!el.hasAttribute('data-tid')) el.setAttribute('data-tid', 't' + (window.__tid = (window.__tid || 0) + 1)); });
  return list.map(el => el.getAttribute('data-tid'));
}"""
JS_CUR = "() => { const f = TV.focused(); return f ? f.getAttribute('data-tid') : null; }"


def cur(page):
    return page.evaluate(JS_CUR)


def screen(page):
    return page.evaluate("() => TV.current().name")


def focus_text(page):
    return page.evaluate("() => TV.focused() ? TV.focused().textContent : null")


def explore(page, label):
    """Walk the focus graph with real arrow presses until every (node, direction) is known.
    (copied from kit/tests/test_demo.py)"""
    ids = page.evaluate(JS_TAG)
    known = {}
    drifts = 0
    node = cur(page)
    check(node in ids, "%s: something is focused initially" % label)
    start = node
    while True:
        queue, seen, target = [(node, [])], {node}, None
        while queue:
            n, path = queue.pop(0)
            missing = [d for d in ARROWS if d not in known.get(n, {})]
            if missing:
                target = (n, path, missing[0])
                break
            for d, m in known[n].items():
                if m not in seen:
                    seen.add(m)
                    queue.append((m, path + [d]))
        if target is None:
            break
        n, path, d = target
        drift = False
        at = node
        for step in path:
            page.keyboard.press(ARROWS[step])
            now = cur(page)
            if now != known[at][step]:
                known[at][step] = now
                drift = True
                at = now
                break
            at = now
        if drift:
            drifts += 1
            assert drifts < 200, "%s: navigation graph never settles" % label
            node = at
            continue
        page.keyboard.press(ARROWS[d])
        after = cur(page)
        assert after in ids, "%s: focus left the scope (%s)" % (label, after)
        known.setdefault(n, {})[d] = after
        node = after
    visited = set(known.keys())
    check(visited == set(ids), "%s: arrows reach all %d focusables (reached %d)" % (label, len(ids), len(visited)))
    check(page.evaluate("() => document.querySelectorAll('.is-focus').length") == 1, "%s: exactly one .is-focus" % label)
    queue, seen = [(node, [])], {node}
    while queue:
        n, path = queue.pop(0)
        if n == start:
            for step in path:
                page.keyboard.press(ARROWS[step])
            break
        for d, m in known[n].items():
            if m not in seen:
                seen.add(m)
                queue.append((m, path + [d]))
    check(cur(page) == start, "%s: can walk back to the initial element" % label)
    return known


JS_SMALL = """() => {
  const bad = [];
  const root = TV.dialogOpen() ? document.querySelector('.tv-dialog-layer') : TV.current().root;
  root.querySelectorAll('*').forEach(el => {
    const own = Array.prototype.some.call(el.childNodes, n => n.nodeType === 3 && n.textContent.trim());
    if (own && el.getClientRects().length && parseFloat(getComputedStyle(el).fontSize) < 27.9) bad.push(el.className + ':' + getComputedStyle(el).fontSize + ':' + el.textContent.slice(0, 20));
  });
  return bad;
}"""
# every visible text box must stay inside the stage's safe area horizontally and inside the stage vertically
JS_CLIP = """() => {
  const bad = [];
  const root = TV.current().root;
  root.querySelectorAll('.tv-header, .tv-hints, .tv-btn, .tv-tile, .tv-chip, .tl-cur, .tl-ask, .tl-map-year, .tl-map-cap, .res-main, .res-side, .how-step, .pt-join, .pt-main, .pt-head, .pt-board, .pt-line, .pt-final, .set').forEach(el => {
    const r = el.getBoundingClientRect();
    if (!r.width || getComputedStyle(el).visibility === 'hidden') return;
    if (r.left < 60 || r.right > 1860 || r.top < 30 || r.bottom > 1050) bad.push(el.className + ' ' + [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)].join(','));
  });
  // the body must not be overflown by its content (something pushed out of the screen)
  const body = root.querySelector('.tv-body'), hints = root.querySelector('.tv-hints');
  if (body && hints) {
    const h = hints.getBoundingClientRect();
    Array.prototype.forEach.call(body.children, c => { const r = c.getBoundingClientRect(); if (r.height && r.bottom > h.top + 1 && getComputedStyle(c).position !== 'absolute') bad.push('overflows into hints: ' + c.className + ' ' + Math.round(r.bottom) + '>' + Math.round(h.top)); });
  }
  return bad;
}"""


def look(page, name, label=None):
    """Screenshot + the automatic layout checks for the current screen."""
    page.wait_for_timeout(450)
    page.screenshot(path=str(SHOTS / (name + ".png")))
    label = label or name
    small = page.evaluate(JS_SMALL)
    check(small == [], "%s: no text below 28px" % label, small)
    clip = page.evaluate(JS_CLIP)
    check(clip == [], "%s: nothing outside the safe area / overflowing" % label, clip)
    check(page.evaluate("() => { const h = (TV.current().root).querySelector('.tv-hints'); return !!h && h.children.length > 0; }"), "%s: key-hints footer is shown" % label)


# The festive mode («Новогодний зал») shows itself from 1 December to 15 January by the TV clock.
# Tests pin the page clock: the classic suites run out of season, test_newyear.py moves it around.
OFF_SEASON = "2026-06-15T12:00:00"
IN_SEASON = "2026-12-20T12:00:00"


def clock_script(iso):
    """Init script: the page's Date runs from `iso` (local time) onwards, at normal speed."""
    return """(() => {
  const Real = Date, shift = new Real(%r).getTime() - Real.now();
  function D(...a) {
    if (!new.target) return new Real(Real.now() + shift).toString();
    return a.length ? new Real(...a) : new Real(Real.now() + shift);
  }
  D.now = () => Real.now() + shift; D.UTC = Real.UTC; D.parse = Real.parse; D.prototype = Real.prototype;
  window.Date = D;
})();""" % iso
