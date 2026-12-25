**Title:** Add Geo (duntik/tizen_game_geo)

**Body:**

Adds `packages/duntik__tizen_game_geo.json`.

Geo is a geography quiz for the living room: name the country from its flag, its outline, its place on the map or
its capital. One person can play with the remote (a daily game and free play by topic, region and level), or the
whole family can answer on their phones by scanning a QR code on the TV. English and Russian UI; English on first
start.

- Open source, MIT: https://github.com/duntik/tizen_game_geo
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- Bundled data: map outlines from Natural Earth (public domain) via world-atlas (ISC), flags from flag-icons (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build), so the manifest picks the `.tpk` with
  `assets[].match`.
- Tested on a Samsung QE65S99HATXXU (Tizen 10).
