**Title:** Add Balda (duntik/tizen_game_balda)

**Body:**

Adds `packages/duntik__tizen_game_balda.json`.

Balda is the Russian word game, mostly for two people in one room (up to four). A word lies in the middle of a square
board; on your turn you put one new letter next to the letters already there and trace a word through neighbouring
squares that uses it — its length is your score. Each player can be a phone (join by the QR code on the TV; the word is
traced with a finger), the TV remote, or the computer at three levels. Russian (48 thousand nouns) and English (24
thousand) dictionaries; a word the dictionary doesn't know can be put to a vote on the other phones, and accepted words
are remembered. Also: 5×5, 6×6 and 7×7 boards, a hint button, undo by agreement, an optional move timer, the evening's
score. English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_balda
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi, and the remote and the computer opponent need no phones at all.
- The texts and graphics were made for the game. Word lists: Harrix/Russian-Nouns (MIT; the bundled selection is
  CC BY-SA 4.0 because OpenCorpora and FrequencyWords were used to choose and rank it), Princeton WordNet and SCOWL
  (permissive). The only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, whose phones need a separate game server), so
  the manifest picks the `.tpk` with `assets[].match`.
