**Title:** Add Higher or Lower (duntik/tizen_game_higherlower)

**Body:**

Adds `packages/duntik__tizen_game_higherlower.json`.

Higher or Lower is a family quiz: two cards, one number hidden — is it higher or lower? Mountains, rivers, cities,
films, birth years. One person keeps a streak going with the remote (a record per topic, a daily game), or
everyone answers on their phones by scanning a QR code on the TV. English and Russian UI; English on first start.
A festive game with winter topics appears from 1 December to 15 January.

- Open source, MIT: https://github.com/duntik/tizen_game_higherlower
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All facts are bundled and were written for this game; an optional home server can add facts from Wikidata (CC0).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build), so the manifest picks the `.tpk` with
  `assets[].match`.
- Tested on a Samsung QE65S99HATXXU (Tizen 10).
