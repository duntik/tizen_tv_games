# BRIEF4 — each game ready for its own repository and the Apps2Samsung catalog

Read BRIEF.md, BRIEF2.md, BRIEF3.md first. Every game will move to its own GitHub repository
(`duntik/tizen_game_<name>`, e.g. tizen_game_5letters, tizen_game_geo) and be listed in the Apps2Samsung
community catalog. `tools/export_game.py <slug> <target>` copies a game + kit + party + shell + tools into a
repo and adds a GitHub build workflow; your job is to make the game folder itself clean and well documented.
Do not edit kit/, party/, shell/, tools/ or other games. Do not run git.

## 1. Clean-up (no behaviour changes)
- Remove leftovers: stale top-level screenshots (keep only what tests produce now), old `.ipk`/`.wgt` that
  are not the current build, temp files, unused data/tools, commented-out dead code, debug logging.
- One layout for every game: `game.json`, `src/` (what ships), `tests/` (+ `tests/run_all.sh`),
  `tools/` (data builders), `packs/` (hub packs, if any), `docs/` (screenshots), `README.md`,
  `CHANGELOG.md`, `NOTES.md` (developer notes, may stay Russian/English mixed), `catalog/`.
- Code: consistent naming, small obvious refactors where a file is a mess (split a 2000-line file only
  if it is clearly better; keep ES5 for TV code). All tests must still pass in both languages afterwards.

## 2. Version and metadata
- Version **1.0.0** in game.json (first standalone release). Keep the 10-char `id` unchanged.
- game.json fields: `id`, `name` (Russian), `name_en`, `version`, `description_en` (one line, <= 120 chars),
  `description` (Russian one line), `repo` ("duntik/tizen_game_<name>", use the name given in your task).
- CHANGELOG.md (English, keep-a-changelog style, short): 1.0.0 — first standalone release, with a few
  lines of what the game has (languages, modes, phones, festive mode). No invented history.

## 3. Screenshots (docs/)
- `docs/screenshots/`: 4–6 PNGs at 1920×1080 from the real game (Playwright, like the tests):
  home screen (English), a play screen (English), a phone controller screen if the game uses phones
  (crop or 1080×1920 phone shot), the same home screen in Russian, the festive mode if it exists.
  Name them `01-home-en.png`, `02-play-en.png`, `03-phone-en.png`, `04-home-ru.png`, `05-festive-en.png`.
- `docs/preview.png`: one 16:9 image (1280×720 is enough) for the catalog card — the best-looking screen.
- Look at every screenshot yourself; no test player names like "Аня" in English shots (use English names).

## 4. README.md — English first, then Russian
Tone: plain, specific, like good open-source TV apps (e.g. jellyfin-tizen: short intro, then concrete
steps). No emoji headings, no marketing words ("seamless", "immersive", "powerful", "ultimate"),
no feature lists of obvious things, no "Built with love". Write like a person who made a family game.
Structure:
1. `# <English name>` + one sentence what it is + the home screenshot.
2. **How to play** — 4–8 short lines (rules, modes, with phones or the remote).
3. **Screenshots** — a small grid/row of the others.
4. **Install** — the `.tpk` from Releases with Apps2Samsung (CLI: `apps2samsung-cli install <file>.tpk --tv <TV IP>`,
   or the Apps2Samsung desktop app; TV in Developer Mode); mention the `.wgt` alternative in one line.
5. **Phones** (if used) — scan the QR on the TV; same Wi-Fi; no app needed; works without internet.
6. **Languages** — English and Russian, English by default, button on the home screen.
7. **Build from source** — the three commands (kit/build.py, tools/build_shell.py, dotnet build).
8. **Content and credits** — where words/facts/data come from and their licences (Wikidata CC0, word lists, TMDB
   attribution if used: "This product uses the TMDB API but is not endorsed or certified by TMDB.").
9. **License** — code: MIT (`LICENSE`, © 2026 duntik). Data keeps its own licence (list it in section 8).
Then `---` and `## Русский` with the same sections in natural Russian (not a machine translation).
Keep it under ~200 lines.

## 5. Catalog (catalog/)
- `catalog/duntik__tizen_game_<name>.json` — Apps2Samsung manifest (one manifest per file):
  ```json
  {
    "name": "<English name>",
    "description": "<one line, English, mention \"English/Russian UI\" and phones if used>",
    "category": "games",
    "repo": "duntik/tizen_game_<name>",
    "source": "release",
    "assets": [{ "match": "\\.tpk$" }],
    "preview_image": "https://raw.githubusercontent.com/duntik/tizen_game_<name>/main/<slug>/docs/preview.png"
  }
  ```
  Check the real schema first: https://github.com/Apps2Samsung/tizen-community-packages (README,
  packages/README.md, packages.schema.json) with WebFetch and follow it exactly (field names, required
  fields, how release assets are matched). Validate your JSON against the schema if you can fetch it.
- `catalog/PULL_REQUEST.md` — the text for the owner's pull request to the catalog (title + body: what the
  app is, that it is open source, tested on a Samsung QE65S99HATXXU / Tizen 10 TV, where the .tpk comes from).

## Report
What was removed/refactored, test numbers after the clean-up (both languages), screenshot paths,
the catalog manifest, anything the owner must decide.
