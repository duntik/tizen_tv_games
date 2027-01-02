**Title:** Add Ultimate Tic-Tac-Toe (duntik/tizen_game_ultimate)

**Body:**

Adds `packages/duntik__tizen_game_ultimate.json`.

Ultimate Tic-Tac-Toe is tic-tac-toe for grown-ups, for two people in one room: nine small boards inside one big
board. Win three in a row in a small board and it is yours; three small boards in a row win the game. The cell you
play sends the other player to the board in the same place, so every move is also a choice of where they play next.
Each side can be a phone (join by the QR code on the TV), the TV remote, or the computer at three levels. The board
is drawn like squared paper with ink marks; the boards you may play in are highlighted, with an optional hint for
beginners, undo by agreement, an optional move timer, the evening's score, a classic 3×3 mode for children, and «infinite» modes where your oldest mark vanishes when you place a fourth.
English and Russian UI; English on first start.

- Open source, MIT: https://github.com/duntik/tizen_game_ultimate
- Free, no ads, no account. It does not download code after install. It needs no internet; phones connect to the
  TV itself on the home Wi-Fi, and the remote and the computer opponent need no phones at all.
- All texts and graphics were made for the game; the only bundled library is qrcode-generator (MIT).
- The `.tpk` is built by GitHub Actions from the tagged commit and attached to each release (versioned tags,
  `v1.0.0` first). The release also has a `.wgt` (the web-only build, whose phones need a separate game server), so
  the manifest picks the `.tpk` with `assets[].match`.
