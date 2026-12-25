# Pull request for Apps2Samsung/tizen-community-packages

**Title:** Add Hat Game (duntik/tizen_game_hat)

**Body:**

Adds `packages/duntik__tizen_game_hat.json` — **Hat Game**, a team word game for parties: Hat Game (three rounds with the same words), Charades and Alias. It can be played with the remote alone, or with phones as controllers: players scan a QR code on the TV and the secret word goes to the explainer's phone, in the browser, with no app to install.

- Open source: https://github.com/duntik/tizen_game_hat, code under the MIT licence (the Russian word list is CC BY-SA 4.0 because it was checked against the openrussian.org dictionary; optional extra sets come from Wikidata (CC0); all listed in the README).
- Where the file comes from: the repository's GitHub Actions workflow builds `HatGame.tpk` (a small .NET shell
  around the web game) and `HatGame.wgt` and attaches both to each published release. The manifest picks the
  `.tpk` with `assets[]` / `match`, because every release carries two files.
- Tested on a Samsung QE65S99HATXXU (S99H, Tizen 10).
- Network: the `.tpk` carries a small game server (plain HTTP on port 8802 on the home network) that the phones connect to, so no other computer and no internet are needed. It only talks to the phones on the LAN.
- Free, no ads, no accounts, no analytics. Not self-updating, no root. Privileges: `internet`, `network.get`, `tv.inputdevice`; nothing that needs a partner certificate.
- English and Russian interface (English by default), played with the TV remote; phones are optional.

Checklist (packages/README.md, "Before you open the PR"):
- [x] File named `packages/duntik__tizen_game_hat.json`, one manifest for the repo.
- [x] `name` / `description` without `|` or newlines; `category`: `games`.
- [x] `source: release` with `branch` and `assets[]` (the release has a `.tpk` and a `.wgt`); `output_name` ends in `.tpk`.
- [x] `preview_image`: 16:9 screenshot hosted in the app's own repository.
- [x] No flags needed (open source, free, not self-updating, no root).
- [x] Tested on a real Tizen TV.
- [x] Not offered by another manifest or by Apps2Samsung itself.
