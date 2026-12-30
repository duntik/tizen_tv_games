**Title:** Add Bunker (duntik/tizen_game_bunker)

**Body:**

Adds `packages/duntik__tizen_game_bunker.json`.

Bunker is a discussion party game for 4 to 16 people in one room. A catastrophe strikes and the bunker has room for
only half of them. Each player joins by scanning a QR code on the TV and gets a secret character on their phone as a
hand of cards; every round they reveal one card and argue why they should get in, then vote secretly on the phones.
The TV hosts: it reveals the bunker and the threats, runs the timers, counts the votes and tells the epilogue. Two
more worlds are included: Polis (an ancient Greek city with Plato's five regimes and ostracism) and Office (company
layoffs). English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_bunker
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All cards and texts were written for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, which needs a separate game server for the
  phones), so the manifest picks the `.tpk` with `assets[].match`.
