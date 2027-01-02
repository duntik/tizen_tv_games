**Title:** Add How Well Do You Know Me (duntik/tizen_game_knowme)

**Body:**

Adds `packages/duntik__tizen_game_knowme.json`.

How Well Do You Know Me is a party game about each other for two to eight people in one room. Each player joins by
scanning a QR code on the TV. Every round the TV asks a question about one player, the hero of the round («Your
favourite food?», «What are you most afraid of?»); the hero answers in secret on their phone and the others guess the
hero's answer. Then the cards flip on the TV, the right guesses glow, and the hero can accept a close answer from the
phone. Four modes: the party with a rotating hero, a couple mode where both answer and guess each other (with a
compatibility score), «Who said it?» with anonymous answers, and a 1–10 scale. 478 questions per language in 12
topics (including a New Year set and a couples' set), family-friendly by default. English and Russian UI; English on
first start.

- Open source, MIT: https://github.com/duntik/tizen_game_knowme
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi. The players' answers stay in the TV's memory during the game and are not stored or
  sent anywhere.
- All texts and graphics were made for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, which needs a separate game server for the
  phones), so the manifest picks the `.tpk` with `assets[].match`.
