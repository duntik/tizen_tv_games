"""Shared helpers for the keyboard-only Playwright tests."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Language under test (BRIEF3): English by default (a fresh TV), `ru` on the command line -> ?lang=ru
LANG = "ru" if "ru" in sys.argv[1:] else "en"
EN = LANG == "en"
BASE_URL = (ROOT / "src" / "index.html").as_uri()
URL = BASE_URL + ("?lang=ru" if LANG == "ru" else "")
SHOTS = ROOT / "shots" / LANG
SHOTS.mkdir(parents=True, exist_ok=True)
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}
DEAD_HUB = "http://127.0.0.1:8959"          # nothing listens here: "hub absent"

EN_MAP = {'8 тем · %d': '8 topics · %s', '8 тем · 648': '8 topics · 641', 'Верно': 'Right', 'Время вышло': 'Time’s up', 'Всё новогоднее': 'Festive mix', 'Всё подряд': 'Everything', 'Высота гор': 'Mountains', 'Высота сооружений': 'Tall buildings', 'Выше': 'Higher', 'Где холоднее': 'Where is it colder', 'Длина рек': 'Rivers', 'Закончить игру': 'Stop the game', 'Закрыть комнату': 'Close the room', 'Игра дня': 'Daily game', 'Играть': 'Play', 'Итоги': 'Results', 'Каждый отвечает': 'Everyone answers', 'Как играть': 'How to play', 'Кино: год выхода': 'Films: release year', 'Население стран': 'Population', 'Начать игру': 'Start the game', 'Неверно': 'Wrong', 'Нет ответа': 'No answer', 'Нет связи': 'No connection', 'Ниже': 'Lower', 'Новогодний режим': 'Festive mode', 'Новогодняя игра': 'Festive game', 'Новый рекорд': 'New record', 'Победа': 'You won', 'Повторная попытка': 'A replay', 'Прервать': 'Stop', 'Продолжить · раунд 6 из 10': 'Continue · round 6 of 10', 'Раунд %d из 10': 'Round %d of 10', 'С Новым годом!': 'Happy New Year!', 'С наступающим!': 'Merry Christmas!', 'С телефонами': 'With phones', 'Сегодня сыграно: 7 из 10': 'Played today: 7 of 10', 'Сервер на связи': 'Server online', 'Серия оборвалась': 'The streak is over', 'Снег': 'Snow', 'Тема пройдена целиком': 'Topic cleared', 'Теплее': 'Warmer', 'Холоднее': 'Colder', 'авто': 'auto', 'включён': 'on', 'всегда': 'always', 'встроенный набор': 'built-in set', 'выключен': 'off', 'закончились': 'ran out of facts', 'идёт': 'falling', 'из памяти телевизора': 'saved on this TV', 'место': 'place', 'на связи': 'online', 'не отвечает': 'not answering', 'незаконченная': 'unfinished', 'никто не ответил': 'nobody answered', 'пара %d из 10': 'pair %d of 10', 'показаны до 15 января': 'shown until 15 January', 'рекорд 12': 'record 12', 'свежие, с сервера': 'fresh, from the server', 'спрятаны': 'hidden'}


PLAYER_NAMES = {"Аня", "Борис", "Вера", "Гоша", "Мама", "Адам", "Anna", "Ben", "George", "Mum", "Adam"}      # names the test players type on their phones


def T(ru, en=None):
    """the text the game shows in the language under test (EN_MAP holds the English of the Russian literal)"""
    if not EN:
        return ru
    return en if en is not None else EN_MAP[ru]


def url_with(query):
    """URL plus extra query parameters, keeping ?lang=ru"""
    return URL + ("&" if "?" in URL else "?") + query

passed = []


def check(cond, name, extra=""):
    if not cond:
        raise AssertionError("FAIL: " + name + ((" -- " + str(extra)) if extra else ""))
    passed.append(name)
    print("  ok  " + name, flush=True)


def bundled(var="HL_BUNDLED"):
    """the bundled set as the game shows it in the language under test (HL.localizeSet, like game.js)"""
    js = ("var fs=require('fs');global.window=global;global.TV={lang:%s};"
          "eval(fs.readFileSync(%s,'utf8')+fs.readFileSync(%s,'utf8')+fs.readFileSync(%s,'utf8'));"
          "console.log(JSON.stringify(HL.localizeSet(%s)))") % (
        json.dumps(LANG), json.dumps(str(ROOT / "src" / "data-en.js")), json.dumps(str(ROOT / "src" / "data.js")), json.dumps(str(ROOT / "src" / "engine.js")), var)
    return json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)


DATA = bundled()
BY_TITLE = {c["title"]: c for c in DATA["categories"]}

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


def key(page, name, wait=90):
    page.keyboard.press(ARROWS.get(name, name))
    page.wait_for_timeout(wait)


def shot(page, name):
    page.wait_for_timeout(350)
    page.screenshot(path=str(SHOTS / (name + ".png")))


def explore(page, label):
    """Walk the focus graph with real arrow presses until every (node, direction) is known
    (copied from kit/tests/test_demo.py)."""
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
    check(cur(page) == start, "%s: can walk back to the first focus" % label)
    page.wait_for_timeout(120)
    return len(ids)


JS_SMALL = """() => {
  const root = TV.current().root, bad = [];
  const scan = (scope) => scope.querySelectorAll('*').forEach(el => {
    const own = Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (el.closest('.hl-credit')) return;           /* the photo credit is small on purpose (checked by JS_CREDIT) */
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 28) bad.push(el.className + ':' + fs + ':' + el.textContent.slice(0, 20));
  });
  scan(root);
  document.querySelectorAll('.tv-dialog').forEach(scan);
  return bad;
}"""

JS_CLIP = """() => {
  const sc = document.querySelector('.tv-stage').getBoundingClientRect().width / 1920, bad = [];
  TV.current().root.querySelectorAll('.hl-card, .tv-tile, .tv-btn, .tv-card, .hl-row, .hl-pod, .tv-chip, .hl-q, .hl-name').forEach(el => {
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    if (r.left / sc < 40 || r.right / sc > 1880 || r.top / sc < 20 || r.bottom / sc > 1060) bad.push('off-stage ' + el.className);
    if (el.scrollHeight > el.clientHeight + 4 || el.scrollWidth > el.clientWidth + 4) {
      if (!el.classList.contains('hl-name') && !el.classList.contains('hl-q') && !el.classList.contains('tv-chip')) bad.push('overflow ' + el.className + ' ' + el.textContent.slice(0, 30));
    }
  });
  const cards = TV.current().root.querySelectorAll('.hl-card');
  cards.forEach(c => {
    const cr = c.getBoundingClientRect();
    const info = c.querySelector('.hl-info'), val = c.querySelector('.hl-val');
    if (info && val) {
      const last = info.lastElementChild.getBoundingClientRect(), first = val.firstElementChild.getBoundingClientRect();
      if (last.bottom > first.top + 1) bad.push('name/sub overlaps the value block: ' + info.textContent.slice(0, 40));
      if (val.getBoundingClientRect().bottom > cr.bottom + 1) bad.push('value block leaves the card');
    }
    const credit = c.querySelector('.hl-credit'), art = c.querySelector('.hl-art'), tag = c.querySelector('.hl-art-tag');
    if (credit && credit.getBoundingClientRect().width) {
      const k = credit.getBoundingClientRect(), a = art.getBoundingClientRect(), g = tag.getBoundingClientRect();
      if (k.left < a.left - 1 || k.right > a.right + 1 || k.top < a.top - 1 || k.bottom > a.bottom + 1) bad.push('photo credit leaves the photo');
      if (info && k.bottom > info.getBoundingClientRect().top + 1) bad.push('photo credit reaches the name');
      if (val && k.bottom > val.getBoundingClientRect().top + 1) bad.push('photo credit reaches the value');
      if (k.left < g.right + 8 && k.top < g.bottom && k.bottom > g.top) bad.push('photo credit touches the tag');
    }
  });
  return bad;
}"""


JS_CREDIT = """() => Array.from(TV.current().root.querySelectorAll('.hl-art')).map(a => {
  const c = a.querySelector('.hl-credit'), who = c && c.querySelector('.hl-credit-who');
  const r = c ? c.getBoundingClientRect() : null, cs = c ? getComputedStyle(c) : null;
  return { img: a.classList.contains('has-img'), shown: !!(r && r.width), text: c ? c.textContent.replace(/\u00a0/g, ' ') : null,
           fs: cs ? parseFloat(cs.fontSize) : 0, bg: cs ? cs.backgroundColor : '', color: cs ? cs.color : '',
           cut: !!(who && who.scrollWidth > who.clientWidth + 1), w: r ? r.width : 0, artW: a.getBoundingClientRect().width };
})"""


def tidy(page, label):
    small = page.evaluate(JS_SMALL)
    check(not small, "%s: no text under 28px" % label, small[:4])
    clip = page.evaluate(JS_CLIP)
    check(not clip, "%s: nothing clipped, overflowing or off the safe stage" % label, clip[:4])
    check(page.evaluate("() => TV.current().root.querySelectorAll('.tv-hints .tv-hint').length") >= 1, "%s: key-hints footer present" % label)
    if EN:
        cyr = page.evaluate("""() => { const d = document.querySelector('.tv-dialog'); const t = TV.current().root.innerText + ' ' + (d ? d.innerText : '');
            return t.match(/[А-Яа-яЁё][А-Яа-яЁё ]*/g) || []; }""")
        cyr = [w for w in cyr if w.strip() not in PLAYER_NAMES]
        check(not cyr, "%s: no Russian text in English mode" % label, cyr[:5])


JS_ROUND = """() => {
  const root = TV.current().root;
  const names = Array.from(root.querySelectorAll('.hl-slot:not(.is-out) .hl-name')).map(e => e.textContent);
  const eyebrow = root.querySelector('.hl-q .tv-eyebrow').textContent;
  return { names: names, eyebrow: eyebrow, q: root.querySelector('.hl-q h2').textContent,
           picks: root.querySelectorAll('.hl-pick').length, slots: root.querySelectorAll('.hl-slot').length };
}"""


def read_round(page):
    """Current pair as shown on the TV + the truth looked up in the data file."""
    r = page.evaluate(JS_ROUND)
    title = r["eyebrow"].split(" · ")[0]
    cat = BY_TITLE[title]
    vals = {it["name"]: it["v"] for it in cat["items"]}
    a, b = r["names"][0], r["names"][-1]
    r.update(cat=cat, a=a, b=b, av=vals[a], bv=vals[b], right="hi" if vals[b] > vals[a] else "lo")
    return r


def gap(cat, av, bv):
    return abs(av - bv) if cat["gap"]["mode"] == "abs" else max(av, bv) / min(av, bv)


def wait_ready(page, timeout=6000):
    """Wait until the game accepts an answer (two cards, buttons present, not locked)."""
    page.wait_for_function("""() => { const c = TV.current(); if (!c || c.name !== 'game') return true;
        return c.root.querySelectorAll('.hl-slot').length === 2 && c.root.querySelectorAll('.hl-pick').length === 2
          && !c.root.querySelector('.is-shift, .is-in, .is-out') && TV.focused() && TV.focused().classList.contains('hl-pick'); }""", timeout=timeout)
    page.wait_for_timeout(60)


def answer(page, want):
    """Answer with the remote: ▲ is focused by default; ▼ then OK for «меньше»."""
    check_focus = focus_text(page)
    assert check_focus is not None
    if want == "lo":
        key(page, "down", 60)
    else:
        key(page, "up", 60)
    key(page, "Enter", 60)


NY_KEY = "tv.higher-lower.newyear"

JS_FAKE_DATE = """(() => {
  const Real = Date, shift = new Real(%s).getTime() - Real.now();
  function FakeDate(...a) { return a.length ? new Real(...a) : new Real(Real.now() + shift); }
  FakeDate.prototype = Real.prototype;
  FakeDate.now = () => Real.now() + shift;
  FakeDate.UTC = Real.UTC; FakeDate.parse = Real.parse;
  window.Date = FakeDate;
})();"""


def _wire(page, hub, errors, requests, newyear="off", date=None):
    """newyear: the seasonal-themes setting to start with ('off' keeps the pre-0.2 screens the old tests
    expect, whatever today's date is; None = leave it to the game, i.e. 'auto').
    date: 'YYYY-MM-DDTHH:MM:SS' to run the page with a shifted clock (the clock keeps ticking)."""
    if date:
        page.add_init_script(JS_FAKE_DATE % json.dumps(date))
    if newyear:
        page.add_init_script("try { if (localStorage.getItem(%s) === null) localStorage.setItem(%s, %s); } catch (e) {}"
                             % (json.dumps(NY_KEY), json.dumps(NY_KEY), json.dumps(json.dumps(newyear))))
    page.add_init_script("try { if (!localStorage.getItem('PARTY_URL')) localStorage.setItem('PARTY_URL', %s); } catch (e) {}" % json.dumps(hub))
    if errors is not None:
        def on_console(m):
            if m.type == "error" and "ERR_CONNECTION_REFUSED" not in m.text and "Failed to load resource" not in m.text:
                errors.append(m.text)
        page.on("console", on_console)
        page.on("pageerror", lambda e: errors.append("pageerror: %s" % e))
    if requests is not None:
        page.on("request", lambda r: requests.append(r.url))
    page.goto(URL)
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_timeout(500)
    return page


def new_page(pw_browser, hub=DEAD_HUB, errors=None, requests=None, newyear="off", date=None):
    """A fresh TV (empty storage) in a throw-away context."""
    ctx = pw_browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    return ctx, _wire(ctx.new_page(), hub, errors, requests, newyear, date)


def tv_app(pw, profile, hub=DEAD_HUB, errors=None, requests=None, newyear="off", date=None):
    """The TV app with a real on-disk profile. Closing the returned context and calling this again
    with the same `profile` is a true app restart (an in-page reload from file:// is NOT used:
    headless Chromium sporadically drops localStorage on it - see NOTES.md)."""
    ctx = pw.chromium.launch_persistent_context(profile, viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    return ctx, _wire(page, hub, errors, requests, newyear, date)


def t(page, sel):
    """textContent of the first match inside the current screen (falls back to the whole page, e.g. dialogs)."""
    return page.evaluate("(sel) => { const e = TV.current().root.querySelector(sel) || document.querySelector(sel); return e ? e.textContent : ''; }", sel)
