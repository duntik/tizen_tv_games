**Title:** Add Same Wavelength (duntik/tizen_game_wavelength)

**Body:**

Adds `packages/duntik__tizen_game_wavelength.json`.

Same Wavelength is a team guessing game on a spectrum. A card has two ends ("Cold ↔ Hot"); one player sees where a
hidden target sits on the dial and gives a single clue, the team turns the needle on the TV, and the other team bets
left or right. There is also a co-op mode. It plays with the remote alone (the TV shows the target to the clue-giver
while the others look away), or with phones through a QR code on the TV. Everyday, kids and seasonal card sets, written
separately for English and Russian. English and Russian UI; English on first start.

- Open source, MIT (the cards are CC0): https://github.com/duntik/tizen_game_wavelength
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- The only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build), so the manifest picks the `.tpk` with
  `assets[].match`.
- Tested on a Samsung QE65S99HATXXU (Tizen 10).
