**Title:** Add Perudo (duntik/tizen_game_perudo)

**Body:**

Adds `packages/duntik__tizen_game_perudo.json`.

Perudo (also known as Liar's Dice or Dudo) is a dice and bluffing game for 2 to 6 people in one room. Each player
joins by scanning a QR code on the TV; the TV rolls everyone's dice under cups and each phone shows only its owner's
dice. Players bid on the phone how many dice of a face are on the whole table, or call «I doubt it!» — then the TV
lifts the cups and counts the dice one by one, and someone loses a die. Ones are wild, palifico and «Spot on!» are
in the game rules, and so is an optional turn timer. English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_perudo
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All texts and graphics were made for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, which needs a separate game server for the
  phones), so the manifest picks the `.tpk` with `assets[].match`.
