**Title:** Add One Word (duntik/tizen_game_oneword)

**Body:**

Adds `packages/duntik__tizen_game_oneword.json`.

One Word is a story party game for two to eight people in one room. Each player joins by scanning a QR code on the
TV. You write one story together, taking turns: each turn adds one word (or two or three, or a sentence) from your
phone, and the story grows on the TV like on a typewriter, every word underlined in its author's colour. Four modes:
a free story, secret words to slip in and guess at the end, «Consequences» where you see only the last word of the
sentence before, and rhyming couplets; an optional keyword twist. Eight genres with 240 opening lines per language.
At the end the TV reads the story aloud, you vote for its title and the best word, and a QR code opens the finished
story on your phone. English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_oneword
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All texts and graphics were made for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, which needs a separate game server for the
  phones), so the manifest picks the `.tpk` with `assets[].match`.
