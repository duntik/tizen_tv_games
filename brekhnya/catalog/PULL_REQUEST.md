**Title:** Add Baloney (duntik/tizen_game_baloney)

**Body:**

Adds `packages/duntik__tizen_game_baloney.json`.

Baloney is a bluffing quiz for 3 to 8 players. The TV shows a surprising true fact with a word missing; everyone types
a believable fake answer on their phone (joined through a QR code on the TV), then votes for the answer they think is
real. Points for finding the truth and for every player your fake fooled. A "Daily Paper" mode plays with the remote
alone. 294 English and 316 Russian questions, written separately for each language, each with a source to check it.
English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_baloney
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All questions were written for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build), so the manifest picks the `.tpk` with
  `assets[].match`.
- Tested on a Samsung QE65S99HATXXU (Tizen 10).
