# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [1.0.1] - 2026-12-25

### Changed
- After the answer every phone has «Next»; when a majority of the players (half, rounded up) presses it, the next frame starts by itself. The TV shows «Next from phones: 1 of 2» under its button; the remote's OK works as before.
- «Play again» / «Menu» on the result screen are on the phones too; the first choice with a majority wins.
- «Guess the film» and «Piece by piece» begin with a 3-second still picture (the coarsest pixels / all covers closed), so everybody can read the question; the clock, the points and the phones' timer start after it.
- Phone page: a text answer shows just the number of characters typed (no «12/60» limit counter).
- Hardcore has an optional host (party.js 1.5.0): in the lobby the phones show who hosts ("Become the host", ask,
  hand over; the next player is asked if the host leaves), and the TV has a Host row and the host line. The host
  plays too; after each frame their phone lists the other players' typed titles — a tap accepts or rejects one at
  once — and "Next" moves on at once (no vote while the host is online). Without a host the remote does it as
  before. Other modes have no host.

## [1.0.0] - 2026-12-25

First standalone release.

### Added
- Modes: Guess the film (pixels), Piece by piece, Release year, From the plot and a daily game.
- Play with the remote alone or with phones; Hardcore mode with typed answers on the phones.
- Built-in film lists for Russian (120) and English (108) players with one-line plots, playable with no frames.
- Film frames from TMDB through the hub pack `kadr_films`, built on a server with your own TMDB key.
- English and Russian; English by default, the choice is remembered.
- Christmas films category and festive look from 1 December to 15 January.

[1.0.0]: https://github.com/duntik/tizen_game_frame/releases/tag/v1.0.0
