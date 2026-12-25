# Pull request for Apps2Samsung/tizen-community-packages

**Title:** Add Doodle Party (duntik/tizen_game_doodle)

**Body:**

Adds `packages/duntik__tizen_game_doodle.json` — **Doodle Party**, a drawing party game: one player draws on their phone, the strokes appear live on the TV and everyone else guesses on their own phone. Two modes: Guess the Drawing (2–12 players) and Telephone (3–12 players, phrase → drawing → description → … shown as an album at the end). Phones join by QR code in the browser, no app to install.

- Open source: https://github.com/duntik/tizen_game_doodle, code under the MIT licence (all words and phrases were written for the game).
- Where the file comes from: the repository's GitHub Actions workflow builds `DoodleParty.tpk` (a small .NET shell
  around the web game) and `DoodleParty.wgt` and attaches both to each published release. The manifest picks the
  `.tpk` with `assets[]` / `match`, because every release carries two files.
- Tested on a Samsung QE65S99HATXXU (S99H, Tizen 10).
- Network: the `.tpk` carries a small game server (plain HTTP on port 8814 on the home network) that the phones connect to, so no other computer and no internet are needed. It only talks to the phones on the LAN.
- Free, no ads, no accounts, no analytics. Not self-updating, no root. Privileges: `internet`, `network.get`, `tv.inputdevice`; nothing that needs a partner certificate.
- English and Russian interface (English by default), played with the TV remote; every player uses a phone.

Checklist (packages/README.md, "Before you open the PR"):
- [x] File named `packages/duntik__tizen_game_doodle.json`, one manifest for the repo.
- [x] `name` / `description` without `|` or newlines; `category`: `games`.
- [x] `source: release` with `branch` and `assets[]` (the release has a `.tpk` and a `.wgt`); `output_name` ends in `.tpk`.
- [x] `preview_image`: 16:9 screenshot hosted in the app's own repository.
- [x] No flags needed (open source, free, not self-updating, no root).
- [x] Tested on a real Tizen TV.
- [x] Not offered by another manifest or by Apps2Samsung itself.
