# Party Hub

One small server on the home LAN that every TV game shares. It does two independent things and contains **no per-game code**:

1. **Relay** — phones become controllers for a game shown on the TV. The game logic lives in the TV app (the *host*). The hub only knows rooms, a host and players, and relays JSON. Phones run one universal web page served by the hub; the host tells each phone what to show by sending a declarative **view**, and the phone sends back **events**.
2. **Content packs** — data sets (countries, films, quiz questions…) built in the background from Wikidata/Wikipedia by small Python files in `packs/`, cached on disk and served as JSON, so games load fresh data instead of hard-coding it.

Adding a game needs zero changes here. Adding a data set means dropping one file into `packs/`.

**Version 1.9.0** (1 January 2027) adds **stories** (hub 1.5.0 — the Python hub, the C# hub of the Samsung shell, the
LG service hub and the cloud hub all have them): the TV can keep a finished piece of work on the hub with
`room.story(story, cb)` (`POST /api/rooms/CODE/story`, host token, a JSON object up to 24 KB) and gets a short id; any
phone in the network opens it at `/story/<id>` (the page `phone/story.html`, which reads `/api/stories/<id>`). Stories
outlive their room: the LAN hubs keep the last 100 for 90 days in a file next to the state file
(`party-state.stories.json`), the cloud one Durable Object per story with a 90-day alarm. On the phone page the `text`
view gets `keys` (buttons that type into the field — punctuation for a story), `autocap: false` and `book: true` (the
prompt as a page of a book); `text`, `choice` and `message` views get `pocket` (the player's own secret words) and
`message` / `choice` a `link` button. Used by «Одно слово» / One Word. Backward compatible: nothing else changed; an
older phone page shows the views without the new parts, an older hub answers `room.story()` with `not_found`.

**Addendum to 1.9.0** (1 January 2027, `Party.version` stays `1.9.0`) makes the phone page steady when several people play at once — **no hub change**,
and nothing a game sends needs to change. An update of the view on screen (the same `id` sent again, with a new
text, score, vote count…) no longer rebuilds a `text` view: the field the player is typing in stays the same element,
with its text, caret, focus, IME composition and on-screen keyboard; only what is around it is redrawn. A view sent
again unchanged (or after a reconnect) does not redraw anything. While a finger is on a button, a new render waits
for the tap (at most 2.5 s), so an update that lands between the touch and the click no longer swallows the tap; a
tap that began on a screen that has since been replaced by a new one (a new `id`) is dropped instead of answering
the new screen with the old button's value. A `text` view that asks the same question again under a new `id`
(same `title` and `text`, or the same new optional `draft` key) keeps what the player had typed and not sent.
For games: the hub counts `timer.seconds` from the **first** send of a view `id` (`sent`), so a view sent again
under the same `id` must carry the same seconds as its first send (or more, to extend it); sending the seconds left
*now* counts the time gone twice — the phone closes early and the hub rejects answers as `late`. Send a new `id`
for a new countdown. `tests/typing_test.py` checks all this with four phones whose clocks are off by ±30 s and ±2 s.

**Version 1.8.0** (1 January 2027) adds the **`aim` view** and, for it, the hub's first new event type since 1.2:
**`aim`** (hub 1.4.0 — the Python hub, the C# hub of the Samsung shell, the LG service hub and the cloud hub all have
it). The phone moves a crosshair on the TV with a touch pad (relative, with acceleration) or with its gyroscope
(relative "air mouse", a «Centre» button to calibrate), and shoots with a big trigger. Positions go to the TV up to
~30 times a second as `aim` events that the hub relays at once and never stores (no `seq`, no log, no replay, no
state-file write); shots are ordinary `action` events. On the TV `onAim(player, ev)`; a game without `onAim` gets
them in `onEvent`. Backward compatible: older views, events and clients are untouched; a phone page older than 1.8
shows the view's `title` and `text`; a 1.8 phone page on an older hub falls back to sending the positions as
`action` events (`"aim:x,y"`, ~8 a second). The Python hub also sets `TCP_NODELAY` now: its answers on a kept-alive
connection no longer wait ~40 ms for Nagle's algorithm.

**Version 1.7.0** (1 January 2027) adds the **`grid` view** on the phone page — a square board of cells with letters
and numbers around it, for a sea battle: the player places a fleet on the phone (tap, turn, drag, «Random», «Ready»;
the layout is checked on the phone and sent as one event), aims at a cell and fires, or just looks at a board, with
a small second board beside it. No hub change and no change to `party.js` beyond its version. A phone page older
than 1.7 shows the view's `title` and `text` instead.

**Version 1.6.0** (30 December 2026) adds the **`hand` view** on the phone page — a hand of cards the player swipes
through (category, title, details, an «open / hidden» badge, buttons per card and under the hand, an optional tip and
skin), for games where each player holds several secret cards (Bunker). No hub change and no change to `party.js`
beyond its version: the view is just sent with `room.send`. A phone page older than 1.6 shows the view's `title` and
`text` instead (as for any unknown type), so a game should put a short summary there.

**Version 1.5.0** (26 December 2026) adds the **host role**, backward compatible and again with **no hub change**: `room.hostRole(opts)` keeps one player as the game's host (who judges or reads out) and, while it is open (the lobby), puts a host box under every phone's view — «Host: Anna», «Become the host», a request the host agrees to (or a majority of the others passes), a hand-over the other player accepts; when the host leaves for good the role is offered to the next player. The TV gets a badge and a picker for the remote. See «The host role» in §3 and the `host` field in §4. A phone page older than 1.5 shows no box; the TV and the remote work as before.

**Version 1.4.0** (25 December 2026) adds «Next» from the phones, backward compatible and with **no hub change** (the Python, C# and cloud hubs all work as they are): `room.nextVote(opts)` / `room.voteButtons(buttons, opts)` put a «Next» button — or the TV's own choices — under whatever each phone shows, and move the game on when a majority of the players (ceil(n/2) of those online) has pressed. See «Next from the phones» in §3 and the `next` field in §4. A phone page older than 1.4 simply shows no button; the remote works as before.

**Version 1.3.0** (December 2026) adds languages, backward compatible: rooms have `lang` (`'en'`/`'ru'`, from tvkit's `TV.lang`), the join link carries `&l=`, and the phone page shows its own text in the room's language (see «Languages» in §3). A 1.2 `party.js` creates Russian rooms exactly as before; a 1.3 `party.js` works with a 1.2 hub (the phone then goes by `?l=`).

**Addendum to 1.2.0** (late December 2026, `Party.version` stays `1.2.0`): `party.js` also reads `window.PARTY_DEFAULT_HUB` as the default hub address (below `localStorage.PARTY_URL`), so a build can point at the cloud hub; nothing else changed.

**Version 1.2.0** (December 2026) added drawing, fully backward compatible: the `draw` view (finger drawing on the phone, strokes relayed live to the TV), a `drawing` field to show a finished drawing in `message` / `text` / `choice`, `clear: true` for multi-answer `text` views, and on the TV `onDraw`, `room.sketch()` and `Party.ink`. Nothing that worked with 1.1.0 changed: older `party.js` copies keep working against this hub (checked with the quiz's phone suite, 286/286 checks, with both the old and the new `party.js`).

```
server.py            the hub (Python 3 standard library only)
phone/index.html     the universal phone page (one file, no dependencies)
party.js             TV-side library, global `Party` (ES5, includes the QR encoder)
example-host.html    complete minimal game: room, QR, players, choice, reveal, score, pack
packs/               content packs, one .py per pack (example_countries.py)
vendor/qrcode.js     qrcode-generator 2.0.4 (MIT), the copy embedded in party.js
phone/story.html     the page of a kept story (/story/<id>, 1.9.0)
tests/               Playwright end-to-end tests and the pack tests (draw_test.py: the draw view, next_test.py: «Next», host_test.py: the host role, aim_test.py: the aim view and aim events, story_test.py: stories and the 1.9.0 phone page pieces, typing_test.py: several phones typing and tapping while views update, timers with skewed phone clocks)
shots/               screenshots of every phone view and the example host
```

> **LAN only.** The hub is unauthenticated by design: anyone who can reach the port can create rooms, join with a code and trigger pack rebuilds. Never forward this port to the internet or put it behind a public reverse proxy.

---

## 1. Запуск на домашнем сервере (один раз)

Скопировать папку на сервер (например в `/opt/party`) и запустить контейнер:

```sh
docker run -d --name party --restart unless-stopped --network host \
  -v /opt/party:/app -w /app python:3-alpine \
  python3 /app/server.py --port 8787
```

Проверка: `curl http://192.168.55.78:8787/health` → `{"ok":true,"name":"party-hub",…}`. Страница телефона: `http://192.168.55.78:8787/`. Состояние наборов данных: `http://192.168.55.78:8787/packs`.

Без Docker: `python3 server.py --port 8787` (нужен только Python 3.8+).

- Обновление: заменить файлы, `docker restart party`. Комнаты переживают перезапуск (файл `party-state.json`), наборы данных лежат в `data/`.
- Новая игра — на сервере ничего делать не нужно. Новый набор данных — положить файл в `packs/`, перезапуск не нужен (подхватывается за 30 с).
- Адрес хаба в играх по умолчанию `http://192.168.55.78:8787`; у сервера должен быть постоянный IP.
- Для наборов данных серверу нужен выход в интернет к `query.wikidata.org`, `*.wikipedia.org`, `commons.wikimedia.org`. Без интернета хаб работает и раздаёт то, что уже собрано.

Options: `python3 server.py --help`. The useful ones:

| Option | Default | Meaning |
|---|---|---|
| `--port` / `--host` | `8787` / `0.0.0.0` | listen address |
| `--state FILE` / `--no-state` | `party-state.json` next to `server.py` | where rooms are kept across restarts |
| `--max-rooms`, `--max-players`, `--ttl` | 200, 30, 7200 s | limits |
| `--user-agent` | `tvgames-hub/0.1 (home LAN party hub)` | sent on every outgoing request; Wikimedia asks for a descriptive one, ideally with a contact |
| `--no-packs` / `--no-build` | | disable packs / serve cached packs but never go to the network |
| `--build-pack NAME [--out FILE]` | | build one pack once and exit (for pack authors) |
| `--fetch-interval`, `--fetch-timeout`, `--fetch-retries`, `--fetch-backoff` | 1 s, 60 s, 4, 2 s | politeness of outgoing requests |
| `--verbose` | | log every request |

---

## 2. Concepts

- **Room** — created by the host. Has a 4-character **code** and a secret **host token**. Code alphabet: `ACEHKMPTX2345679` — no `0/O/1/I`, and every letter has an identical-looking Cyrillic twin, so the code can be typed on a Russian keyboard without switching layout (the phone page and the hub fold `АСЕНКМРТХ` to Latin).
- **Player** — a phone. Gets a stable `id` and a secret `key`, stored in the phone's `localStorage` per room, so a refresh, a locked screen or a dropped connection comes back as the same player (same id, same name, same current view, same answer state).
- **View** — a JSON object the host sends to one, some or all players. The hub stores the latest view per player and gives it again on reconnect. Every view has an `id`; a new `id` means "new screen, the player may act again".
- **Event** — what a player did on the current view. The hub stamps it with its own clock (`at`), so the host can rank fairly by who was first regardless of phone clocks.
- **One answer per view.** For a view without `repeat: true` the hub accepts exactly one event per player per view `id`; retries and double taps are answered `duplicate` and not relayed. Events for a view that is no longer the player's current one are rejected (`stale`).

Limits: 30 players per room, 200 rooms, POST body 64 KB (160 KB for `POST …/send`), one view 16 KB (plus up to 96 KB of `drawing`), one event value 2 KB (16 KB for one batch of drawing ops), one drawing 12 000 points / 2 000 strokes, name 16 characters, title 40. Rooms are dropped after 2 hours without any request.

---

## 3. TV library: `party.js`

Copy `party.js` into the game (it is also served at `http://<hub>/party.js`, but bundle it so the game starts with the hub off). Plain ES5, one global, no dependencies.

```html
<script src="party.js"></script>
<script>
  var room = Party.host({ game: 'quiz', title: 'Квиз' }, {
    onReady: function (info) {              // {code, joinUrl, resumed, title, lang}
      codeEl.textContent = info.code;
      qrEl.appendChild(Party.qr(info.joinUrl, 320));
    },
    onJoin:   function (player) { room.send(player.id, { type: 'lobby' }); },
    onLeave:  function (player) { },        // connection lost (player.gone === true: left for good)
    onRejoin: function (player) { },
    onEvent:  function (player, ev) { },    // {player, view_id, type, value, at, ms}
    onStatus: function (s) { },             // 'connected' | 'reconnecting' | 'offline'
    onError:  function (err) { }            // {code, message}
  });
  room.send('all', { type: 'choice', id: 'q1', text: 'Столица Перу?', options: ['Лима', 'Кито'] });
</script>
```

### Languages (since 1.3.0)
Every room has a language, `'en'` or `'ru'`: `Party.host({lang})` > `Party.configure({lang})` > `TV.lang` of tvkit 1.3
(when `tvkit.js` is on the page) > `'ru'`. `Party.lang()` tells which one a new room would get. The hub stores it
(`room.lang` in every room info, persisted in the state file), the join link gets `&l=en|ru`, and **the phone page
shows its own text in that language** (join form, banners, «Ответ принят» / “Answer received”, default buttons,
toasts…). Text inside views is the game's and is shown as sent — the game sends its texts in `TV.lang`; only fields a
view leaves empty are filled by the phone in the room's language. The phone's order: `?l=` in the link, then
`room.lang` from `GET /api/rooms/CODE`, the join answer and the stream `hello`; before any of that the phone's own
language (`navigator.language` `ru*` → Russian, else English). When the TV switches language (`TV.setLang` reloads the
page → resume), `party.js` reconnects with `&lang=` and a 1.3 hub switches the room; phones follow at once (the `host`
message carries the room). With a 1.2 hub (or the cloud hub before its update) `lang` is ignored: phones still get
`?l=` from the link, `room.lang` falls back to the TV's. `onError` messages of `party.js` are in the room language too.

### `Party.configure({url, remember, lang})`
Sets the hub base URL (and, optionally, the room language — see above). Without it the URL is taken from `window.PARTY_URL`, then `localStorage.PARTY_URL`, then `window.PARTY_DEFAULT_HUB` (late 1.2.0 addition: baked into a build by `kit/build.py --hub URL`, e.g. the cloud hub for an LG TV at a friend's house), then `http://192.168.55.78:8787`. `remember: true` also stores it in `localStorage.PARTY_URL`. Call it before `Party.host`. `Party.url()` returns the URL in use.

The join URL shown on the TV is built from this base URL (`<url>/?r=CODE`), so it must be the address phones can reach on Wi-Fi — never `localhost`.

### `Party.available(cb [, timeoutMs])`
`cb(ok, info)` — `ok` is `true` when `GET /health` answers within 2.5 s. Use it to hide phone modes when the hub is unreachable.

### `Party.host(opts, callbacks)` → `room`
`opts`: `game` (slug; also the key under which the room is remembered), `title` (shown on phones), `resume` (default `true`), `recreate` (default `true`).

Callbacks (all optional):

| Callback | When |
|---|---|
| `onReady({code, joinUrl, resumed, title, lang})` | the room exists and the stream is open. Fires again with a new code if the room had to be recreated. |
| `onJoin(player)` | a new player (also once per existing player after a resume) |
| `onLeave(player)` | the player's connection dropped (`player.online === false`). `player.gone === true` when they pressed «Выйти» or were removed. |
| `onRejoin(player)` | the same player is back |
| `onPlayers(players)` | the full list, after every (re)connect of the host stream |
| `onEvent(player, event)` | a player did something |
| `onDraw(player, event)` | live strokes from a `draw` view (since 1.2.0): `event.type === 'draw'`, `event.value = {ops, rev}`. Without `onDraw` these go to `onEvent`. Not replayed after a reconnect — see `room.sketch`. |
| `onAim(player, event)` | a crosshair position from an `aim` view (since 1.8.0): `event.type === 'aim'`, `event.value = {x, y, n}`, `event.at` (hub clock). Up to ~30 a second per phone; only the latest matters (not numbered, not replayed). Without `onAim` these go to `onEvent`. |
| `onStatus(s)` | `'connected'`, `'reconnecting'` (stream lost, retrying), `'offline'` (10 s or 4 attempts without the hub; it keeps retrying every 5 s) |
| `onError({code, message})` | `unreachable`, `room_lost`, `replaced`, `busy`, or a hub error code from a failed `send` without its own callback |

`player` is `{id, name, online}`; the same object is kept for the life of the room, so a game may hang its own fields on it — but scores that must survive a reload of the TV page should be stored by the game (e.g. `localStorage`), keyed by `player.id`.

`room`:

| Member | |
|---|---|
| `room.code`, `room.joinUrl`, `room.title`, `room.resumed`, `room.lang` | `joinUrl` = `<hub>/?r=CODE&l=<lang>` (1.3.0) |
| `room.players()` | array of players in join order |
| `room.player(id)` | one player or `null` |
| `room.send(target, view [, cb])` | `target`: a player id, an array of ids, or `'all'`. `cb(err, {at, view_id, delivered})` |
| `room.update(target, patch [, cb])` | shallow-merge `patch` into the current view of each target, keeping its `id`, its timer and the player's answer. A key with value `null` is removed. Use for reveal, score, unlock. |
| `room.kick(id [, cb])` | remove a player; their phone returns to the join screen |
| `room.close([cb])` | delete the room; phones show «Игра завершена» |
| `room.detach()` | stop talking to the hub but leave the room alive |
| `room.sketch(id, cb)` | the drawing the hub keeps for that player's latest `draw` view: `cb(err, {sketch: {view_id, strokes, rev, points} \| null, view_id, done})`. Not queued (answers at once or with `{code:'network'}`). Use it after a TV reload or when `rev` shows a gap. |
| `room.story(story [, {id}], cb)` | keep a finished story on the hub (1.9.0, hub 1.5.0): `cb(err, {id, path, url})`, `url` = `<hub>/story/<id>` for a QR code. `story` is any JSON object up to 24 KB — the page `/story/<id>` draws the format «story 1» (§4 «Stories»). With `{id}` of a story this room kept before it is replaced. Not queued (answers at once or with `{code:'network'}`; an older hub: `not_found`). |
| `room.status()` | last status |

Behaviour worth knowing:

- **Sends are ordered and retried.** `send`/`update`/`kick` go through one queue; if the hub is unreachable they wait and are delivered in order when it is back.
- **Different views for different players at the same moment** — just call `send` per player (or per group). Views sent to an offline player are kept by the hub and shown when the phone returns.
- **Automatic reconnect.** If the stream drops, the library retries with backoff (0.4 s … 5 s). After reconnect it receives the player list again (`onPlayers`, plus `onJoin`/`onLeave`/`onRejoin` for what changed meanwhile) and the hub replays the events that arrived while the stream was down, so no answer is lost or delivered twice.
- **Reload of the TV page = resume.** The room code and host token are kept in `localStorage` under `party:host:<game>`. `Party.host` with the same `game` re-attaches to the same room (`info.resumed === true`); players stay connected and see «Телевизор не на связи — ждём…» for the moment in between. The library does not persist the *game's* state — keep round number and scores in your own `localStorage` if you want to continue (see `example-host.html`). Pass `resume: false` to always start a fresh room.
- **Room lost** (hub restarted without its state file, or the room expired): `onError({code:'room_lost'})`, `onLeave` for every player, then a new room is created and `onReady` fires with the new code. Phones show the join screen and must enter the new code.
- If a second TV page opens the same room, the newer one wins and the older gets `onError({code:'replaced'})`.

### Next from the phones (since 1.4.0)
Where the TV waits for the remote (after a reveal, on a scoreboard, on a final screen), the players can press the
button on their phones instead. **Majority**: `Party.nextNeed(n)` = ceil(n/2) of the voters that are online —
1→1, 2→1, 3→2, 4→2, 5→3, 6→3. One vote per player and vote (presses are idempotent; with several choices a player may
change their mind), players who go offline or leave stop counting (the majority shrinks and may pass at once), a new
vote starts from zero. The remote keeps working: the game simply closes the vote when it moves on.

```js
// one «Next» (label: the phone's own «Дальше» / “Next”, or opts.text)
var v = room.nextVote({ key: 'reveal-' + n, players: ids, onPass: function () { next(); } });
side.appendChild(v.badge());                 // «Дальше с телефонов: 1 из 2» / “Next from phones: 1 of 2”
// the TV's own buttons: one -> a labelled «Next», several -> a choice; the winner is btn.click()-ed like OK
room.voteButtons([againBtn, menuBtn], { key: 'final' });   // badge: «С телефонов, нужно 2: Ещё партия 1 · В меню 0»
room.nextVote(null);                         // close it (do this before sending the next screen's views)
```
`opts`: `onPass(id, state)` (`id` = the winning option, `'next'` for one button), `onChange(state)`, `players` (ids,
default everyone online now), `key` (the same key while that vote is open returns it — safe to call on every redraw),
`text`, `options: [{id, text}]` (2–4), `alive()` (false → the vote ends; `voteButtons` uses «the buttons are still on
screen» and also ends the vote when one of them is clicked). `vote.state()` → `{open, votes, voters, need, total,
counts, lead}`; `vote.badge(id?)` a small pill (the whole line, or just «1 из 2» for one choice); `room.vote()` the open
vote or `null`. `onPass` waits while a tvkit dialog (the pause menu) is open.

How it rides on the protocol: opening patches the voters' current views with `{next, next_done: null, repeat: true,
locked: null, timer: null}` (so the hub accepts the press after the answer and after the timer); a press is an event
`{type: 'action', value: '_next'}` (or `'_next:<id>'`), swallowed by `party.js` — it never reaches `onEvent`; every
`room.send` to a voter while the vote is open carries the same fields. **Close the vote before sending the next
screen**, or that screen gets the button too.

### The host role (since 1.5.0)
For games where one player judges or reads out (Quiz Board: the host sees the answers and says right / wrong). Most
games do not need one: leave it out there. One role per room; `room.hostRole(opts)` again updates its options.

```js
var role = room.hostRole({
  host: TV.store.get('host', null),          // the host kept from last time (dropped if that player is gone)
  about: TV.L('Ведущий видит ответы и судит. Сам не играет.', 'The host sees the answers and judges. The host does not play.'),
  none: TV.L('Без ведущего — судит пульт', 'No host — the remote judges'),   // the TV badge with nobody hosting
  onChange: function (id, how) { TV.store.set('host', id); redraw(); }       // how: tv claim vote agree offer drop left
});
role.open();                       // in the lobby: the phones show the box under whatever the game sends them
lobbyLine.appendChild(role.badge());      // «★ Ведущий: Аня» / “★ Host: Anna”, with a request or an offer in progress
okOnHostButton = function () { role.dialog(); };   // tvkit dialog: one button per player + «Без ведущего»
role.close();                      // the game starts: no box, phone presses ignored; role.id() stays
```
Members: `id()`, `name()`, `online()`, `set(id | null)` (the TV decides: at once, clears any request), `open()`,
`close()`, `isOpen()`, `state()` → `{open, host, name, online, req: {by, name, votes, need, voters, yes, no} | null,
offer: {to, name, from: 'left' | 'host', left} | null}`, `text()` (the badge's text), `badge()`, `dialog({title, text,
noneLabel, onPick, onClose})`. Options also `onState(state)` (any change, e.g. a request).

Rules on the phones (all while the role is open):
- **Nobody hosts** → «Стать ведущим» / “Become the host” takes the role at once.
- **Someone hosts** → «Хочу быть ведущим» / “I want to be the host” is a request. The host's «Передать: Борис» hands
  over at once; «Оставить себе» is shown as a «no», and the others can still pass it: `Party.nextNeed(n)` of the n
  players online other than the one asking (the host included, as a «no» until they agree). Nobody to ask (the host
  offline, no one else) → at once.
- **The host hands over** («Передать роль» → a name) → that player is asked and becomes the host on «Да, буду вести».
  «Не вести» leaves the role empty (the TV / remote does the job).
- **The host leaves for good** (Leave, kicked) → the next player in join order who has not said no is asked; anyone
  can still take it with «Стать ведущим». With the role closed (a game on) it just becomes empty: `onChange(null, 'left')`.
  An offline host (a locked screen) stays the host; the badge and the phones say «нет связи» / “offline”.

What the host's phone shows *during* the game is the game's own business: send the host its own views (answers, judge
buttons that act at once — no vote) and leave the host out of `nextVote` players while they are online.

How it rides on the protocol: while open, every `room.send` to a player adds `{host: {v, id, name, on, about,
players: [{id, name}], req?, offer?}, repeat: true}`, and every change patches it into everyone's current view; a tap
is an event `{type: 'action', value: '_host:<act>[:<arg>]'}` (`claim`, `yes:<by>`, `keep:<by>`, `cancel`,
`give:<id>`, `accept`, `decline`, `drop`), swallowed by `party.js`.

### `Party.qr(text, sizePx [, opts])` → `<svg>` element
QR code generated locally (no network, no external service) with the embedded qrcode-generator. Includes the white quiet zone, so it can sit directly on a dark background. `opts`: `margin` (modules, default 4), `ecc` (`'L'|'M'|'Q'|'H'`, default `'M'`), `dark`, `light`.

### `Party.pack(name, fallbackData, cb [, opts])`
Loads a content pack. `cb(data, source)` is called **exactly once** with the first of:

1. `'hub'` — fresh from `GET /packs/<name>.json`, if it answers within 2.5 s;
2. `'cache'` — the last copy this TV stored in `localStorage` (`party:pack:<name>`);
3. `'bundled'` — `fallbackData` shipped with the game.

If the hub answers later than the timeout, the answer still refreshes the cache for the next start. The cache write is size-guarded (skipped above 1.5 M characters, and quota errors are swallowed). `opts`: `timeout` (ms), `version` (accept hub/cached data only if `data.version === version` — set it when the game depends on the pack's shape), `cache: false`.

**Games must be fully playable with only the bundled fallback.**

```js
Party.pack('countries', BUNDLED_COUNTRIES, function (data, source) {
  startGame(data.items);        // source: 'hub' | 'cache' | 'bundled'
}, { version: 1 });
```

### `Party.ink` — drawings (since 1.2.0)
A drawing is an array of strokes `{id, c, w, p}`: `c` = `'#rrggbb'` or `'E'` (eraser: paint it in the paper colour), `w` = width and `p` = points, both in units of 1/1000 of the canvas width (x 0..1000, y 0..1000/aspect); every coordinate is two base64url digits (`0-9A-Za-z-_`, values 0..1023), so one point is 4 characters.

| | |
|---|---|
| `Party.ink.decode(p)` / `encode(nums)` | `'0A0B…'` ↔ `[x0, y0, x1, y1, …]` |
| `Party.ink.apply(strokes, ops)` | apply the `ops` of one draw event to a stroke array in place; returns the touched stroke ids |
| `Party.ink.path(p)` | SVG path data `M x y L …` (a one-point stroke becomes a dot with round caps) |
| `Party.ink.svg(strokes, {paper, aspect, background})` | a whole drawing as an `<svg viewBox="0 0 1000 H">` |

A live renderer (one `<path>` per stroke, new points appended as `L` segments, no canvas loop) is ~40 lines — see `Sheet` in `risovalka/src/game.js`.

```js
var strokes = [], rev;                          // one player's drawing on the TV
room = Party.host({...}, {
  onDraw: function (p, ev) {
    if (rev === undefined ? ev.value.rev !== 1 : ev.value.rev !== rev + 1) {   // missed a batch (TV reload…)
      room.sketch(p.id, function (err, res) { if (!err && res.sketch) { strokes = res.sketch.strokes; rev = res.sketch.rev; redraw(); } });
      return;
    }
    Party.ink.apply(strokes, ev.value.ops); rev = ev.value.rev; redraw();
  },
  onEvent: function (p, ev) { if (ev.type === 'submit' && ev.value.strokes) { /* the finished drawing */ } }
});
```

### `Party.colors`
`{red, blue, green, yellow, purple, orange, pink, teal, gray}` → the hex colours the phone uses for coloured buttons, so the TV can paint matching answer tiles.

---

## 4. Views

Fields common to every view:

| Field | |
|---|---|
| `type` | required, one of the types below. An unknown type is shown as its `title` + `text`, so a newer game never blanks an older phone page. |
| `id` | optional string. Omitted → the hub generates one. Sending a view with the **same** `id` again updates it in place (answer and timer are kept); a different `id` is a new screen. |
| `header` | small text under the player name: game name, round |
| `score` | string or number shown as a pill at the top right |
| `timer` | `{seconds: N}` — countdown bar. When it runs out the phone locks («Время вышло») and the hub rejects events arriving more than 1 s late (`late`). Counted from the moment the hub **first** received a view with this `id` (`sent`, in the hub's clock; the phone converts with the `now` of each message, so a phone whose clock is off still counts right). Sending the same `id` again keeps `sent`: repeat the first `seconds` (not the seconds left now), or send a new `id` for a new countdown. N may be fractional. |
| `locked` | `true` — inputs disabled, the hub rejects events (`locked`). Unlock with `room.update(t, {locked: null})`. `lock_text` replaces «Подожди…». |
| `repeat` | `true` — the player may send any number of events from this view (default: one) |
| `reveal` | result shown after answering — see each view. Common: `reveal.result` (`'good'|'bad'|'neutral'`, overrides what the phone works out), `reveal.title`, `reveal.text`. |

`title` is a small coloured kicker, `text` the main prompt, in every input view.

Colour names: `red blue green yellow purple orange pink teal gray`.

### `lobby` — waiting
```json
{"type": "lobby", "header": "Квиз «Столицы»", "text": "Ждём остальных игроков"}
```
Shows the player's name, `title` (default «<имя>, ты в игре!») and `text` (default «Смотри на экран телевизора — скоро начнём»). This is also what a phone shows before the host has sent anything.

### `message` — title + text
```json
{"type": "message", "state": "good", "title": "Верно!", "text": "+150 очков\nТы на 1-м месте", "icon": "🏆"}
```
`state`: `neutral` (default) / `good` / `bad`. `icon`: optional emoji or 1–2 characters in the round badge (default ✓ for good, ✕ for bad). `text` may contain `\n`. No events.

### `choice` — 2..8 buttons, one answer
```json
{"type": "choice", "id": "q7", "header": "Вопрос 7 из 10", "score": "300 очк.",
 "text": "Столица страны Перу?",
 "options": [{"id": "lima", "text": "Лима", "color": "red"},
             {"id": "quito", "text": "Кито", "color": "blue"},
             "Богота", "Ла-Пас"],
 "timer": {"seconds": 20}}
```
`options`: strings or `{id, text, color}`. Event: `{type: "answer", value: <option id, or its index when no id>}`. `colors: "auto"` paints options without a colour from the palette in order blue, red, yellow, green, purple, orange, teal, pink. After the tap the phone locks and shows «Ответ принят».

Reveal: `room.update('all', {reveal: {correct: "lima"}})` — `correct` is an option value or an array of them. Each phone marks the right option and shows «Верно!» / «Неверно» / «Нет ответа» for its own answer. `reveal.text` adds a line («+100»).

### `buzzer` — one huge button
```json
{"type": "buzzer", "id": "b3", "title": "Своя игра", "text": "Жми, если знаешь ответ", "locked": true}
```
Event: `{type: "press", value: null}`; rank by `at`. Reacts on touch-down. `button` (default «Жми!»), `done_text` (default «Нажато!»), `lock_text` (default «Жди…»). Typical flow: send `locked: true` while the question is read, then `room.update('all', {locked: null})`.

### `text` — prompt + text input
```json
{"type": "text", "id": "t1", "title": "Вопрос 3", "text": "Назови любой город на букву «К»", "max": 30, "placeholder": "Город"}
```
Event: `{type: "submit", value: "<string>"}` (trimmed, at most `max` characters; default 60, cap 500). `button` (default «Отправить»).

`keys` (1.9.0): up to 10 buttons under the field that type into it at the caret — strings or `{text, insert}`
(`["." , ",", "!", "?", "—", {"text": "New paragraph", "insert": " ¶ "}]`); the field keeps the focus, so the phone's
keyboard stays open. `autocap: false` (1.9.0) switches the phone's automatic capital off (a word in the middle of a
sentence). `book: true` (1.9.0) shows `text` as a page of a book (a story so far). An older page shows neither.

Updates of the same `id` keep the field as it is (text, caret, focus, keyboard; since 1.9.0). `draft` (optional string, since 1.9.0): `text` views with the same `draft` share what was typed but not sent, across view ids; without it, a new `id` with the same `title` and `text` keeps it.

`repeat: true` + `clear: true` (since 1.2.0) — for guessing games: every answer is sent at once, the field empties and keeps the keyboard, answers already sent are listed under it as chips (newest first). Without `clear` a `repeat` text view behaves as before.

### `pocket` and `link` — secret words, a button to a page (since 1.9.0)
`text`, `choice` and `message` views accept `pocket: {title, words: [{text, done}]}` — the player's own secret words
in a dashed box under the prompt (a `done` word is struck through), and `message` / `choice` views `link: {url, text}`
— a button that opens `url` (http(s) or a path on the hub) in a new tab, e.g. a kept story. An older page shows
neither.

### Stories — `/story/<id>` (since 1.9.0, hub 1.5.0)
`room.story(story, cb)` keeps a JSON object on the hub; `GET /story/<id>` is a page (`phone/story.html`, no other
files, nothing from the internet) that reads `GET /api/stories/<id>` and draws the format **«story 1»**:
```json
{"v": 1, "app": "oneword", "lang": "en", "title": "The Penguin Who Flew", "genre": "Fairy tale", "at": 1798761600000,
 "authors": [{"name": "Anna", "color": "#e5484d"}, {"name": "Ben", "color": "#3b82f6"}],
 "paras": [[["Once upon a time there lived", -1], [" a", 0], [" penguin", 1], [",", 1]], [["One", 0], [" day", 1]]],
 "best": {"word": "penguin", "name": "Ben"}, "note": "Anna 3 · Ben 2"}
```
`paras`: paragraphs of pieces `[text with its leading space, author index or -1]` (`\n` inside a piece is a line
break); each piece is underlined in its author's colour (`#rrggbb` only), `-1` is the opening line. The page follows
the story's `lang` (else the phone's), shows the title, genre, date, authors, the best word and `note`, and has «Copy the
text» and, where the phone has it, «Share». Everything is drawn as text (no HTML from the story).

### `card` — a secret word for one player
```json
{"type": "card", "id": "w12", "header": "Шляпа · команда «Коты»", "score": "4 слова",
 "hint": "Объясни слово", "word": "Электричка", "sub": "без однокоренных",
 "actions": [{"id": "ok", "text": "Угадано", "color": "green"},
             {"id": "skip", "text": "Пропуск", "color": "gray"}],
 "timer": {"seconds": 40}}
```
Send it only to the explaining player. The word is auto-sized as large as fits; a warning strip «Не показывай экран!» is always shown (`warn` replaces the text). `actions`: 1..3 strings or `{id, text, color}`. Event: `{type: "action", value: <action id or index>}`. One action per card `id` — send the next word as a new view. With `repeat: true` the buttons stay active (e.g. a «+1» counter).

**Dice** (phone page of 1 January 2027; `party.js` and the hubs unchanged): `"dice": [1, 3, 5, 5, 6]` (1–12 values
1..6) draws pip dice (CSS, no fonts) in a felt tray in place of `word`; `"diceStar": true` draws the one as a red star
(a «paco»). A new `"roll"` key (any string; the page remembers the last one) plays the roll once: a leather cup
shakes (the phone vibrates where it can), lifts and the dice tumble out; a tap on the tray hides the dice under the
cup and the next tap shows them again (on the phone only, no event). `"diceTip"` is a short line at the bottom of the
tray («Tap to hide them under the cup»). The same `dice` / `diceStar` on a `hand` view draws small dice in place of
its `text` line, after `"diceText"` («Your dice:»). Keep `word` / `text`: an older page shows those. Used by Perudo.

### `order` — arrange a short list
```json
{"type": "order", "id": "o2", "text": "Расставь от раннего к позднему",
 "items": [{"id": "c", "text": "Полёт Гагарина"}, {"id": "a", "text": "Крещение Руси"},
           {"id": "d", "text": "Первый iPhone"}, {"id": "b", "text": "Отмена крепостного права"}]}
```
Up to 10 items, moved with up/down arrows. Shuffle them yourself — they are shown in the order sent. Event: `{type: "submit", value: ["a", "b", "c", "d"]}` (item ids, or indexes when no id). `button` (default «Готово»). Reveal: `{reveal: {correct: ["a","b","c","d"], text: "2 из 4 на месте"}}` marks each row ✓ or shows its right position.

### `number` — numeric keypad
```json
{"type": "number", "id": "n1", "text": "В каком году вышел фильм «Бриллиантовая рука»?", "min": 1900, "max": 2025, "unit": "г."}
```
Non-negative integers. Event: `{type: "submit", value: 1968}`. `min`/`max` are checked on the phone (the display shakes), `max_digits` (default: digits of `max`, else 6), `placeholder`, `unit`, `button` (default «ОК»). Reveal: `{reveal: {correct: 1968}}` shows «Правильный ответ: 1968»; for "closest wins" pass `reveal.result` per player.

### `scale` — a slider from 1 to 10 (phone page of 2 January 2027)
```json
{"type": "scale", "id": "s3", "title": "You're the hero", "text": "How much do you love horror films?",
 "min": 1, "max": 10, "value": 5, "lo": "not at all", "hi": "love them", "button": "Send", "timer": {"seconds": 30}}
```
A big number, a slider (drag it, or tap a value in the row of numbers under it) and the two ends labelled with `lo`
and `hi`. `min` / `max` (default 1 / 10, at most 20 values), `value` (the starting point; without it nothing is
chosen until the player touches the slider), `button` (default «Отправить» / “Send”). Event: `{type: "submit", value:
7}`. While a finger is on the slider an update of the view waits until it lifts (like a ship being dragged in
`grid`). Reveal: `{reveal: {correct: 7}}` marks the phone's own answer right or wrong. `party.js` and the hubs are
unchanged; an older page shows the view's `title` and `text` only. Used by «Насколько ты меня знаешь» (the «Шкала»
mode).

### `code` — a secret code and guesses at another one (phone page of 3 January 2027)
```json
{"type": "code", "id": "t3-5-0-p1", "mode": "guess", "kind": "digits", "len": 4, "alpha": "0123456789", "rep": false,
 "title": "Your turn", "text": "Crack the code: Ben · 4 digits.", "button": "Send", "repeat": true,
 "rows": [{"g": "0126", "b": 0, "c": 2}, {"g": "5089", "b": 1, "c": 1}], "pad": "3-k2x9q-0", "left": 96,
 "mine": {"code": "1479", "rows": [{"g": "0235", "b": 0, "c": 0}]}, "actions": [{"id": "give", "text": "Give up", "color": "gray"}],
 "timer": {"seconds": 60}}
```
Bulls and Cows on the phone: `len` slots (tap one to change that symbol) and a big keypad — `kind` `digits` (two rows
of five), `letters` (a ЙЦУКЕН / QWERTY keyboard when `alpha` is the Russian / English alphabet, else rows of 9) or
`colors` (round pegs: `colors` — a `#rrggbb` per symbol of `alpha` — and `marks`, a shape on each peg, so the colours
need not be told apart); ⌫ and the main button (`button`). `rep: false` — a symbol may not repeat (the phone refuses
it at the key, with the reason). Mode **`set`**: the player's secret — the main button sends `{type: "action", value:
"s:<code>"}`, «Случайный» / “Random” sends `"rand"` and the game answers with `fill: {n, code}` (a new `n` fills the
slots); **`guess`**: `"g:<code>"` (a code that is in `rows` already is refused on the phone); **`show`**: no keypad.
Before sending the phone checks the length and the repeats and says why (`labels.len`, `labels.rep`,
`labels.again`); a refusal of the game (say, a word not in its list) comes back as the same view with `flash: {n,
text}` — shown under the slots, the code typed kept. Under it: `actions` (up to 3), `left` («Подходит кодов: N» /
“Codes that still fit: N”), `open` (at the end: the code cracked, after `target`), the history `rows` (`{g, b, c, who,
skip}`, newest first, with the bulls as a lit lamp and the cows as a ring), the **notepad** when `pad` is given (the
alphabet; a tap cycles a symbol: not in the code → in the code → in place 1 … `len` → nothing; the marks show on the
keypad too and are kept in the phone's `localStorage` under `pad`, so they last across views and a reload) and `mine:
{code, rows}` (the player's own code, hidden until «Показать» / “Show”, and the guesses at it). `warn` is the secret
strip, `labels` (`bulls`, `cows`, `history`, `theirs`, `pad`, `padHelp`, `clear`, `left`, `mine`, `show`, `hide`,
`rand`, `len`, `rep`, `again`, `skip`, `none`) the texts in the game's language. The code being typed lives on the phone
per view id; while a finger is down on a key or a button of the view an update waits until it lifts (and 350 ms more,
for the click). Send it with `repeat: true`. `party.js` and the hubs are unchanged; an older page shows the view's
`title` and `text`. Used by «Быки и коровы» / Bulls and Cows.

### `draw` — finger drawing (since 1.2.0)
```json
{"type": "draw", "id": "d4", "header": "Ход 3 из 8", "title": "Нарисуй", "word": "Снеговик",
 "text": "Без букв и цифр — только рисунок", "timer": {"seconds": 80}, "paper": "#fffaf0"}
```
A square canvas as wide as the phone, 8 colours, 3 brush sizes, eraser, undo, clear (asks for a second tap) and «Готово». `word` is shown above the canvas with an eye mark (only this phone sees it); `title` is its kicker (default «Нарисуй»), `text` a small line under it. Options: `palette` (up to 8 `#rrggbb`, default black, red, orange, yellow, green, blue, purple, brown), `sizes` (up to 3 widths in 1/1000 of the width, default `[6, 14, 32]`; the eraser is twice the size, at least 24), `paper` (default `#ffffff`), `aspect` (width/height, 1..2, default 1), `max_points` (default 6000, cap 12000 — the phone stops at it with «Холст заполнен»), `button` (label, or `false` to hide «Готово» — e.g. when the TV ends the round), `done_text` (default «Рисунок отправлен»), `locked`, `lock_text`, `reveal` as usual.

Events:
- `draw` — live, about every 150 ms while drawing, one request in flight per phone: `value = {ops: […], rev}`. Ops in order: `["n", id, colour, width, points]` new stroke, `["a", id, points]` more points, `["u", id]` undo, `["x"]` clear. The hub validates and applies each batch to the drawing it keeps for the view (all or nothing: 400 `bad_draw`, 413 `too_large`), numbers it (`rev` 1, 2, 3… per view) and relays it to the host as a `draw` message (`onDraw`). Draw ops are always accepted repeatedly (no `repeat` needed) until the player submits.
- `submit` — «Готово», or automatically when the `timer` runs out (with something drawn or not). The host gets the **whole** drawing: `value = {strokes: [{id, c, w, p}…], points, rev, aspect}`; the hub keeps `{strokes: <count>, points}` as the player's answer. After it, draw ops are refused (409 `locked`).
- For draw views the `timer` grace is 3 s instead of 1 s, so the last batch and the automatic submit still count.

The canvas survives view updates (`room.update` mid-stroke keeps the stroke). A reloaded phone gets its drawing back from the hub (the player `hello` carries `sketch`); a reloaded TV asks `room.sketch(id)`. Drawings are saved in the state file (at most every 5 s), so a hub restart keeps them.

### `drawing` — show a finished drawing (since 1.2.0)
`message`, `text` and `choice` views accept `drawing: {strokes, paper, aspect}` (strokes as above, e.g. straight from a `submit` event) and show it as a picture — above the input in `text` / `choice`, instead of the badge in `message`. It has its own size cap (96 KB) on top of the 16 KB of the rest of the view.
```json
{"type": "text", "id": "s2", "title": "Что здесь нарисовано?", "max": 60, "drawing": {"strokes": [...], "paper": "#fffaf0"}}
```

### `hand` — a hand of cards (since 1.6.0)
```json
{"type": "hand", "id": "h7", "header": "Раунд 2", "title": "Твой ход", "text": "Выбери карту и открой её",
 "repeat": true, "skin": "dossier", "start": "health",
 "cards": [{"id": "prof", "kicker": "Профессия", "title": "Хирург", "text": "стаж 12 лет", "badge": "открыта", "state": "open", "short": "Проф"},
           {"id": "health", "kicker": "Здоровье", "title": "Астма", "text": "40%", "badge": "скрыта", "state": "hot",
            "actions": [{"id": "reveal", "text": "Открыть эту карту", "color": "green"}]}],
 "actions": [{"id": "done", "text": "Закончить речь", "color": "blue"}],
 "tip": "Совет: фобию лучше не открывать в первом раунде"}
```
The cards sit in a row the player swipes (scroll snap), with a row of small tabs (`short`, else the number) to jump to
a card. Each card: `kicker` (small caps line), `title` (big), `text`, `note` (small, grey), `badge` (a pill at the top
right), `state` (`hidden` default, `open`, `hot` — highlighted, `used` — dimmed) and up to 3 `actions` (`off: true`
shows a button disabled). `actions` under the hand: up to 4. Events: `{type: "action", value: "<card id>:<action id>"}`
for a card button, `{type: "action", value: "<action id>"}` for a button under the hand. Send it with `repeat: true`
when the player may press several buttons on the same screen (the buttons are disabled only while a press is being
sent). The card the player looked at last is kept across updates of the same view; `start` (a card id) jumps to that
card when it changes. `warn` replaces the «Не показывай экран!» strip (`false` hides it), `tip` is a hint under the
hand («Совет: …» — the part before the colon is coloured). `skin`: `dossier` (stamped metal and paper), `tablet`
(terracotta with black bands) or `memo` (a sticky note); without it the page's own look. Limit: 20 cards.

### `grid` — a board of cells (since 1.7.0)
```json
{"type": "grid", "id": "t12", "mode": "target", "title": "Your turn", "text": "Sea of Ben · ships afloat: 9",
 "size": 10, "cols": ["A","B","C","D","E","F","G","H","I","J"], "cells": "....o.....x.........#*...",
 "last": 10, "button": "Fire!",
 "mini": {"title": "Your fleet", "cells": "SSSS..o...", "own": true, "last": 6}}
```
A square board, `size` × `size` (5–10, default 10), with `cols` / `rows` as labels (default A… and 1…). `cells` has one
character per cell, row by row: `.` water or unknown, `o` a miss, `*` marked water, `x` a hit, `#` a sunk ship, `S` a
ship. Groups of `#` are outlined; with `own: true` groups of `S` `x` `#` are (the player's own fleet). `last` rings a
cell, `mark` makes one pop in. `mini: {title, cells, own, last, mark}` is a small second board under the big one.
`pill: {text, kind: 'miss'|'hit'|'sunk'}` is a coloured tag before `text`; `note` a small grey line; `warn` a secret
strip at the top.

`mode`:
- `show` (default) — just the boards; `actions` (up to 2 buttons) send `{type: "action", value: "<action id>"}`.
- `target` — tap a `.` cell to aim at it (a crosshair), tap it again or the big button (`button`, default «Огонь!» /
  “Fire!”, with the cell's name) to send `{type: "action", value: "fire:<index>"}` (index = row × size + column).
  Other cells say «already fired there». One shot per view: send the next one as a new view.
- `place` — the player arranges a fleet locally: `fleet` (ship lengths, default `[4,3,3,2,2,2,1,1,1,1]`), `gap`
  (default `true`: ships may not touch, not even at a corner), `layout` (a fleet to start from). The ships still to
  place are chips under the board (one per length); tap a cell to put the selected one there (it is moved inside
  the board), tap a ship to select it, tap it again to turn it, drag it with a finger (a green or red ghost shows
  where it would go); «Rotate», «Random», «Remove» / «Clear» and the main button (`button`, default «Готов!» /
  “Ready!”, enabled when every ship is placed legally). It sends `{type: "submit", value: "00h4,05h3,20v3,…"}` —
  per ship its row and column digits, `h` or `v`, its length. The layout is kept in the phone's `localStorage` per
  view, so a reload keeps it; the host should still check it. `labels: {rotate, random, remove, clear}` rename the
  tool buttons.

**Pictures** (phone page of 1 January 2027; `party.js` and the hubs unchanged): `"art": {"key": "bs-1.1.0", "sheet":
"data:image/svg+xml,…", "size": [400, 400], "ship": {"1": [x, y, w, h], …, "4": […]}, "x": […], "o": […], "k": […]}`
— one image (a `data:image/svg+xml|png|jpeg|webp` URI, under 15 000 characters) and where its pieces are: a ship `n`
cells long drawn across with the bow to the right, the mark of a hit, a miss and a sunk cell. `"ships": ["00h4",
"52v3s", …]` (row, column, `h`/`v`, length, `s` if sunk) says where to draw ships on the big board, `mini.ships` on
the small one; a placing phone draws its own ships (and the chips under the board as small ships). A ship is one
picture over its cells, turned for `v`, rocking gently (a sunk one darkened, still); those cells turn transparent and
hit / miss / sunk cells get their pieces (the flame flickers); the water gets moving light. The page keeps each set
by `key` (memory and `localStorage`), so later views may send just `"art": "bs-1.1.0"`. Without `art`, with an
unknown key or a sheet that isn't such a URI the board is drawn as before; an older page ignores both fields. Used by
Battleship.

**Skin «ttt»** (phone page of 2 January 2027; `party.js` and the hubs unchanged): `"skin": "ttt"` draws ultimate
tic-tac-toe — `size` 9 as 3 × 3 small boards on squared paper, or `size` 3 as one board. `cells` as usual, row by row
over the whole grid: `x` / `o` the marks (blue cross, red nought), `.` a cell that may be played, `*` another empty
cell; the small boards that have a `.` cell are lit with a highlighter. `won` (9 characters, a small board each: `.`
open, `x` / `o` won — covered by a big mark, `-` drawn — hatched), `wline` (the small boards of the winning line,
outlined), `me` (`x` | `o`: the aimed cell shows the player's mark faintly), `hint: false` (no dots on the playable
cells), `dest` (81 characters: for each `.` cell the board it sends the other player to, `0`–`8`, or `f` for a free
move — shown as a dashed frame and `labels.send` / `labels.free` when that cell is aimed at), `labels` (`taken`,
`full`: the toasts for a cell that can't be played; `aim`: the note before aiming), `last` (a pencil ring). Mode
`target`: tap a `.` cell to aim, tap it again or the button (`button`, no cell name) → `{type: "action", value:
"fire:<index>"}`; `actions` (up to 2) are shown in `target` mode too. An older page draws the same view as a plain
board of `size` 9 (`size` 3 falls back to 10 there).

Infinite tic-tac-toe (phone page of 2 January 2027, later the same day): `fade` (cell indexes whose mark vanishes with
this player's move: faded, in a blinking dashed frame), `fade2` (the other side's next ones: a little faded), `gone`
(`[[index, "x" | "o"], …]`: marks that vanished with the last move, faded out where they were). Used by Ultimate
Tic-Tac-Toe.

**Skin «balda»** (phone page of 2 January 2027, the evening; `party.js` and the hubs unchanged) — the word game Balda: wooden
letter tiles on green baize. `size` 4–8; `cells` row by row: a letter (lower case), `.` an empty square next to a
letter (a new letter may go there), `*` another empty square. `alpha` — the letters of the on-screen keyboard (default
the Russian alphabet); `start` — the row of the starting word (darker tiles); `me` — the player's colour (the traced
word); `last: {c, path, w, color}` — the last move, ringed; `hint: {c, l, path, w}` — a word shown dashed; `flash: {n,
text}` — why the word sent last was refused (shown under the board until the player changes the word; a new `n` shows
it again); `labels` (`pick`, `letter`, `trace`, `far`, `first`, `adj`, `twice`, `empty`, `nonew`, `short`, `reset`,
`change`, `pts`, `last`) — the texts in the game's language. Mode **`word`**: tap a `.` square, pick the letter on the
keyboard, then slide a finger over the letters of the word (or tap them in turn; a tap on the last one takes it back)
and press the button (`button`, default «Готово» / “Done”) → `{type: "action", value: "w:<square>:<letter>:<i.j.k…>"}`.
The phone refuses on the spot, with the reason, a square far from the letters, a jump, a square twice, a path
through an empty square, a word that misses the new letter; the dictionary is the game's (send the view again under
the same `id` with a new `flash`: the square, the letter and the path stay). «Сброс» / “Reset” clears the word, a
second one the new letter. `actions` (up to 3) under it; with `repeat: true`. While a finger slides over the board, or
is down on a key or a button, an update of the view waits until it lifts (as for a ship being dragged). Mode `show`:
the board only (`actions` under it). An older page draws a plain board and the view's `title` and `text`. Used by
«Балда» / Balda.

### `aim` — a crosshair on the TV (since 1.8.0)
```json
{"type": "aim", "id": "r2", "repeat": true, "title": "Round 2 · Clay", "text": "Gold ×5 · don't hit the pigeons",
 "color": "#e5484d", "aspect": 1.7778, "clip": 6, "reload_ms": 900, "fire_ms": 150, "button": "Fire!",
 "score": "1 250", "note": "Combo ×3", "flash": {"n": 14, "kind": "hit", "text": "+300"}}
```
The phone keeps a crosshair on a field `x` 0..1000, `y` 0..1000/`aspect` (default 16/9) and moves it with
- **the touch pad** (always there): drag a finger — relative movement with acceleration (a slow stroke is precise, a
  fast one crosses the screen); a tap on the pad, or a second finger, shoots;
- **the gyroscope**: turning the phone left / right and tilting it up / down moves the crosshair (the turn rate about
  the vertical axis and the screen's horizontal axis, so it works held flat like a remote or upright like a camera,
  with a One Euro filter and a small dead zone). First «Point the phone at the middle of the TV» + «Done»; the
  «Centre» button re-centres at any time. A tap anywhere on the pad shoots.

Which one: the player's last choice (kept on the phone), else the gyro when the phone gives one, else the pad; the
switch is always at the top (`mode: 'pad'` in the view forces the pad). **Browsers give motion sensors to https
pages only** — over the LAN hub's plain http the gyro is crossed out and the pad is used (the cloud hub is https); on
iOS 13+ a «Turn on the gyro» button asks for the permission (only a tap may ask). A speed button (3 steps) is kept
on the phone too.

`clip` (1..12, default none = unlimited) shows the rounds; an empty clip turns the trigger into «Reload», the «Reload»
button or a shake of the phone (when the sensors work) reloads in `reload_ms`. `fire_ms` is the least time between
two shots. `safe: true` is the safety catch: the crosshair moves, the trigger says `safe_text` (default «Приготовься…» /
“Get ready…”) and shoots nothing — for a countdown before a round. `flash: {n, kind: 'hit' | 'gold' | 'bad' | 'miss',
text}` pops `text` over the pad (and buzzes) each time `n` changes — send it after each shot. `actions` (up to 2
`{id, text, color}`) are small buttons under the trigger that send `{type: "action", value: "<id>"}`. `note` is a line under the pad, `score` / `timer` /
`locked` / `lock_text` as in any view. Updates of the same view never interrupt a drag.

Events (send the view with `repeat: true`):
- `aim` — `{x, y, n}` (integers; `n` counts up) whenever the crosshair moved, at most `rate` a second (default 30,
  5–60; 20 on the cloud's WebSocket), one request in flight. Relayed at once, never stored (see §5).
- `action` `"fire:<x>,<y>"` — a shot at the crosshair (shots are queued and sent in order); `"reload"`;
  `"mode:pad"` / `"mode:gyro"` — the phone's mode (once per view and on every change).

### `map` — a pin on a world map (phone page 1.10)

```json
{"type": "map", "id": "g1q0", "title": "Capital", "text": "Vienna", "map": {"window": [789, 135, 1228, 447], "set": null},
 "button": "Here", "timer": {"seconds": 30}}
```

A world map the player drags, pinches (or «+» / «−») and taps to put a pin, then hands it in with `button`. The event is
`answer` with the value `"pin:x,y"` — map units of `phone/map-world.js` (the Miller projection of the game «Гео»,
2000 × 1002; the game has `GeoPlaces.project / unproject`). `map.window` is the part of the map shown first (and the
limit of panning), `map.set` `"ru"` / `"us"` also draws the borders of Russia's regions / the US states. After the
answer the view is locked; `reveal: {target: [x, y], text, result: "good" | "neutral" | "bad"}` draws the right place
and a line from the pin. The code is in `phone/map.js` and the map in `phone/map-world.js` (84 KB, generated by
`geo/tools/build_places.js`), both loaded by the phone page only when the first `map` view comes; every hub serves the
phone folder as it is, so no hub changes. A phone page older than 1.10 shows the view's `title` and `text`.

### `next` — the «Next» button under any view (since 1.4.0)
Set by `room.nextVote` (see §3), not by hand: `next: {v, votes, need, text?, options?: [{id, text, votes}]}` and
`next_done: true | <option id>` for a player who has pressed. The phone shows, under the view, one big «Дальше» /
“Next” button (or `text`) with «Дальше: 1 из 2» under it — after the press «Ждём остальных» / “Waiting for the others”
— or, with `options`, one button per choice with its count, the chosen one marked (a tap on another changes the vote).
While `next` is there the view's own inputs are disabled; its result banner and marks stay.

### `host` — the host box under a view (since 1.5.0)
Set by `room.hostRole` (see §3), not by hand. The phone shows, under the view, who hosts and what this player can do
(take the role, ask for it, agree to someone's request, hand it over, answer an offer). The view's own inputs are
not affected.

### Events as the host receives them
```json
{"player": "p3fa94c1e", "view_id": "q7", "type": "answer", "value": "lima", "at": 1797685214914, "ms": 3412}
```
`at` — hub clock, milliseconds since the epoch, strictly ordered with arrival. `ms` — milliseconds since the hub received the view (handy for speed bonuses).

---

## 5. Wire protocol

Only needed to write a client other than `party.js` / the phone page. All responses are JSON with `Access-Control-Allow-Origin: *`; `OPTIONS` is answered for preflight. POST bodies are JSON **whatever the Content-Type** — both clients send `text/plain`, which makes the request a CORS "simple request" with no preflight. Errors: HTTP status + `{"ok": false, "error": "<code>", "message": "<русский текст>"}`.

| Method & path | Auth | Body → Response |
|---|---|---|
| `GET /health` | – | → `{ok, name: "party-hub", version, boot, uptime, rooms, players, packs: [names], langs: ["en","ru"], now}` (`langs` since 1.3.0) |
| `GET /` | – | the phone page (`/?r=CODE` prefills the code, `&l=en\|ru` its language until the room says) |
| `GET /party.js` | – | the TV library |
| `POST /perf` | – | a frame-time record of a TV page (`kit/gfx.js`): `{game, sid, version, platform, ua, screen, mode, level, start, changes, scenes: {name: {frames, secs, fps, p50, p90, p99, worst}}, frames, uptime}` → `{ok, n}`. One record per page session (`sid`: a new post replaces it), the last 40 kept; 400 `bad_perf` without `game`, 413 over 16 KB. Nothing personal. The Python and C# hubs keep them in memory, the LG service hub also in `<data dir>/perf.json`. |
| `GET /perf[?game=G]` | – | → `{ok, records: [... , received (ms)]}`, oldest first. On an LG TV: `curl http://TV:8818/perf` (the game's hub port). |
| `POST /api/rooms` | – | `{game, title, lang}` → `{ok, code, token, room: {code, game, title, lang}, boot, now}`. `lang`: `"en"`\|`"ru"` (1.3.0; missing/unknown → `"ru"`, as for 1.2 clients); default title «Игра» / “Game”. |
| `GET /api/rooms/CODE` | – | → `{ok, room, players: <count>, host_online}`; 404 `no_room` |
| `GET /api/rooms/CODE/host?token=T[&lang=L]` | host | → `{ok, room, players: [...], boot, now}`; 403 / 404. Used to resume and to tell "hub down" from "room gone". A valid `lang` switches the room's language (1.3.0). |
| `GET /api/rooms/CODE/host/stream?token=T[&since=N&boot=B&lang=L]` | host | SSE stream for the host; `lang` as above |
| `POST /api/rooms/CODE/send` | host | `{token, to, view}` or `{token, to, patch}` → `{ok, at, view_id, delivered: [ids]}`. `to`: id, array of ids, `"all"`. |
| `POST /api/rooms/CODE/kick` | host | `{token, player}` → `{ok}` |
| `POST /api/rooms/CODE/close` | host | `{token}` → `{ok}` |
| `POST /api/rooms/CODE/join` | – / player | `{name}` → `{ok, id, key, name, rejoined: false, room, now}`. With `{id, key}` of an existing player → same player back (`rejoined: true`). With `{id, key, rejoin: true}` and no such player → 410 `gone` instead of creating one. Errors: 400 `bad_name`, 409 `full`. A taken name gets a suffix («Аня 2»). |
| `GET /api/rooms/CODE/stream?id=P&key=K` | player | SSE stream for the phone |
| `GET /api/rooms/CODE/sketch?token=T&player=P` | host | → `{ok, player, sketch: {view_id, strokes, rev, points} \| null, view_id, done}` — the drawing of the player's latest draw view (1.2.0) |
| `POST /api/rooms/CODE/event` | player | `{id, key, view_id, type, value, cid}` → `{ok, at, done}` (`draw`: `{ok, at, rev, done: null}`; `aim`: `{ok, at}`). `type`: `answer|press|submit|action`, `draw` on a draw view only and `aim` on an aim view only (else 400 `bad_type`). `aim` (hub 1.4.0): `value` `{x, y, …}` with x, y numbers (else 400 `bad_aim`), at most 256 bytes; checked for `stale` / `locked`, then relayed and forgotten — no `done`, no `cid`, no timer check, no log. `cid`: optional client-generated id; a retry with the same `cid` is not relayed twice. Errors: 409 `stale` / `locked` / `late`, 413 `too_large`, 410 `gone`, 403. A second event on a non-`repeat` view → `{ok, duplicate: true, done}` and nothing is relayed. |
| `POST /api/rooms/CODE/leave` | player | `{id, key}` → `{ok}`; the player is removed |
| `POST /api/rooms/CODE/story` | host | `{token, story, id?}` → `{ok, id, path: "/story/<id>"}` (hub 1.5.0). `story`: a JSON object, at most 24 KB (else 400 `bad_story` / 413 `too_large`); `id` of a story this room kept before replaces it. At most 30 stories per room (429 `too_many`); the hub keeps the last 100 for 90 days — they outlive the room. |
| `GET /api/stories/ID` | – | → `{ok, id, at, story}`; 404 `no_story` (unknown, malformed or expired) |
| `GET /story/ID` | – | the page that shows it (`phone/story.html`) |

Host actions require the host token; player actions require that player's own key. Ids alone authorise nothing. Tokens are compared in constant time.

**SSE streams.** `Content-Type: text/event-stream`; each message is one `data: <json>` line with a `t` field; a `{"t":"ping","now":…}` message preceded by a `: keep-alive` comment is sent every 10 s of silence. Clients treat 25 s of silence as a dead stream. A closed socket is noticed by the hub within about 1 s.

Host stream messages:

```
{"t":"hello","room":{…},"boot":"9f1c2a7e","seq":12,"players":[{"id","name","online","view_id","done"}],"now":…}
{"t":"join","player":{…}}        {"t":"rejoin","player":{…}}
{"t":"leave","player":{…}}       (+ "gone": true when the player left for good)
{"t":"event","seq":13,"event":{"player","view_id","type","value","at","ms"}}     (also carries an SSE `id:` line)
{"t":"draw","event":{"player","view_id","type":"draw","value":{"ops","rev"},"at","ms"}}   live strokes (1.2.0): no seq, not replayed
{"t":"aim","event":{"player","view_id","type":"aim","value":{"x","y","n"},"at"}}         a crosshair position (hub 1.4.0): no seq, not replayed
{"t":"replaced"}                 another host connection took over this room
{"t":"closed","reason":"closed"|"expired"}
```
`since=N&boot=B` on reconnect: the hub replays logged events with `seq > N` (last 500 per room are kept). If `boot` differs — the hub was restarted — it replays everything logged since the restart.

Player stream messages:

```
{"t":"hello","player":{"id","name"},"room":{…},"view":{…}|null,"done":{…}|null,"host_online":true,"boot":…,"now":…}
                                 (+ "sketch":{view_id,strokes,rev,points} when the current view is a draw view with something drawn)
{"t":"view","view":{…},"done":{…}|null,"now":…}
{"t":"host","online":false}      the TV went away / came back ("online":true also carries "room":{…} since 1.3.0,
                                 so a TV that came back in another language switches the phone's language)
{"t":"kicked"}  {"t":"closed","reason":…}  {"t":"replaced"}   (opened in another tab)
```
`view` carries two hub-added fields: `id` and `sent` (hub time the view was first received; timers count from it). `done` is `{view_id, type, value, at}` when this player already answered the current view — the phone uses it to restore the locked state after a reload. `now` lets the phone compute its clock offset.

**Presence rules.** `join` is reported when a player's stream opens for the first time (a `POST join` that never opens a stream is invisible to the host, though it does occupy one of the 30 places). `leave` when their only stream closes; `rejoin` when a stream opens again. A page reload that reconnects in under about a second replaces the old stream directly and produces no `leave`/`rejoin` at all.

---

## 6. Content packs

### For game authors
`GET http://<hub>/packs/<name>.json` — or simply `Party.pack(name, fallback, cb)`.

| Endpoint | |
|---|---|
| `GET /packs` | index: `{ok, now, building, queued, packs: [{name, description, status, available, url, ttl_hours, built_at, age_hours, next_build_at, count, bytes, build_seconds, last_attempt, last_error, problems, etag}], load_errors: {file: reason}}` |
| `GET /packs/<name>.json` | the cached pack exactly as `build()` returned it. `ETag` + `If-None-Match` → 304; gzip when accepted; `X-Pack-Built-At` (unix seconds). 404 `not_built` (known pack, no successful build yet — the message includes the last error) or 404 `no_pack`. |
| `POST /packs/<name>/rebuild` | queue a rebuild → 202 `{ok, queued}`. At most once per 60 s per pack (429 + `Retry-After`). No auth: LAN tool. |

`status`: `ok`, `building`, `expired` (older than its TTL, rebuild pending), `stale` (the last build failed; the previous good copy is being served), `missing` (never built), `error` (never built and the last attempt failed), `orphan` (cache exists, the `.py` is gone).

### For pack authors: the contract
A pack is one Python file in `packs/` (names starting with `_` are ignored). It is discovered automatically — at startup and every 30 s after — and that is the only step.

```python
NAME = "countries"          # required. URL slug: /packs/countries.json  (a-z 0-9 _ -, max 40)
TTL_HOURS = 24 * 7          # rebuild at most this often (default 24)
DESCRIPTION = "Страны мира" # optional, shown in GET /packs
MAX_PROBLEMS = 10           # optional, default 0: how many validate() problems are tolerated

def build(ctx):             # required. Return anything JSON-serialisable,
    rows = ctx.sparql("SELECT ?country ?countryLabel WHERE { … }")
    return {"version": 1, "items": [...]}    # normally this shape

def validate(data):         # optional. Return a list of human-readable problems.
    return ["no capital: Франция (FR)"]
```

`ctx` — so that a pack never contains HTTP code:

| Helper | Returns |
|---|---|
| `ctx.sparql(query)` | list of row dicts from the Wikidata Query Service. Values are flattened: numbers → `int`/`float`, booleans → `bool`, a Wikidata entity URI → its id (`"Q159"`), everything else a string. Unbound `OPTIONAL` variables are absent from the row. No prefix declarations are needed (`wd:`, `wdt:`, `wikibase:`, `bd:` … are predefined by the service). |
| `ctx.wiki_api(lang, params)` | parsed JSON of the MediaWiki Action API at `<lang>.wikipedia.org/w/api.php`. `format=json&formatversion=2` are added unless you override them. |
| `ctx.commons_api(params)` | same for `commons.wikimedia.org` |
| `ctx.get_json(url, params=None, headers=None)` | parsed JSON from any URL |
| `ctx.log(msg)` | a line in the hub log, prefixed with the pack name |
| `ctx.previous` | the last good data of this pack, or `None` (for incremental builds) |
| `ctx.name` | the pack name |

Every helper sends the configured `User-Agent`, times out (60 s), keeps at least 1 s between two requests to the same host, and retries up to 4 times with exponential backoff on 429, 5xx, network errors and malformed JSON, honouring `Retry-After`. Other 4xx responses fail at once with the server's message (a SPARQL syntax error is a 400). One build may spend at most 15 minutes on the network.

Rules the hub enforces:

- Builds run one at a time in a background thread: at startup for packs with no cached copy or an expired one, then whenever a pack's TTL runs out.
- The result is written atomically to `data/<name>.json`, with metadata in `data/<name>.meta.json`.
- **A failed build never replaces a good copy.** Failure = an exception in `build()`, a result that is not JSON-serialisable or exceeds 20 MB, a network failure after retries, or more `validate()` problems than `MAX_PROBLEMS`. The reason and the problems are shown in `GET /packs`. After a failure the hub waits 5 minutes before retrying that pack, doubling up to 6 hours; editing the file or `POST …/rebuild` retries at once.
- The hub starts and serves cached packs with no internet at all.
- `version` is yours: bump it when the shape of the items changes, and have games pass `{version: N}` to `Party.pack` so an old cached copy is not fed to a new game.
- Keep packs small enough for a TV: only the fields the game uses. Under roughly 1 MB they are also cached in the TV's `localStorage`.

Test a pack without running the server:

```
$ python3 server.py --build-pack countries --out /tmp/countries.json
Building pack 'countries' (TTL 168 h) ...
  [pack countries] 203 rows from Wikidata
OK: 195 items, 41230 bytes, 3.1 s, 1 request(s)
version: 1
  {"id": "Q889", "iso": "AF", "name": "Афганистан", "capital": "Кабул", ...}
  ...
validation: no problems
written to /tmp/countries.json
```
(illustrative output). Exit code 0 = usable, 1 = build or validation failed, 2 = no such pack.

`packs/example_countries.py` is the worked example: countries with Russian name, capital, population, area, ISO code and flag image URL from Wikidata, with merging of duplicate rows and a `validate()`.

> The example's SPARQL query was written from knowledge of the Wikidata model and **has not been executed against the real service** — the machine it was developed on cannot reach Wikimedia hosts. Run `python3 server.py --build-pack countries` on the home server once and check the summary before relying on it.

---

## 7. What happens when things break

| Situation | Phones | TV host | Lost |
|---|---|---|---|
| Phone reloads / closes and reopens the page | rejoins as the same player with the current view and its answer state; no form | `onLeave` + `onRejoin` (nothing at all if back within ~1 s) | text typed but not submitted, the arrangement of an unsubmitted `order`, the last ≤ 150 ms of a drawing (the rest comes back from the hub) |
| Phone loses Wi-Fi or the screen locks | banner «Нет связи — переподключаемся…», retries every 0.3–3 s and when the page becomes visible; a tap made meanwhile is sent when the link returns | `onLeave`, later `onRejoin`; views sent meanwhile are delivered on return | nothing, unless the view changed before the tap could be sent (then the tap is dropped as stale) |
| TV page reloads | banner «Телевизор не на связи — ждём…» | resumes the same room (`resumed: true`), gets the player list | the game's in-memory state unless the game stores it; events that arrived while no host page existed |
| Hub restarts (crash, reboot), state file present | reconnecting banner, then back in the same room with the same view | `reconnecting` → `offline` after ~10 s → `connected`; same code, same players; queued sends are delivered; answers accepted after the restart are replayed | changes made in the last ~1 s before a hard kill (state is written at most once a second); the list of already-relayed events (a host that was mid-reconnect at that moment may miss them) |
| Hub restarts without state (`--no-state`, or the file was deleted) | «Игра завершена» and the join screen | `onError('room_lost')`, a new room with a new code | the room: players must join again with the new code |
| Hub unreachable at game start | – | `Party.available` → false; `onError('unreachable')`, status `offline`, keeps retrying | – |

---

## 8. Tests

```
cd tests && npm install          # dev-only: jsqr + pngjs, to decode the QR screenshot
python3 tests/e2e.py             # relay: TV page from file:// + 3 emulated phones + 20 simulated players; [11] languages (169 checks)
python3 tests/packs_test.py      # content packs against a local fake SPARQL/MediaWiki endpoint
python3 tests/pack_client_test.py  # Party.pack / Party.available in a browser
python3 tests/draw_test.py       # the draw view: touch strokes, batching, limits, reloads, drawing field (62 checks)
python3 tests/aim_test.py        # aim events on the wire, the aim view: pad, rate, latency, shots, clip, gyro (89 checks)
python3 tests/story_test.py      # stories (hub 1.5.0): wire, a hub restart, room.story(), the page; keys / pocket / link (54 checks)
```
`e2e.py` and `draw_test.py` also run against the C# hub of the TV shell: `cd shell/test && dotnet build -c Release`, then
`PARTY_SERVER_CMD="dotnet <repo>/shell/test/bin/Release/net8.0/HubTest.dll {port} <repo>/party {state}" python3 tests/e2e.py`.
They need Python `playwright` with Chromium. Each starts its own hub on ports 8791–8795 with temporary state; `PARTY_TEST_PORT=…` moves the hub of any of them (and `PARTY_TEST_FAKE_PORT=auto` the fake Wikidata of `packs_test.py`) so they can run beside other hubs.

## 9. Licences

`party.js` embeds, unmodified, *QR Code Generator for JavaScript* © 2009 Kazuhiko Arase (qrcode-generator 2.0.4), MIT licence; its header is kept in `party.js` and `vendor/qrcode.js`. "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.
