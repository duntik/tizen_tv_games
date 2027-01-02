**Title:** Add Bulls and Cows (duntik/tizen_game_bulls)

**Body:**

Adds `packages/duntik__tizen_game_bulls.json`.

Bulls and Cows is the classic code-breaking game, mostly for two people in one room (one to four). Each player sets a
secret code on their phone — digits, a word or colour pegs — and guesses the other's; the TV answers every guess with
bulls (right symbol, right place) and cows (right symbol, wrong place) and lights lamps for them. The first to crack
the code wins; by default the other player still gets the same number of guesses. Each player can be a phone (join by
the QR code on the TV), the TV remote, or the computer at three levels. Also: a race mode, teams of two, practice on
the remote, a code of the day with statistics, a turn timer, a notepad on the phone. English and Russian UI; English on
first start.

- Open source, MIT: https://github.com/duntik/tizen_game_bulls
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi, and the remote and the computer opponent need no phones at all.
- The texts and graphics were made for the game. Word lists: Harrix/Russian-Nouns (MIT; the bundled selection is
  CC BY-SA 4.0 because OpenCorpora and FrequencyWords were used to choose and rank it), Princeton WordNet and SCOWL
  (permissive). The only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, whose phones need a separate game server), so
  the manifest picks the `.tpk` with `assets[].match`.
