Title: Add Codewords (duntik/tizen_game_codewords)

---

Adds `packages/duntik__tizen_game_codewords.json`.

**What it is.** A word-association game for two teams (4–24 players): a 5×5 board of words on the TV, the captains see the key on their phones and type one-word clues, the teams pick words on their phones or with the remote. Phones join by scanning a QR code on the TV; they only need a browser, no app. English and
Russian interface (English by default, switchable on the home screen). Seasonal Christmas mode from 1 December to
15 January. Free, no ads, no accounts, no tracking.

**Open source.** https://github.com/duntik/tizen_game_codewords — code under the MIT licence; the game content (word lists, cards,
places) was written for the game and is in the repository.

**The package.** `Codewords.tpk` is a C# (.NET) Tizen app built by GitHub Actions in the repository
(`.github/workflows/build.yml`) from the tagged source and attached to each release. It wraps the web game and runs
its own small game server on the TV, so the phones connect to the TV on the home Wi-Fi: it needs no internet and
contacts no outside server. The release also carries `Codewords.wgt` (the web app alone, which needs a separate Party Hub
for the phones), so the manifest picks the `.tpk` with `assets[].match`.

**Tested** on a Samsung QE65S99HATXXU (Tizen 10): installed with Apps2Samsung, played with the remote and phones.

**Checklist**
- [x] File named `packages/duntik__tizen_game_codewords.json`, valid against `packages.schema.json`
- [x] `category: games`; `source: release` with `branch` and `assets[]` (the release has two files)
- [x] No `|` or newlines in `name` / `description`
- [x] Open source, no paid features, not self-updating, no root, public certificate
- [x] `preview_image`: a 16:9 screenshot in the repository
