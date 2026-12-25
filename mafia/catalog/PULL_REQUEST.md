**Title:** Add Mafia (duntik/tizen_game_mafia)

**Body:**

Adds `packages/duntik__tizen_game_mafia.json`.

Mafia is the classic party game for 5 to 16 people in one room. The TV is the host and narrator; each player joins
by scanning a QR code on the TV and gets a secret role on their phone. Night moves, nominations and votes happen on
the phones, the TV keeps time and announces what happened. There is a classic role set by player count, a tournament
set and custom roles, a children's look (wolves in a village, nobody gets killed) and a Christmas look in season.
English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_mafia
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All roles and texts were written for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, which needs a separate game server for the
  phones), so the manifest picks the `.tpk` with `assets[].match`.
- Tested on a Samsung QE65S99HATXXU (Tizen 10).
