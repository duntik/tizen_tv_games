# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [1.0.1] - 2026-12-25

### Changed
- Without a host phone, «Next» after a question and the round break's button are on the players' phones; a majority (half, rounded up) moves on. «Play again» / «Menu» on the result are on the phones too. The TV shows the count; the remote works as before.
- Phone page: a text answer shows just the number of characters typed (no «12/60» limit counter).
- Choosing the host (party.js 1.5.0): in the lobby every phone shows who hosts. "Become the host" takes the role when
  nobody has it; "I want to be the host" asks the host, who hands over at once (or a majority of the others agrees);
  the host can hand the role to another player, who accepts, or step down. If the host leaves the lobby, the next
  player is asked. On the TV: the host line, a Host button and OK on a player (the remote). If the host leaves
  mid-game, the TV says so and the remote judges.
- The host's phone shows a "★ host" pill and the scores on the board and at the round break.

## [1.0.0] - 2026-12-25

First standalone release.

### Added
- Board game for 2–8 players: phones as buzzers with false-start lockout, a host who judges with the remote or from a phone.
- Cat in the bag, auction, rounds with doubled and tripled prices, and a final with stakes and typed answers.
- Without phones: 2–8 colour teams, the host plays everything with the remote.
- 58 Russian and 46 English built-in themes; optional Wikidata themes, your own SIGame packages and ЧГК questions (home server only).
- Resume after a TV restart in the same room with the same board and scores.
- English and Russian; English by default, the choice is remembered.
- Christmas game from 1 December to 15 January with festive themes and a festive final.

[1.0.0]: https://github.com/duntik/tizen_game_quizboard/releases/tag/v1.0.0
