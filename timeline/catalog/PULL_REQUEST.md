**Title:** Add Timeline (duntik/tizen_game_timeline)

**Body:**

Adds `packages/duntik__tizen_game_timeline.json`.

Timeline is a party game for the living room: put events in order on one timeline — history, inventions, space,
film and music. One person plays with the remote (three lives, a record per hall, a daily game), or the whole
family orders the same events on their phones by scanning a QR code on the TV. English and Russian UI; English on
first start. A festive hall opens from 1 December to 15 January.

- Open source, MIT: https://github.com/duntik/tizen_game_timeline
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All events are bundled and were written for this game; an optional home server can add events from Wikidata (CC0).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build), so the manifest picks the `.tpk` with
  `assets[].match`.
- Tested on a Samsung QE65S99HATXXU (Tizen 10).
