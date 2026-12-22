# Common brief for every TV game in this folder

You are building ONE game of a family of games for a Samsung Smart TV (Tizen 10, 65" OLED, 1920x1080 logical viewport, Chromium-based web runtime), played from the sofa with the TV remote and, where it makes sense, with phones as controllers. The owner and players are Russian-speaking: all user-visible text is Russian, natural and friendly (address players with «ты/вы» consistently; no machine-translated phrasing). The owner's words: he wants these to look and feel genuinely great on a TV, not like a web page, and wants data to come from live sources rather than being hard-coded, so that little has to be redone later.

Two foundations already exist. Read both READMEs fully before writing any code, and look at their screenshots:

- **TV kit** — `/home/claude/tizen_tv_games/kit/` (`README.md`, `tvkit.css`, `tvkit.js`, `build.py`, `icon.py`, `demo/`, `shots/`, `tests/test_demo.py`). It gives you the 1920x1080 stage, the design system, remote-control spatial navigation, screens, dialogs, storage, daily seed/RNG, sounds, timers, and the `.wgt` build. Use it; do not re-implement it.
- **Party hub** — `/home/claude/tizen_tv_games/party/` (`README.md`, `party.js`, `server.py`, `phone/`, `example-host.html`, `packs/example_countries.py`, `shots/`). One server on the owner's home LAN does two jobs for all games: (1) phones as controllers via rooms and declarative "views" (`Party.host`, `room.send`, QR code), and (2) "content packs": data built server-side from Wikidata/Wikipedia and served to games (`Party.pack(name, fallback, cb)` → hub, else localStorage cache, else data bundled with the game).

**Do not modify anything in `kit/` or `party/`.** Other engineers are building other games on them right now. If you hit a bug or a missing feature there, work around it inside your own game folder and describe it precisely in your report.

## Your folder

Everything you create goes in `/home/claude/tizen_tv_games/<your-slug>/` and nowhere else:

```
<slug>/
  game.json            {"id": "...", "name": "...", "version": "0.1.0"}
  src/index.html       entry point (copy the skeleton from the kit README)
  src/…                your JS/CSS/data files; party.js copied in if you use the hub
  src/icon.png         512x512, made from src/icon.svg with kit/icon.py
  packs/<name>.py      content pack(s) for the hub, if your game uses live data
  tests/               your Playwright tests
  shots/               screenshots you took and looked at
  dist/<id>.wgt        built with kit/build.py
  NOTES.md             data sources + licences, what is verified, what is not, known issues
```

## Product requirements (all games)

- **Screens**: a home screen with real identity (the game's own accent colour and a distinctive hero treatment — the kit's default look is the starting point, not the finish line), "Как играть" (short, visual), the game itself, a result screen worth seeing (score, streak, record, share-free), settings where relevant (sound on/off, hub status). Persist records and statistics with `TV.store`.
- **Remote first**: every screen fully usable with arrows + OK + Back; digits and colour keys are welcome as shortcuts where natural. Always show the key-hints footer. Back never traps; Back from a running game asks before abandoning it.
- **Modes**: where it fits, both a "daily" game (same for everyone that day, from `TV.dayNumber()` + `TV.rng`) and free play.
- **Phones**: if this brief's game section asks for a phone mode, build it on the party hub exactly as its README describes. The game must detect the hub with `Party.available` and degrade gracefully: phone modes are shown as unavailable (with a one-line explanation) when the hub cannot be reached, and everything else still works. Show the room code and QR big enough to scan from a sofa. Handle players joining late, leaving, and rejoining. Persist enough state in `TV.store` that a TV app restart can resume the room (the hub README explains host resume).
- **Data**: do not hard-code large datasets as the only source. Load through `Party.pack(name, bundledFallback, cb)`: write the pack builder in `packs/<name>.py` following the hub README's pack-author contract (Wikidata SPARQL / Wikipedia API via `ctx`), and ALSO bundle a smaller, hand-checked starter set so the game is fully playable with no hub and no internet on day one. Give the pack a `validate()` that rejects junk (missing labels, absurd values, duplicates, non-Russian labels). Design the pack's JSON shape once, version it, and make the bundled fallback use exactly the same shape. Static reference material that never changes (word lists, country outlines, flags) may simply be bundled.
- **Facts must be right.** A quiz game with wrong answers is worse than no game. For bundled data you write from memory, include only what you are confident of, prefer well-known unambiguous facts, avoid records that change often or are disputed, and list anything you were unsure about in NOTES.md. Avoid politically charged or offensive content; keep it family-friendly.
- **Rules from the kit README apply** (no web fonts/CDNs, data via `<script>` not fetch of local files, no emoji needed for meaning, transform/opacity animations only, ES5-style JavaScript: no arrow functions, `let`/`const`, classes, template literals, optional chaining, async/await — the TV's engine and the kit are kept conservative on purpose).
- **Images from the internet** (e.g. Wikimedia thumbnails) are optional enhancements only: load them at runtime by URL, never bundle copyrighted images, always have a good-looking fallback when an image is missing or slow, and never let a missing image break a round.
- **Licences**: anything you vendor (npm package, word list, map data) must have a licence that allows redistribution; keep its licence text/header and record source, version and licence in NOTES.md. npm and GitHub are reachable from this machine; most other sites are not.

## Network reality of this machine

The sandbox blocks most hosts. Try ONE request to `https://query.wikidata.org/sparql?query=ASK%7B%7D&format=json` with a descriptive User-Agent at the start: if it answers, run your real pack with `python3 /home/claude/tizen_tv_games/party/server.py --build-pack <name>` (see the hub README for how to point it at your `packs/` folder, or copy server.py's CLI usage) and fix the query until the output is good. If it is blocked (403 from the proxy), do not keep probing other hosts: write the query carefully from your knowledge of the Wikidata model, test the builder and `validate()` against canned SPARQL JSON, and state clearly in NOTES.md and in your report that the real query has not been executed.

If you run a local hub for testing, use the port assigned to you in your task and bind only to localhost; stop it when you finish.

## Verification (required)

- Use Playwright with Chromium (Python `playwright` or Node `require('playwright')` are preinstalled; `chromium.launch()` needs no options; do NOT run `playwright install`), viewport 1920x1080, deviceScaleFactor 1, page opened from `file://`. Drive the game ONLY with keyboard events (ArrowLeft/Right/Up/Down, Enter, Escape as Back, digits) — copy the `explore()` focus-graph walker from `kit/tests/test_demo.py` to prove every focusable element on every screen is reachable.
- Play complete games end to end in tests: win, lose, daily mode determinism, records persisting across reload, Back/abandon flows, no console errors, no network requests when the hub is absent.
- For phone modes: run the hub locally on your assigned port and test with a TV page plus at least three emulated phones (iPhone-sized viewport with touch) through full rounds, including a phone reload mid-round, a late joiner, and the hub being unreachable at start.
- Take screenshots of every screen and state into `shots/` and LOOK at them (read the PNGs). Judge them as a designer would from 3 metres away: is the focused element obvious instantly, is the text big, is the hierarchy clear, does the screen have character, is anything cramped, clipped, overlapping or misaligned, does long Russian text fit? Iterate until it genuinely looks good. This visual pass is not optional.
- Build the package with `python3 /home/claude/tizen_tv_games/kit/build.py /home/claude/tizen_tv_games/<slug>` and confirm `dist/<id>.wgt` contains `config.xml`, `index.html`, `icon.png`, the kit files and your files.

Nobody can run this on the real TV for you. Do not claim anything works on the TV; say what you verified in the browser.

## Report back (your final message)

Lead with what state the game is in. Then: what the game offers (modes, screens), the data story (pack name and shape, whether the real query ran, size of the bundled set, licences), exactly what you tested and the results, what you could not test, bugs or gaps you found in the kit or the hub, and known issues or weak spots in your own game, most important first. Be specific and honest; an accurate "this part is rough" is far more useful than a polished summary.
