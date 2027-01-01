**Title:** Add Battleship (duntik/tizen_game_battleship)

**Body:**

Adds `packages/duntik__tizen_game_battleship.json`.

Battleship is the classic sea battle for two people in one room. Each player joins by scanning a QR code on the TV
and places their fleet of ten ships in secret on their own phone (tap, turn, drag, or «Random»). Then they take
turns firing from the phone: the TV shows both seas the way the enemy sees them, the shell flying across the screen,
the splash of a miss, the explosion of a hit and the ship going down. «Hit — fire again», marks around sunk ships
and an optional shot timer are in the game rules. English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_battleship
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All texts and graphics were made for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, which needs a separate game server for the
  phones), so the manifest picks the `.tpk` with `assets[].match`.
