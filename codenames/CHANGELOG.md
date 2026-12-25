# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-25

First standalone release.

### Added
- Codewords for Samsung TVs (Tizen): a word-association game for two teams, 4–24 players, 5×5 board on the TV.
- Captains see the key and type clues on their phones (with a check against board words); guessers pick words on
  their phones or the host uses the remote; a spoken-clue fallback.
- Matches to 1/2/3 wins, rotating or fixed captains, an optional guessing timer, Classic and Kids word sets.
- English and Russian (in Russian the game is called «Шифровки»), each with its own word lists; English on the first start, the choice is remembered.
- Christmas board from 1 December to 15 January (festive words, snow), with a setting to turn it on or off.
- Phones join by QR code; the `.tpk` carries its own game server, so no internet or other computer is needed.
- Resume after a TV restart; late joiners and a captain leaving mid-round are handled.
