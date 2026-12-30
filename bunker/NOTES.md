# «Бункер» / Bunker — notes

The TV hosts and narrates; every player's phone (party hub) holds a hand of secret cards. 4–16 players, phones
required. `id` BunkerTVgm, package `org.duntik.tvbunker`, shell port 8816, test hub ports 8980 (en) / 8981 (ru).
Three worlds in one app: Bunker, Polis (ancient Greece, Plato's regimes), Office (layoffs).

```
game.json            id, names (ru/en), version 1.0.0, descriptions, repo
src/index.html       kit skeleton
src/deck_bunker.js   character decks of the Bunker: [id, ru, en, tags]
src/world_bunker.js  catastrophes, bunker cards ("rooms"), threats
src/events_bunker.js dilemmas (phone votes, chance-based outcomes) and plain events
src/deck_polis.js / world_polis.js / events_polis.js   the same for Polis (+ souls, the five regimes)
src/deck_office.js / world_office.js / events_office.js the same for Office (hobbies are shared with the Bunker)
src/specials.js      special cards of all worlds + the traitor's sabotage cards
src/engine.js        pure rules (global Bunker), Node-tested: dealing, card texts, the vote table, weighted votes,
                     special cards, ties, regimes, events, the finale, goals, bets, badges, the epilogue
src/ui.js            app state (global Bk), settings, the three looks (scene layers), sounds, words per world,
                     home / how to play / settings / hub address / game settings
src/play.js          room, phases, phone views, host and spectators, lobby / game / overview / kick / final screens
src/main.js, lang.js (EN/RU shim, same as Mafia), party.js (copy of ../party/party.js), game.css, icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, common.py, screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

## Research — what was taken from how people play

- The home rules of «Бункер»: a catastrophe card, a bunker with half the places, hidden character cards (profession
  with experience, biology with sex/age/fertility, health with a severity percentage, hobby with a level, phobia,
  character, luggage, facts), five rounds, one bunker card each round, everyone reveals one card a turn with a short
  speech (round 1: the profession), a discussion before a vote, a secret vote, the most-voted leaves, a tie gives the
  tied players a short defence and a revote, then a random pick; exiles stop revealing but keep talking and voting;
  votes are spread so that exactly half are left after round 5. Three classic modes: rescue, rebirth (a fertile
  couple must be inside), survival story (threats after the bunker closes). The newer rule of revealing a threat each
  round so that players can prepare.
- Fan rules and online versions: action cards («особые условия») played at given moments, a traitor/saboteur, the
  expelled players as an outside group with their own goal, secret personal goals, skipping a vote by majority,
  events between rounds, perks of professions that change the bunker, a visible bunker status, the survivors' court
  in the finale, an epilogue after months. All mechanics here are implemented from these ideas; every card text is
  original.
- Polis: Plato's Republic, books VIII–IX (the five constitutions and the matching kinds of soul, the decline from
  aristocracy to tyranny, the philosopher-king); ostracism with ostraka; the kleroterion for lots. No text or art from
  any commercial edition was used.

## Rules as implemented

**Vote table.** `Bunker.plan(inside, places, round)` spreads the remaining exiles (inside − places) over the rounds
left, the extra ones going to the later rounds: 4 → 0,0,0,1,1; 6 → 0,0,1,1,1; 8 → 0,1,1,1,1; 10 → 1,1,1,1,1;
12 → 1,1,1,1,2; 16 → 1,1,2,2,2. It is recomputed whenever the places change (a cryo pod, «Camp bed», «Cave-in», a
dilemma) or a vote is skipped/vetoed, so after round 5 exactly `places` are left unless a veto in round 5 leaves the
bunker overcrowded (which costs morale/air or harmony/grain or morale/budget in the finale).

**A round.** banner → event (from round 2: a dilemma on all phones incl. exiles, 35 s, or a plain event) → place
card (meters change) → threat (while any are left, one a round) → tyrant's decree (Polis, tyranny) → turns (each
inside player: 30 s to pick a card on the phone, else a random one; then the speech timer 30/45/60 s; «End my
speech» on the phone or the remote) → for each vote of this round: discussion (60–180 s, «Ready to vote» majority on
the phones ends it) → vote (30 s; candidates: everyone inside except the immune; voters: everyone in the game,
exiles included; «Skip this vote» when allowed: more than half → skipped) → result (bars) → tie rule → the
after-results window (8 s for veto / recount / «changed my mind» / sacrifice) → dossier (every card of the exile
opens) → round end (Polis: plot, decline check in rounds 2 and 4).

**Ties.** Bunker and Office: defence speeches (30 s each) → a revote among the tied → still tied: the lot (an
animated roulette). Polis: aristocracy — a philosopher inside chooses on the phone (else the lot); timocracy —
defence speeches and a revote, then the weaker fighter (lower war ability) goes; oligarchy — the poorer goes (open
property tier, then the lot); democracy and tyranny — the kleroterion.

**Weights (Polis).** Only open cards count, so revealing a soul or property is a choice: aristocracy wise ×2, just or
temperate ×1.5, money-loving / free-spirited / power-hungry ×0.5; timocracy courageous or honour-loving ×2, timid
×0.5; oligarchy = open property tier (1–4) + 1 for a money-loving soul; democracy 1; tyranny 1, the tyrant 2.

**Decline.** At the end of rounds 2 and 4, if inside there are more vice souls (money-loving, free-spirited,
power-hungry, envious) than virtue souls (wise, courageous, temperate, just), a 50 % chance of one step down the
cycle. Events and special cards also push it («Persian gold», «Cancelling the debts», «Seed of discord») or restore
aristocracy if a philosopher is inside («A sage in power», «Philosopher-king»). Entering tyranny crowns the
power-hungry soul with the most eloquence (else honour-loving, else the lot). Souls degrade/develop one step
(wise → honour → greedy → free → tyrant and back).

**Tyranny.** Decree each round (30 s on the tyrant's phone): exile without a vote (counts as this round's exile),
veto (the next exile of the round is cancelled), pardon (immunity), none. Conspiracy: any other citizen inside joins
or leaves secretly on the phone (the TV shows nothing). Round end: plotters ≥ ceil(others/2) → the tyrant is exiled
and the city becomes a democracy; otherwise each plotter adds 12 % chance that the plot is found → one plotter is
exiled. The tyrant's goal: stay inside; if the tyrant rules at the end, the other citizens inside don't win.

**Special cards (Bunker 43, Polis 36, Office 33).** Effects: swap (a category with a player), peek (private), expose,
double vote, shield (−1 vote against you), immunity (self or other), gag, bribe (the bribed vote follows yours), open
ballot, no vote this round, take the floor (30 s, the timer waits), steal luggage, cure, re-roll own/other card,
clockwise chaos, everyone reveals a category, ±1 place, younger by 15, fertility, reveal the next bunker card, peek at
the next threat, +2 to a meter, new luggage, veto (costs your luggage/property/drawer), recount, change your vote,
sacrifice, soul up/down, decline, philosopher-king, exile without trial (tyranny only). When: any (turns and reveals),
vote (discussion), after (the 8-second window). Every play is announced on the TV (peeks only say who peeked).

**Traitor.** From 5 players; one random player, no goal, one sabotage card played secretly any time (the TV says
«something happened», the meters drop). Wins if the shelter falls. Revealed in the dossier and on the final screen.

**Finale and scoring (deterministic for the game's seed).**
1. All survivors' cards open; every perk (`p:meter±n` on any card) is applied; crowding (inside > places) costs.
2. For each threat: `have` = Σ weights × the group's abilities ÷ Σ weights + 2 per counter card or room (threat
   lists them), −1 per survivor whose phobia matches the threat; `need` = threat need × (0.6 + 0.1 × survivors);
   rule = min(1, have/need). Court: everyone votes ▲/▼ on each survivor (not on themselves) → court = ▲/(▲+▼).
   total = 0.65 × rule + 0.35 × court (or rule alone) + luck ±6 %; ≥ 50 % = overcome, else the threat's meter
   penalties apply. With a human host the host confirms or overrules each verdict.
3. Strength (hp) = 100 − 30 per lost threat − up to 45 for missing supplies (food months vs the stay, grain/budget
   vs 5) − 15 per meter at 0–1 (−5 at 2–3) − 10 if sickness outweighs medicine ± up to 10 for how well the survivors'
   abilities match the catastrophe's needs. ≥ 60 thrive, ≥ 25 survive barely, else fall.
4. Outside group: storm succeeds if their war + survival + numbers beat the defence meter + inside war (and costs the
   shelter 30 hp); a camp succeeds if their abilities match the catastrophe's needs well enough.
5. Winners: rescue — everyone inside; story — everyone inside if the shelter survives; rebirth — and a fertile
   man+woman pair inside; the traitor if it falls; the outside group if they win; the tyrant alone if ruling.
6. Goals (27, each world gets its own subset), bets (exiles: who stays inside, who is most useful), badges: most
   useful (contribution to threats), best speech (phone vote), schemer (2+ specials), prophet (best bets), against
   the odds (sickest survivor), audience favourite and best forecast (spectators).
7. Epilogue: chapters 3/6/9/12 months (Bunker, Office) or 1/5/10 years and a generation (Polis), built from the
   facts above with names; present tense in Russian so that no past-tense gender is needed.

## Phones and secrecy

- New phone view `hand` (party 1.6.0, `party/phone/index.html`): swipe-able cards with per-card buttons. Skins:
  `dossier` (Bunker), `tablet` (Polis, terracotta), `memo` (Office; falls back to the page's own look).
- Russian card texts use `{мужская|женская}` forms filled from the character's biology.
- The TV DOM never contains a hidden card: tested by rotating every player's hidden cards in memory and comparing the
  repainted TV screen, and by searching the TV DOM for hidden titles.
- «Next» on reveal steps is `room.nextVote` (closing it forces fresh views, so no phone keeps a stale button);
  «Ready to vote» is the game's own majority count, so the hand stays usable for vote cards during the discussion.
- Late joiners are spectators; lobby players can switch themselves to spectator. Spectators: 6 reactions (one every
  2 s per phone, max 8 on screen), bets, a favourite each round. They never vote in the game.
- Human host: `room.hostRole` (party 1.5); in the lobby the host's phone edits the game settings and starts the game;
  with «Human host» on, the host gets no character and a control panel during the game.

## Visual identity

Bunker: concrete wall, a pulsing amber lamp (red during threats, exiles, regime changes), hazard stripes, slow dust,
a vault door with a turning wheel; stamped paper cards; a green terminal log for the epilogue. Polis: a night sky with
a terracotta moon, a temple on the acropolis, columns at the sides, meander bands, red-figure style cards
(terracotta with black bands), shards dropping into an urn while people vote, a ring of the five regimes, a
kleroterion for lots, a parchment scroll for the chronicle; serif headings from the TV's own fonts. Office: night
open-plan floor, fluorescent strips (one flickers), monitors; sticky-note cards, a memo for the quarterly report.
Sounds are synthesised (siren, clank, geiger clicks; lyre, gong, horn, shards).

## Not verified / known issues

- Nothing was run on a real TV or real phones; all checks are Playwright (Chromium) with the Python hub and the C#
  hub of the shell on localhost.
- Balance is tuned by simulation (`B.finale` with random survivors: about two thirds of threats are overcome by
  random groups, fewer in Polis); real groups choose better, so the shelter may survive more often than intended.
- Serif headings in Polis depend on the TV having a serif font (Tizen falls back to its sans font).
- The phone page with the `hand` view must be 1.6 or newer: the `.tpk` ships it; a separate home hub needs updating.
- Spectators' «best speech each round» is a favourite-of-the-round pick (one tap), not a ranking.
- The e2e test loads the TV page over HTTP (as the `.tpk` shell does, `http://127.0.0.1:<port>/game/`), not from
  `file://`: headless Chromium keeps a `file://` page's localStorage unreliably (after a few hundred KB of writes,
  another page or a reload no longer sees the latest ones). The game rewrites its saved state only when it changed.
  The `.wgt` runs from the TV's own `file://`-like origin; a restart mid-game there was not tried on a real TV.
- Phone views stay well under the hubs' 16 KB limit: the biggest message the TV sent in the tests was about 4.3 KB
  (Russian); a custom event written by the human host is capped by the hub's 2 KB answer limit.
