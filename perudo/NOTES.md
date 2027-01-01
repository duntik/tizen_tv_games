# «Перудо» / Perudo — notes

The TV is the table; every player's phone (party hub) holds their own dice and the bid builder. 2–6 players, phones
required. `id` PerudoTVgm, package `org.duntik.tvperudo`, LG `com.duntik.lg.perudo`, shell port 8817, test hub ports
8990 (en) / 8991 (ru).

```
game.json            id, names (ru/en), version 1.0.0, descriptions, repo
src/index.html       kit skeleton
src/engine.js        pure rules (global Perudo, also a Node module): the game, rolls (seeded, state kept in E.rs),
                     minimum bids per face, legal bids, dudo / calza resolution, applying a result (dice lost/won,
                     elimination, the next starter, palifico), a player leaving, the timer's automatic bid, words
src/ui.js            app state (global Pr), game rules (settings), dice and cups drawn with CSS/SVG, sounds, the
                     tavern scene, home / how to play / settings / hub address / game rules
src/play.js          room, the round machine, phone views, host and spectators, lobby / table / kick / final screens
src/main.js, lang.js (EN/RU shim, as in Mafia and Bunker), party.js (copy of ../party/party.js), tvkit.*, game.css,
                     icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, common.py, screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

No content pack and nothing fetched at runtime except the hub.

## Rules as implemented

- **Bids.** «q of face f» about all the dice on the table. `Perudo.minQty(E, f)` is the smallest legal count for
  each face after the current bid `(cq, cf)`:
  - ones wild (normal round): 2–6 after 2–6 — `f > cf ? cq : cq + 1`; to ones — `ceil(cq / 2)`; ones after ones —
    `cq + 1`; 2–6 after ones — `2 × cq + 1`. The opening bid may not be on ones.
  - ones not wild (the option, or palifico): ones are the lowest face; `f > cf ? cq : cq + 1`; may open on ones.
  - palifico: only the opening face, `cq + 1`.
  - a face whose minimum is above the number of dice on the table can't be bid (the phone shows «Not allowed»).
- **Dudo** (the player whose turn it is, on the last bid): count = dice showing f, plus ones when wild and f ≠ 1.
  count < q → the bidder loses a die; otherwise the caller does.
- **Calza** (option, on by default; only the player whose turn it is, also in palifico): count == q → the caller
  gets a die back, capped at the starting number; otherwise the caller loses one.
- **Next round** starts with whoever lost a die (after a right calza: the caller); if that player is out, the next
  one in seat order. Seats are the lobby order, clockwise around the table on the TV.
- **Palifico** (option, on by default): the first time a player goes from 2+ dice to 1, the next round is palifico —
  they start, ones are not wild, the face is fixed. Once per player, never when the game is over. The variant where
  one-die players may change the face in palifico is not implemented.
- **Turn timer** (option, off by default; 30/45/60/90 s): when it runs out the TV makes the smallest raise on the face
  of the current bid (opening: 1 of the face the player holds most of); if no raise is possible, it doubts. The pause
  menu stops it (the phone then gets a fresh timer on resume).
- **Leaving.** A player who leaves for good or is removed from the TV menu loses their dice at once (the turn moves
  on); if one player is left they win.
- Dice are rolled by the TV with a seeded generator whose state is saved with the game, so a TV restart mid-round
  keeps the same dice and the next rolls are not repeated.

## The round on the TV

`roll` (2.4 s, the cups shake; phones show the dice) → `turn` (one per bid; the centre shows the current bid, the
seat of the player to move glows, each seat has a bubble with its last bid, the side panel lists the round's bids)
→ a call → `reveal`: «I doubt it!» / «Spot on!» stamp (1.5 s), the cups lift (0.8 s), the dice appear, then every
matching die lights up in seat order (gold; wild ones orange) every 220–450 ms while the big counter goes up, then
the verdict with the −1 / +1 at the seat. The first «Next» on the remote during the animation skips it. After it:
«Next round» — the host's phone (at once), else the phones' majority (`room.nextVote`), else the remote. The final
screen: the winner, the evening's score (wins, right / called doubts, bids), «Play again» / «Menu» also from the
phones (`room.voteButtons`).

All reveal animations are CSS keyframes with a negative `animation-delay` computed from the step's start time, so a
repaint (a phone joining, a reaction) never restarts them.

## Phones and secrecy

- Waiting: the `card` view — the player's dice as one big word («1 3 5 5 6»), the warning strip, who is moving and the
  current bid, a «Rules» button (a short rules text, then back).
- Own turn: the `hand` view (party 1.6.0) with one card per face (kicker «Bid: fives», title «4 fives», «You have: 2 ·
  allowed 3–12», «+1», «−1», «Bid: 4 fives»), tabs 1★ 2 … 6 to jump, «I doubt it!» / «Spot on!» under the hand.
  The view keeps a stable id for the whole turn (`sid`), so +1 / −1 update it in place: the card the player looks at
  and the phone timer stay. The layout fits a 390×664 phone without scrolling (tested on the iPhone 13 profile).
- The TV DOM never shows a die face outside the reveal: tested by changing every player's dice in memory and
  comparing the repainted TV, and by counting die faces in the seats.
- Host: `room.hostRole` (party 1.5). In the lobby the host's phone gets the game rules as two columns of short
  buttons and «Start game»; after each reveal it gets «Next round» and the host is left out of the phone vote.
- Late joiners, and a 7th player, are spectators; lobby players can switch themselves. Spectators and players who
  are out get six reactions (one every 2 s per phone, at most 8 on screen).
- The activity window of the shell / LG wrapper (10 minutes after the last phone action or remote key) needs nothing
  from the game: every bid and button press is a phone event.

## Visual identity

A tavern at night: a wooden plank wall, two lantern glows that flicker (opacity only), a rope band at the bottom, a
vignette; a green felt oval table with a wooden rim and a brass line (wine red in palifico); leather cups with
brass rims (inline SVG, each with its own gradient ids — a gradient inside a hidden screen would not paint
elsewhere); ivory dice with CSS pips (red pip on the one); parchment bubbles and announcements; serif headings from
the TV's own fonts. Sounds are synthesised: rattling dice, the bid, the call, the lift, a tick per counted die (a
brighter one for a joker), the verdict, the winner.

## Not verified / known issues

- Nothing was run on a real TV or real phones; all checks are Playwright (Chromium) with the Python hub and the C#
  hub of the shell on localhost, and the LG smoke test with the Luna shim.
- Serif headings depend on the TV having a serif font (Tizen falls back to its sans font).
- The bid builder needs the phone page with the `hand` view (party 1.6 or newer): the `.tpk` and the `.ipk` ship it;
  a separate home hub needs updating.
- Calza is allowed in palifico and with two players (house rules differ).
