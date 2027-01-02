# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.0.0] — 2027-01-03

First release.

- Bulls and Cows: each player sets a secret code, the others guess it; the TV answers every guess with bulls (the right
  symbol in the right place) and cows (a symbol of the code elsewhere) — counted by the TV, never by hand. The first
  to crack the code wins.
- Codes: digits (3–6, unique by default or with repeats), words (nouns of 4–6 letters, Russian or English, the secret
  and every guess from the word list, optionally all-different letters) and colour pegs (4–6 of 6–8 colours, each with
  its own shape, as in Mastermind).
- Modes: a duel (turns; three or four round the table, four also as two teams), a race (everyone at once: fewest
  guesses, then time), against the computer (it sets and guesses, or only cracks your code), practice on the remote,
  the code of the day (the same for everyone, remembered with a streak and a histogram).
- The fair ending by default: when the first player cracks it, the others still have their turn (the same number of
  guesses: a draw); or «the first wins». A limit of 10 or 12 guesses, a turn timer (30/60/90 s, a skipped turn when it
  runs out), the hint «codes that still fit».
- The computer: easy (remembers the last answers), medium (codes that fit every answer), hard (the guess that leaves
  the fewest codes, ~5.3 guesses for four digits); its search and the hints run in slices between frames.
- Phones: the party phone page's new code view — slots and a big keypad (digits, a letter keyboard, colour pegs),
  the history with bulls and cows, a notepad to mark symbols (kept for the game), the player's own code and the guesses
  at it; the phone refuses a repeat or a short code at once, the TV's reasons (not a word) come back with the code
  kept. An update of the view waits while a finger is on a key; the countdown keeps to the TV's.
- The TV: a vault room — each player's safe with locked tumblers, rows of guesses whose lamps light one by one, a
  glow when a code is one symbol away, the dial turning with each answer, every code opened at the end with the whole
  history; the remote's keypad (the number keys type, the Magic Remote clicks), «look away» while a code is set on the
  remote; host and spectators, pause, the evening's score, rematch.
- Graphics levels (kit gfx.js) with the frame monitor and `/perf`; measured smooth at «low» with the CPU slowed 6 ×.
