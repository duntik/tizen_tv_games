# Pull request for Apps2Samsung/tizen-community-packages

**Title:** Add Five Letters (duntik/tizen_game_5letters)

**Body:**

Adds `packages/duntik__tizen_game_5letters.json` — **Five Letters**, a word-guessing game for the TV remote: find the hidden five-letter word in six tries. Word of the day (the same on every TV that day), free play, hints, statistics and a Christmas season mode.

- Open source: https://github.com/duntik/tizen_game_5letters, code under the MIT licence (the word lists keep their own licences: CC BY-SA for the Russian lists derived from OpenCorpora and FrequencyWords, the SCOWL licence for the English guess list; all listed in the README).
- Where the file comes from: the repository's GitHub Actions workflow builds `FiveLetters.tpk` (a small .NET shell
  around the web game) and `FiveLetters.wgt` and attaches both to each published release. The manifest picks the
  `.tpk` with `assets[]` / `match`, because every release carries two files.
- Tested on a Samsung QE65S99HATXXU (S99H, Tizen 10).
- Network: the `.tpk` serves the game to its own WebView from a local web server on port 8801. The game itself makes no network requests.
- Free, no ads, no accounts, no analytics. Not self-updating, no root. Privileges: `internet`, `network.get`, `tv.inputdevice`; nothing that needs a partner certificate.
- English and Russian interface (English by default), played with the TV remote.

Checklist (packages/README.md, "Before you open the PR"):
- [x] File named `packages/duntik__tizen_game_5letters.json`, one manifest for the repo.
- [x] `name` / `description` without `|` or newlines; `category`: `games`.
- [x] `source: release` with `branch` and `assets[]` (the release has a `.tpk` and a `.wgt`); `output_name` ends in `.tpk`.
- [x] `preview_image`: 16:9 screenshot hosted in the app's own repository.
- [x] No flags needed (open source, free, not self-updating, no root).
- [x] Tested on a real Tizen TV.
- [x] Not offered by another manifest or by Apps2Samsung itself.
