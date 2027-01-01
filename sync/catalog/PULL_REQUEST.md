**Title:** Add Think Alike (duntik/tizen_game_sync)

**Body:**

Adds `packages/duntik__tizen_game_sync.json`.

Think Alike is a word party game for two to eight people in one room. Each player joins by scanning a QR code on the
TV. Every round the TV shows a prompt («Something red», «A fruit», «Salt and …») and everyone secretly types one word
on their phone. Then the cards flip one by one on the TV and the equal answers fly together: the more of you wrote
the same word, the more points. Four modes: everyone for the majority, a two-player co-op «Pair» with a
compatibility score, a «Chain» where the next prompt grows from the matched word, and «Meet in the middle» where you
try again with a word between your answers. 358 prompts per language in 14 topics (including a New Year set), typo
tolerance, a synonyms list and votes to count two answers as one. English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_sync
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi.
- All texts and graphics were made for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, which needs a separate game server for the
  phones), so the manifest picks the `.tpk` with `assets[].match`.
