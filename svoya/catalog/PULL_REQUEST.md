# Pull request for Apps2Samsung/tizen-community-packages

**Title:** Add Quiz Board (duntik/tizen_game_quizboard)

**Body:**

Adds `packages/duntik__tizen_game_quizboard.json`.

A buzzer quiz for Samsung TVs in the classic board format: six themes with five prices each on the TV, phones as
buzzers (first press after the host's signal wins), a host who judges with the remote or from a phone, cat in the
bag, auction and a final with stakes and typed answers. Also playable without phones (2–8 teams, the host uses the
remote) and a Christmas game from 1 December to 15 January. English and Russian UI; English by default.

- Open source, MIT licence: https://github.com/duntik/tizen_game_quizboard
- The `.tpk` is built by the repository's GitHub Actions workflow (`.github/workflows/build.yml`) from the
  tagged source and attached to each GitHub release as `QuizBoard.tpk`. The release also carries
  `QuizBoard.wgt` (the same game as a web app), so the manifest picks the `.tpk` with `assets[].match`.
- The `.tpk` is a C# (Tizen .NET) app: a web view with the game plus a small built-in server, so phones connect
  to the TV itself over the home Wi-Fi. No account, no payment, no ads, no tracking, and it does not download
  code after install.
- Tested on a Samsung QE65S99HATXXU (Tizen 10).

Content: the built-in themes are written for the game. An optional Wikidata pack (CC0) adds themes. The game can
also play SIGame packages and ЧГК questions that the user loads on their own home server; none of those are in
the repository or in the released files, and the README says they are for home use only.
