# Pull request for Apps2Samsung/tizen-community-packages

**Title:** Add Quiz (duntik/tizen_game_quiz)

**Body:**

Adds `packages/duntik__tizen_game_quiz.json`.

A party quiz for Samsung TVs. The question is on the TV and every player answers on their own phone (scan the
QR code on the TV; up to 30 players, teams too). A game mixes ten kinds of rounds (pictures, true or false, in
order, duel, letters and more) and ends with a stake. There is also a one-remote mode for up to four players or
teams, a daily ten, and a Christmas quiz from 1 December to 15 January. English and Russian UI; English by
default.

- Open source, MIT licence: https://github.com/duntik/tizen_game_quiz
- The `.tpk` is built by the repository's GitHub Actions workflow (`.github/workflows/build.yml`) from the
  tagged source and attached to each GitHub release as `Quiz.tpk`. The release also carries
  `Quiz.wgt` (the same game as a web app), so the manifest picks the `.tpk` with `assets[].match`.
- The `.tpk` is a C# (Tizen .NET) app: a web view with the game plus a small built-in server, so phones connect
  to the TV itself over the home Wi-Fi. No account, no payment, no ads, no tracking, and it does not download
  code after install.
- Tested on a Samsung QE65S99HATXXU (Tizen 10).

Content: the questions are written for the game. Optional extra questions come from Wikidata (CC0); optional photos
are loaded from Wikimedia Commons at run time with the author and licence shown (public domain, CC0, CC BY,
CC BY-SA only). Flags are flag-icons (MIT).
