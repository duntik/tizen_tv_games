**Title:** Add Shooting Gallery (duntik/tizen_game_tir)

**Body:**

Adds `packages/duntik__tizen_game_tir.json`.

Shooting Gallery is a fairground shooting gallery for one to four people in one room. Each player joins by scanning a
QR code on the TV and gets a crosshair of their own colour on the screen, moved from the phone: with a finger on the
phone's screen like a trackpad, or by pointing the phone (the gyro, where the browser allows it). Rounds of 45–60
seconds go through four scenes — ducks, clay pigeons, saloon bottles, tin targets — with golden targets, targets you
must not hit, streaks, reloading, and a podium at the end. English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_tir
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All texts and graphics were made for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, which needs a separate game server for the
  phones), so the manifest picks the `.tpk` with `assets[].match`.
