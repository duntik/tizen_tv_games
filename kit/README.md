# tvkit — shared foundation for the TV games

Small web games for a Samsung Smart TV (Tizen 10, 65" OLED, Chromium-based runtime), controlled **only with
the remote**. Every game is a folder of static files + this kit (`tvkit.css`, `tvkit.js`), packed into a `.wgt`
(Samsung) and/or an `.ipk` (LG webOS, Developer Mode — see `LG.md` and the owner's guide `LG-INSTALL.md`).
Every game has two languages, English and Russian (kit 1.3, §4 «Language»); the first start is English.

```
kit/
  tvkit.css            design system (tokens + components + focus state)
  tvkit.js             the TV global: keys, screens, focus, dialog/toast, store, rng, sfx, timers
  config.template.xml  Tizen manifest template ({{APP_ID}} {{NAME}} {{VERSION}})
  build.py             build a .wgt (Samsung) / .ipk (LG) / copy the kit into src/ for development
  LG.md                LG webOS: packaging, keys, Magic Remote, Developer Mode facts with sources
  LG-INSTALL.md        owner's guide (Russian): install all games on an LG TV
  icon.py              SVG -> 512x512 PNG
  demo/                a complete small game that uses every component — copy patterns from here
  tests/test_demo.py   keyboard-only Playwright test of the kit (106 checks) + screenshots into shots/
  tests/test_awake.py  keep-awake: Samsung/LG/browser shims, opt-out, build.py tag + appinfo (24 checks)
  tests/test_webos.py  the LG layer: webOS shim, 461/colour keys, Magic Remote pointer, exit; 4 real games
  shots/               reference screenshots of the demo
```

## 1. Layout of a game

```
mygame/
  game.json            {"id": "HigherLower", "name": "Больше-меньше", "version": "0.1.0"}
  src/
    index.html         required
    icon.png           required, 512x512 (python3 kit/icon.py src/icon.svg src/icon.png)
    game.css           your styles; override --accent here
    game.js            your code
    data.js            your data as a script: var DATA = [...]
    img/…              anything else; the whole src/ tree is packed
    tvkit.css tvkit.js copies made by `build.py --dev` (do not edit; add to .gitignore if you like)
  dist/HigherLower.wgt build output
```

`id`: latin letters/digits, starts with a letter. `version`: `X.Y.Z`.

`index.html` — copy this exactly, scripts at the END of `<body>`:

```html
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1920, user-scalable=no">
<title>Больше-меньше</title>
<link rel="stylesheet" href="tvkit.css">
<link rel="stylesheet" href="game.css">
</head>
<body>
<div class="tv-stage"></div>
<script src="tvkit.js"></script>
<script src="data.js"></script>
<script src="game.js"></script>
</body>
</html>
```

Commands:

```
python3 /home/claude/tizen_tv_games/kit/build.py --dev mygame   # copy tvkit.css/js into mygame/src -> open src/index.html from disk
python3 /home/claude/tizen_tv_games/kit/build.py mygame         # -> mygame/dist/<id>.wgt (always packs the kit's current files)
python3 /home/claude/tizen_tv_games/kit/build.py --target webos mygame   # -> mygame/dist/com.duntik.mygame.ipk (LG)
python3 /home/claude/tizen_tv_games/kit/build.py --target all --hub https://party-hub.NAME.workers.dev mygame
python3 /home/claude/tizen_tv_games/tools/build_all.py --target all [--hub URL]   # every game, fresh party.js + kit
python3 /home/claude/tizen_tv_games/kit/icon.py mygame/src/icon.svg mygame/src/icon.png
```

Re-run `--dev` after the kit changes. Do not edit the kit from a game; if something is missing, add it in
your `game.css` / `game.js`.

## 2. Minimal game

```js
(function () {
  TV.init({ id: 'higher-lower', title: 'Больше-меньше' });   // id = localStorage prefix

  TV.screen('home', {
    render: function (root) {                    // build the DOM of the screen into root
      var ui = TV.layout(root, { hints: [['◀ ▶', 'выбор'], ['OK', 'играть'], ['Назад', 'выход']] });
      TV.el('h1', 'tv-hero', 'Больше-меньше', ui.body);
      var row = TV.el('div', 'tv-row tv-mt-3', null, ui.body);
      row.appendChild(TV.button('Играть', function () { TV.go('game', { level: 1 }); }, 'tv-btn--primary', { autofocus: true }));
      row.appendChild(TV.button('Правила', function () { TV.dialog({ title: 'Правила', text: '…' }); }));
    }
  });

  TV.screen('game', { render: function (root, params) { /* … */ } });

  TV.go('home');
})();
```

## 3. Rules every game follows

1. **1920x1080 stage, remote only**: arrows, OK, Back; optionally digits and colour keys as shortcuts.
   Every screen must be fully usable with just arrows + OK + Back. **Always show the key-hints footer.**
2. **No keyboard text input.** If letters are needed, draw your own on-screen keyboard (`.tv-key`).
3. **No network at runtime** unless the game explicitly needs it. Bundle all data as JS files loaded with
   `<script>` — **not `fetch`/XHR**: the page runs from the widget's local file origin, where fetching local
   files can fail.
4. **No external fonts, CDNs, analytics.** No emoji that must render as colour glyphs to carry meaning (the
   TV font may lack them). Simple symbols are fine: ◀ ▶ ▲ ▼ ✓ ✕ ● ♪ №.
5. **Back never traps the user.** Back pops one screen / closes the dialog; at the home screen it asks to
   exit (the kit does this). If your `onKey` handles Back, it must still lead somewhere.
6. **Performance**: animate `transform` / `opacity` only; no `backdrop-filter`, no big blurs, no animated
   box-shadows; modest DOM (hundreds of nodes, not thousands). Honour `--motion`.
7. **Type**: nothing below 28px (`--fs-small`); primary labels 36–48px; titles 72px+. Keep content inside the
   safe area (96px left/right, 54px top/bottom — `.tv-screen` already has this padding).
8. **Focus**: use `data-focus` + the kit's `.is-focus`. Never rely on `:focus` or `:hover`. Do not weaken the
   focus ring. Leave ≥ 32px between focusable neighbours so the ring has room.
9. Plain ES5-style JS (`var`, functions, no modules/build step/optional chaining), no dependencies.

## 4. JavaScript API (`TV.*`)

### Setup
| | |
|---|---|
| `TV.init({id, title, accent, accentInk, autoSfx, exitConfirm, keepAwake})` | Once, first. `TV.init({id:'wordle-ru', title:'5 букв'})`. `id` prefixes storage. `autoSfx:false` turns off the automatic move/ok/back blips. Creates `.tv-stage` if the page has none. |
| `TV.KEY` | `LEFT 37, UP 38, RIGHT 39, DOWN 40, OK 13, BACK 10009, EXIT 10182, PLAY 415, PAUSE 19, PLAYPAUSE 10252, STOP 413, REWIND 412, FASTFWD 417, RED 403, GREEN 404, YELLOW 405, BLUE 406, D0…D9 48–57`. Numpad digits arrive as 48–57. Escape and Backspace arrive as `BACK` (desktop testing); LG's Back (461) arrives as `BACK` too. Colour, digit and media codes are the same on both TVs; `EXIT` and `PLAYPAUSE` exist only on Samsung. |
| `TV.keepAwake(on?)` | Kit 1.2: the screen is kept on while the app is in the foreground (phone games leave the remote untouched for long). `TV.init({keepAwake: false})` opts out, `TV.keepAwake(false/true)` switches at run time, `TV.keepAwake()` → `{want, on, platform, webapis, log}`. See §7/§8. |
| `TV.platform` | `'tizen'` (Samsung), `'webos'` (LG) or `'browser'`. Games normally need not look at it. |
| `TV.pointer()` | `true` while the LG Magic Remote cursor is in use (pointer mode); the stage then has class `tv-pointer`. |
| `TV.digit(key)` | `var d = TV.digit(key); if (d >= 1 && d <= 4) …` — 0..9 or -1. |

### Language (kit 1.3)
One choice for **all** games on the TV, stored in `localStorage['tv.lang']` (`'en'` / `'ru'`, plain string). The first
start is English. `?lang=ru` / `?lang=en` in the page address overrides it (debugging/tests; not stored).

| | |
|---|---|
| `TV.lang` | `'en'` or `'ru'` — known as soon as `tvkit.js` has run, before `TV.init`. `document.documentElement.lang` is set to it. |
| `TV.L(ru, en)` | the string for the current language: `TV.L('Играть', 'Play')`. Without `en` (`undefined`/`null`) → `ru`. Works for any value, not only strings: `TV.L(WORDS_RU, WORDS_EN)`. |
| `TV.setLang(lang)` | `TV.setLang('ru')` — store the choice and reload the page, so the game draws everything again in that language. A `?lang=` in the address is rewritten to the new value. Returns `false` for anything but `'en'`/`'ru'`. Same language → no reload. (`TV.setLang(l, true)` stores and switches `TV.lang` without a reload — tests only; already drawn text stays.) |
| `TV.langButton(extraClass?)` | a ready kit button (`.tv-btn.tv-btn--lang`, `data-id="tv-lang"`): «Language: English» / «Язык: Русский»; OK switches to the other language (`TV.setLang`). Put it on the home screen (and in settings if the game has them): `row.appendChild(TV.langButton('tv-btn--small'))`. |

The kit translates its own text: the exit dialog («Выйти из игры?» / “Exit the game?”, «Остаться»/«Выйти» → Stay/Exit),
the default hints of `TV.layout` (`OK выбрать · Назад назад` → `OK select · Back back`) and, in English, the key cap
`'Назад'` in any `TV.hints` list shows as **Back** (`'ОК'` → `OK`), so `['Назад', TV.L('выход', 'exit')]` is enough.
Everything else — titles, hints text, toasts, data — is the game's: `TV.L('…', '…')` or a table
`var S = TV.lang === 'en' ? {...} : {...}`. `party.js` 1.3 creates rooms in `TV.lang`, so phones follow the TV.

### First paint (kit 1.4)
The TV shell (C# app, `shell/`) keeps a launch picture — the game's icon on the game's background colour — over the
page and fades it out only when the page has drawn its finished first screen, so a game starts without a white or
black flash, without the page being built in front of the player and without the hub status changing on screen.
The kit decides when that is:

| | |
|---|---|
| `TV.onReady(cb)` | `cb()` once the first screen is on the stage and has **settled**: no DOM change in the stage for 200 ms (a home screen redrawn when the hub answers, a loading screen replaced by the real one), at most 2 s after the first screen, then two frames. Then `document` gets the event `tvkit:ready` and `<html>` the class `tv-ready`. Called at once (async) if already ready. |
| `TV.isReady()` | `true` after that. |
| `window.TV_BOOT_BUSY` | optional `function () → bool` set before `tvkit.js` (the shell's `shell.js` does: the page's first hub requests and streams); while it returns `true` the ready waits (still at most 2 s). |

Also: the stage is scaled to the window as soon as `tvkit.js` runs (it is loaded right after `<div class="tv-stage">`),
not only in `TV.init`; the very first screen has no kit entrance animation (`.tv-screen--first`); under the shell
(`window.TV_SHELL`) short entrance animations still running at the ready (≤ 2 s) are finished, so the faded-in page is
still. Games need nothing for this. Do not hold the first screen back for data the game can draw later — show the
home screen, then fill it in.

### Screens
| | |
|---|---|
| `TV.screen(name, def)` | `TV.screen('game', {render: function (root, params) {}, onKey: function (key, ev) {}, onShow: function (root, params) {}, onHide: function () {}, actions: {}})` |
| `TV.go(name, params)` | `TV.go('game', {level: 2})` — push. A new root element is created and `render` is called every time. |
| `TV.replace(name, params)` | `TV.replace('result', {score: 4})` — swap the top screen (Back will not return into the finished round). |
| `TV.back()` | Pop. At the root: «Выйти из игры?» / “Exit the game?” dialog, then exit. |
| `TV.home()` | Pop everything down to the first screen. |
| `TV.refresh(params?)` | Re-run `render` of the current screen into an emptied root; focus is kept by `data-id`. |
| `TV.current()` | `{name, root, params, depth}` |
| `TV.exit()` | Close the app (`tizen.application.getCurrentApplication().exit()`, else `window.close()`; on LG, if the page is still alive 0.4 s later, `webOS.platformBack()` / `PalmSystem.platformBack()`). |

Lifecycle: `go` → `render(root, params)` → focus → `onShow`. Going deeper: `onHide`, timers stopped, DOM kept
(hidden). Coming back: shown again with its **last focused element restored**, `onShow` again (restart your
timers there if needed — `render` is NOT called again). Popped screens are destroyed. `this` inside
`render/onKey/onShow/onHide/actions.*` is the definition object, so you can keep state on it (`this.state = …`).

Key order: EXIT exits → open dialog owns the keys → `onKey(key, ev)` of the screen (**return `true` =
handled**) → kit default (arrows move focus, OK activates, BACK = `TV.back()`). Handled keys are
`preventDefault`-ed. Auto-repeat (held key) is ignored for OK and BACK and allowed for everything else.

### Focus / spatial navigation
- Any element with **`data-focus`** inside the current screen (or the open dialog) is focusable. Arrows move
  to the nearest focusable in that direction by geometry (rectangles on screen), so grids, rows and
  irregular layouts just work. Elements in the "beam" of the current one win; diagonal ones are a fallback.
- **`data-autofocus`** — initial focus of the screen (else the first focusable).
- **`data-wrap`** on a container — wrap around inside it when there is nothing further (`data-wrap="x"` /
  `"y"` to limit the axis).
- **`data-nav-left|right|up|down="<selector>"`** — explicit override for one direction (`"none"` blocks it).
- **`data-disabled`** (+ class `is-disabled` for the look) — skipped. Zero-size / `hidden` elements are skipped.
- **`data-id`** — stable name used by `TV.refresh()` to keep focus.
- **`data-silent`** — no automatic "ok" blip on activation (play your own).
- OK → the element's `click` listeners fire, then **`data-action="name"`** calls
  `screen.actions.name(el, el.getAttribute('data-value'))`. Use either style.
  The activated element is focused *before* its handlers run (also for a mouse/pointer click), and the kit
  never moves the focus back afterwards — a handler may freely `TV.focus()` something else (kit 1.1).
- **LG Magic Remote** (on by default when `TV.platform === 'webos'`; `TV.init({pointer: true|false})` forces it):
  in pointer mode hovering a focusable focuses it (silently, without scrolling), OK/click activates it once,
  the focus stays on the last hovered element when the cursor leaves, an arrow key returns to normal 5-way
  navigation from there, the wheel scrolls the `.tv-scroll` under the cursor. Nothing to do in a game — but if
  your screen keeps its own "cursor" state for arrow navigation, re-sync it from `TV.focused()` (or listen to
  `tv:focus`), because the pointer moves the focus without arrow keys. Arrow-only interactions (sliders,
  moving a card with ◀ ▶) work: the Magic Remote has arrows too.
- The kit owns the `transform` of focusable elements (scale + lift). Do not position a `[data-focus]` element
  with your own `transform`; wrap it and transform the wrapper (transforms on ancestors are fine).
- Inside **`.tv-scroll`** (or `[data-scroll]`) the kit scrolls the container to keep the focus visible.

| | |
|---|---|
| `TV.focus(elOrSelector, silent?)` | `TV.focus(tile)` / `TV.focus('[data-id="play"]')` — returns `true` if focused. |
| `TV.focused()` | the focused element or `null` |
| `TV.move(dir)` | `TV.move('left')` — what the arrow key does; `true` if focus moved (use it in `onKey` to detect an edge). |
| `TV.activate(el?)` | what OK does |
| `TV.focusables()` | focusable elements in the current scope |
| events | focusable elements get bubbling `tv:focus` / `tv:blur` DOM events: `grid.addEventListener('tv:focus', fn)` |
| `TV.press(key)` | feed a key programmatically: `TV.press(TV.KEY.OK)` |

### UI helpers
| | |
|---|---|
| `TV.el(tag, className, content, parent?)` | `TV.el('div', 'tv-card', 'Текст', root)`; content may be text, a node, an array of nodes/strings, or an attribute map `{ 'data-focus': true, text: 'Ок', onPick: fn }`. |
| `TV.button(label, onPick, extraClass?, {autofocus, id}?)` | `TV.button('Играть', start, 'tv-btn--primary', {autofocus: true})` |
| `TV.clear(el)` | remove all children |
| `TV.layout(root, {title, sub, right, hints, bodyClass})` | Standard skeleton; returns `{header, title, right, body, hints}`. `title` defaults to the game title; `right` is text or a node. |
| `TV.hints(list, parent?)` | `root.appendChild(TV.hints([['◀ ▶','выбор'],['OK','ответить'],['Назад','выход']]))`. Third item colours the cap: `['A','подсказка','red']` (red/green/yellow/blue). With `parent` it replaces that parent's old hint line: `TV.hints([...], root)`. |
| `TV.dialog({title, text, buttons, onClose, wide, column, content})` | `TV.dialog({title:'Сдаться?', text:'Ответ будет показан.', buttons:[{label:'Нет', primary:true}, {label:'Да', onPick: giveUp}]})`. Focus is trapped; BACK closes (`onClose` fires only then); picking a button closes it, then calls `onPick` (`keepOpen:true` to stay). First `primary` button gets focus. 4+ buttons stack vertically. Returns `{close(), el}`. Screen timers keep running under a dialog — pause them yourself if that matters. |
| `TV.dialogOpen()` | boolean |
| `TV.toast(text, ms?)` | `TV.toast('Нет такого слова')` — top centre, 2.2 s by default. |

### Storage, random, sound, timers
| | |
|---|---|
| `TV.store.get(key, fallback)` | `var best = TV.store.get('best', 0)` — JSON from localStorage under `tv.<id>.<key>`; never throws. |
| `TV.store.set(key, value)` | `TV.store.set('best', 7)` — returns `false` if storage failed. Also `TV.store.remove(key)`. |
| `TV.dayNumber(date?)` | whole days since 2026-01-01 local time (that day = 0). Daily puzzle: `TV.rng('wordle-' + TV.dayNumber())`. |
| `TV.rng(seed)` | `var r = TV.rng(42); r()` → deterministic 0..1 (mulberry32). Seed: number or string. |
| `TV.shuffle(array, rng?)` | returns a NEW shuffled array: `TV.shuffle(items, r)`. Without `rng` uses `Math.random`. |
| `TV.pick(array, rng?)` | one random element |
| `TV.sfx(name)` | `'move' 'ok' 'back' 'good' 'bad' 'win' 'tick'` — synthesised blips; silent if muted or no WebAudio. move/ok/back play automatically. |
| `TV.sound(on?)` | `TV.sound()` → is it on; `TV.sound(false)` → mute (persisted). |
| `TV.countdown(seconds, onTick, onDone)` | `var t = TV.countdown(30, function (left, fraction) { num.textContent = left; }, timeUp)` → `{stop(), pause(), resume(), left()}`. `onTick` fires immediately and once per second. |
| `TV.after(ms, fn)` / `TV.every(ms, fn)` | `setTimeout` / `setInterval` that belong to the screen → `{stop()}` |

**All three timer kinds are stopped automatically when their screen is hidden or popped** — use them instead
of raw `setTimeout` so nothing fires on a screen the player has left.

## 5. CSS

Override per game in `game.css`:

```css
:root { --accent: #4dd4ac; --accent-ink: #00241a; }
```

Tokens (`:root`): `--accent --accent-ink` · `--bg --black --surface --surface-2 --line` · `--text --text-dim
--text-faint` · `--good --good-ink --bad --bad-ink` · `--safe-x 96px --safe-y 54px` · `--r-s 14 --r-m 22 --r-l 32
--r-pill` · `--sp-1…7` = 8 16 24 32 48 64 96 · `--fs-small 28 --fs-body 32 --fs-label 40 --fs-h2 52 --fs-h1 72
--fs-hero 124 --fs-num 200` · `--font` · focus: `--focus-ring 8px --focus-gap 5px --focus-scale 1.05 --focus-lift
-6px` · motion: `--motion 1` (set `0` to disable all animation), `--t-fast 130ms --t-med 220ms --ease` ·
`--glow .13` (accent glow in the top-right corner; `0` = off).

| Class | What it looks like |
|---|---|
| `.tv-stage` | The fixed 1920x1080 canvas, near-black, faint accent glow top-right. Scaled to fit other window sizes. |
| `.tv-screen` | One full-stage screen (created by the kit), flex column with the safe-area padding. |
| `.tv-header` › `.tv-title` (+ `.tv-title-sub`), `.tv-header-right` | Top line: accent bar + spaced caps game title, optional grey section name; right side for score/chips. |
| `.tv-body` (`--center`, `--middle`) | Fills the middle. `--middle` centres everything both ways. |
| `.tv-hints` › `.tv-hint` › `.tv-kbd` (`--red --green --yellow --blue`) | Footer: outlined key caps with grey labels. Build with `TV.hints`. |
| `.tv-row` (`--wide --center --between --top --stretch`), `.tv-col` (`--tight`), `.tv-grow`, `.tv-spacer` | Flex helpers with built-in gaps (36px in rows, 24px in columns). |
| `.tv-grid` (`--3 --4 --5`) | CSS grid, 2 columns by default, 32px gap. |
| `.tv-scroll` | Clipped area the kit auto-scrolls to the focus (give it a height or `flex: 1; min-height: 0`). |
| `.tv-mt-1…4` | margin-top 16 / 32 / 48 / 64. |
| `.tv-hero` `.tv-h1` `.tv-h2` | 124 / 72 / 52px heavy titles, tight tracking. |
| `.tv-label` `.tv-lead` `.tv-text` `.tv-small` | 40 bold / 40 grey paragraph / 32 / 28. |
| `.tv-eyebrow` | 28px accent caps with wide tracking, goes above a title. |
| `.tv-dim` `.tv-accent` `.tv-good` `.tv-bad` | text colours |
| `.tv-num` (`--m --s`, `.is-urgent`, `.is-accent`) | Huge tabular number / timer: 200 / 120 / 72px; red when urgent. |
| `.tv-btn` (`--primary --big --small --wide --left`), `.tv-btn-note` | 104px tall dark button; primary = accent outline + accent text. **Focused: solid accent fill + ring.** `--wide` = full-width list row, `-note` = grey text at its right. |
| `.tv-card` (`--line --well`) | Static panel: filled / outlined / pure-black well. |
| `.tv-tile` (`--center --row`) › `.tv-tile-mark`, `.tv-tile-title`, `.tv-tile-sub` | Focusable card: badge on top, big title, grey subtitle. `--row` = badge + title in one line (answer options). Focused: accent border, lighter fill, badge turns accent. |
| `.tv-chips` › `.tv-chip` (`--accent`), `<b>` inside | Row of pills (wraps). `<b>` = bright value: «Счёт **3**». Focusable when given `data-focus`. |
| `.tv-key` (`--wide`) | 92px square on-screen keyboard key; focused = accent fill, bigger scale. |
| `.tv-progress` › `.tv-progress-bar` (`--thick`, `.is-urgent`) | Thin track; set `el.style.setProperty('--p', 0.4)` (0..1). |
| `.tv-steps` › `.tv-step` (`.is-now .is-done .is-good .is-bad`) | Row of dots: question N of M, lives, attempts. |
| `.tv-result` › `.tv-result-title`, `.tv-result-score` (+ `<small>`), `.tv-result-note` | Centred results block with a 260px accent score. |
| `.tv-stats` › `.tv-stat` › `.tv-stat-value`, `.tv-stat-label` | Row of small stat boxes under the result. |
| `.tv-dialog-layer` › `.tv-dialog` (`--wide`) › `-title -text -buttons` | Modal on a flat 82% black veil. Build with `TV.dialog`. |
| `.tv-toast` | White pill at the top centre. Build with `TV.toast`. |
| **States** `.is-focus` | Set by the kit: 8px accent ring with a dark gap + scale + lift. |
| `.is-selected` | chosen option: off-white fill, dark text |
| `.is-good` / `.is-bad` | green / red fill (right / wrong answer); keep the ring if also focused |
| `.is-dim` / `.is-disabled` / `.is-hidden` | 38% / 32% opacity / invisible but keeps its place |
| `[hidden]` | Always `display: none` inside the stage (kit 1.1: beats `.tv-btn`, `.tv-chip`, `.tv-row` …). |
| **Motion** `.tv-anim-rise -pop -fade -shake -pulse`, `.tv-stagger` | One-shot entrance / feedback animations (≤ 250ms). `.tv-stagger` on a parent delays its children 40ms each. To replay, remove the class, read `el.offsetWidth`, add it again. |

Big focusable elements should grow less so the ring stays near the safe area: set `--focus-scale: 1.02` on
anything wider than ~600px (tiles and wide buttons already do).

## 6. How to test

Desktop: `build.py --dev mygame`, open `mygame/src/index.html` in Chrome. The stage scales to the window.
Keys: arrows, Enter = OK, Esc or Backspace = Back, digits. Mouse clicks also activate focusables (debugging
aid only). Colour keys have no desktop equivalent — call `TV.press(TV.KEY.RED)` from the console.

Automated (required for every game): Playwright + Chromium, viewport 1920x1080, `deviceScaleFactor: 1`, open
`file://…/src/index.html`, **drive only with keyboard events**, collect console errors, take screenshots and
look at them. Copy `kit/tests/test_demo.py` — its `explore()` walks the focus graph with real arrow presses
and asserts that every focusable is reachable.

```
python3 /home/claude/tizen_tv_games/kit/tests/test_demo.py
```

Checklist before you call a game done: every focusable reachable on every screen · focus obvious in every
screenshot · hints footer everywhere · Back works from every state (also mid-animation and mid-timer) ·
no text under 28px · no console errors · no network requests · `build.py` produces the `.wgt`.

## 7. Tizen notes

- `config.template.xml` is derived from a manifest that is known to work on this TV. **Do not add
  `<tizen:allow-navigation>`** — on this TV it makes the local `index.html` fail to load (black screen).
- The `.wgt` is an unsigned zip with `config.xml` at the root; the installer re-signs it.
- `TV.init` registers the media, colour, digit and Exit keys via `tizen.tvinputdevice.registerKey`. Arrows,
  OK and Back need no registration. Because Exit is registered, the kit handles it (exits at once).
- localStorage belongs to the installed app; expect it to be wiped when the app is uninstalled.
- Nothing here has been run on a real TV yet — see the kit author's report.

- **Screen kept awake (kit 1.2)**: while a kit app is visible, `tvkit.js` calls
  `tizen.power.request('SCREEN', 'SCREEN_NORMAL')` (privilege `http://tizen.org/privilege/power`, now in
  `config.template.xml`) and `webapis.appcommon.setScreenSaver(SCREEN_SAVER_OFF)`; on `visibilitychange` (hidden),
  `pagehide` and `TV.exit()` it releases both (`release('SCREEN')`, `SCREEN_SAVER_ON`). `webapis.js` is loaded the way
  Samsung documents it — `build.py` inserts `<script src="$WEBAPIS/webapis/webapis.js"></script>` before `tvkit.js` into
  the `.wgt`'s index.html only (src/ and the `.ipk` are untouched; game.json `"keep_awake": false` skips the tag and the
  LG setting). Samsung: when «Auto Protection Time» is off in the TV settings the screensaver call has no effect.
  Not verified on the TV; tested with shims in `tests/test_awake.py`.
- **In the C# `.tpk` (shell/)** the page's keep-awake request is logged and not followed. The shell keeps the TV awake
  only while people play (`shell/src/Awake.cs`): each phone action (answer, button, vote, drawing, a new player) or
  remote key opens a 10-minute window (`Awake.WindowMinutes`), during which the shell calls the TV's own
  `screensaver_reset_timeout()` (`libcapi-screensaver.so`) every 30 s; a new screen sent to the phones only resets
  inside that window. After it the TV's screensaver comes as usual (~2 min later). Proven on a QE65S99HATXXU with
  `sleeplab/`; the decisions are in the shell log, `GET http://<TV IP>:<game port>/shell/log`.

## 8. LG webOS notes

- `build.py --target webos` writes `dist/<webos-id>.ipk` (`com.duntik.<folder>`, or `"webos_id"` in game.json),
  the same structure as `ares-package` (checked member by member). `appinfo.json` gets
  `disableBackHistoryAPI: true` — the kit handles Back (461) and shows its own «Выйти из игры?» dialog, then
  `window.close()`. Icons 80×80 / 130×130 are made from `src/icon.png`.
- `--hub URL` (or `"hub"` in game.json, or `TVGAMES_HUB`) adds `party-cloud.js` before `party.js`: the default
  hub of the build + the cloud WebSocket shim. A hub saved in the game's own settings still wins.
- Web engine: Chromium 38 (webOS 3, 2016) … 120+ (webOS 25); the kit's ES5 rule covers all of them.
- Everything about Developer Mode (session 1000 h, renewal, expiry wipes the apps) is in `LG.md`.
- Screensaver: LG documents no run-time API for web apps («the screensaver always works except while playing a
  video in full screen»). The only documented control is `appinfo.json` `"screenSaverProperties": {"preferredType": 2}`,
  which `build.py` now writes (OLED TVs with webOS 5.0+: 30-minute timeout, only the OSD is dimmed). Older/LCD LG TVs
  will still start their screensaver after the normal idle time; a hidden looping video would defeat it but is an
  undocumented trick and was not added.
- Tested in desktop Chromium with a webOS shim (`tests/test_webos.py`), not on a real LG TV.

## 9. Graphics quality and frame times (`gfx.js`, kit 1.5)

Weak TV browsers (LG webOS on an older SoC, Samsung Tizen) choke on what a desktop never notices: every endless CSS
animation costs a style update on the main thread each frame and a compositor layer, large moving or overlapping
layers eat the GPU, a DOM node per particle or target adds up. `kit/gfx.js` is an optional helper a game copies into
its `src/` (like `party.js`; load it after `party.js`, call `Gfx.init({game, version})` after `TV.init`):

- **Levels** `high` / `low` / `min` as `body.gfx-high|gfx-low|gfx-min` and `html[data-gfx]`; a game's CSS stops its
  decorative animations below `high`, its JS draws fewer particles (Battleship 1.2, Tir 1.1 do).
- **Mode** (TV.store `gfx`, a «Graphics» row in the settings): `auto` (default) starts at `low` on webOS / Tizen and at
  `high` in a desktop browser, then steps down — never up — after two slow windows (~1.5 s, under 38 fps or a 90th
  percentile over 45 ms) of the same scene (`Gfx.scene(name)`). A game with its own `requestAnimationFrame` loop feeds
  it (`Gfx.frame(t)`); otherwise gfx.js measures with a loop of its own only for a few seconds after each scene change
  and every 20 s (`Gfx.watch(ms)` for an effect).
- **Overlay**: three presses of `0` (or Blue) within 2 s, or `?perf=1`: fps, p50 / p90, level, scene.
- **Telemetry**: every ~45 s (if there are new frames) a record goes to `POST <hub>/perf` — the game, version, platform,
  user agent, window size, mode / level / changes, and per scene frames, fps and percentiles; nothing personal. Read it
  with `GET http://<TV IP>:<game port>/perf` (the hubs: `party/server.py`, `shell/` C#, `lg/service` — the LG one keeps
  them across restarts). A hub without `/perf` (404) stops the posts.
- **Measuring on a computer**: `tools/perfkit.py` (headless Chromium, CPU throttled 6–8×, no GPU; frame times, long
  tasks, main-thread CPU, style / layout counts, layers and their area); `battleship/tests/perf.py`, `tir/tests/perf.py`.
