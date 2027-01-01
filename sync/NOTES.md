# «Ассоциации-синхрон» / Think Alike — notes

A think-alike word game: the TV shows a prompt, every player types one word on their phone (party hub, the `text`
view), the TV reveals and groups the answers. 2–8 players (the remote can be one of them), anyone else watches.
`id` ThinkAlike, package `org.duntik.tvsync`, LG `com.duntik.lg.sync`, shell port 8820, test hub ports 8996 (en) /
8997 (ru).

```
game.json            id, names (ru/en), version 1.0.1, descriptions, repo
src/index.html       kit skeleton + one <script> per prompt file
src/engine.js        pure rules (global Sync, also a Node module): normalisation, typo distance, synonyms, grouping,
                     look-alikes, closeness, the prompt bank and deck, the four modes' scoring, merge votes, standings
src/prompts/         ru-1/2/3.js, ru-newyear.js, en-1/2/3.js, en-newyear.js (14 topics per language), synonyms.js
src/ui.js            app state (global Sy), game rules, sounds, the scene, home / how to play / settings / hub
                     address / game rules / categories
src/play.js          room, the step machine, phone views, merges and votes, «Next», host and spectators, the remote
                     keyboard, lobby / the game / kick / final screens
src/main.js, lang.js (EN/RU shim), party.js (copy of ../party/party.js, 1.8.0), tvkit.*, game.css, icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, test_typing.py (phones typing together, skewed clocks), common.py, screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

No content pack and nothing fetched at runtime except the hub. Phones use only views older than 1.8 (`text`,
`choice`, `message`) plus the host box (1.5) and the final vote (1.4), so any hub and phone page from 1.5 on works.

## Matching (`Sync.key`, `Sync.group`)

- **The shown form** (`clean`): one line, trimmed, inner spaces collapsed, at most 40 characters, a capital first
  letter; an all-caps answer is lowered first («ЯБЛОКО» → «Яблоко»).
- **The key**: lower case; ё → е; accents off (NFD, й protected); Latin look-alikes (a c e o p x y k m t h b) inside a
  word with Cyrillic letters → Cyrillic; every run of non-letters/digits → a space; English articles a/an/the dropped
  in a phrase; each word stemmed; the words joined with no space («Нью-Йорк» = «нью йорк» = «ньюйорк»).
- **Stemming**: Russian words of 4+ letters lose one ending from a list of noun/adjective endings (longest first),
  keeping 3+ letters («яблоко»/«яблоки» → «яблок», «мышь»/«мыши» → «мыш», «красный»/«красная» → «красн»). English:
  -ies → -y, -es after s/x/z/ch/sh, -s (not -ss), then a final e in words of 5+ letters («apples» → «appl»,
  «tomatoes» → «tomato»). Light on purpose: it merges forms, it does not know words («кот»/«кошка» only through the
  synonyms list).
- **Typos** (option, on): optimal string alignment distance (Levenshtein + a swap of neighbours) between keys, at
  most 0 for the shorter key up to 3 letters, 1 up to 7, 2 from 8; the first letters must be equal; keys with digits
  never count as typos. Groups are joined transitively (union-find). A group formed by a typo is marked; the TV shows
  its forms («Телефон ≈ Телифон»).
- **Synonyms** (option, on): `synonyms.js`, groups of words mapped to one key (endings don't matter).
- **Merges**: a list of key pairs per round; `judge` re-groups with them. Look-alikes (`lookAlike`): two groups whose
  keys of 4+ letters start one another, or whose closeness is ≥ 70 — offered once each by the TV.
- **Closeness** (hint mode): the shared letter pairs of the keys (Dice coefficient) × 0.85 + 5 % per common starting
  letter (up to 4), capped at 95 for different words; hot ≥ 60, warm ≥ 35, else cold. It is about spelling, not
  meaning — the README says «by their letters».
- Groups are sorted by size, then by the earliest seat; a group's word is its most common shown form.

## Scoring (`Sync.judge`, `Sync.apply`)

- **In sync / Chain**: the biggest group of 2+, if it is the only one that big — 3 points each; a tie for the top —
  2 each; any other group of 2+ — 1 each. Everyone answered the same: +2 each (Perfect sync). A player who scores in a
  third round in a row (and after): +1 (the streak counts scoring rounds; a round without points resets it).
- **Pair**: exactly two seats; a match (one group of 2) is +1 for both and counts for the goal (3/6, 5/10 or 7/14).
  Won as soon as the goal is reached; lost as soon as it can't be reached in the rounds left. Compatibility =
  matches / rounds played. No streak bonus.
- **Chain**: after each round the word of the top group (or of the first group of a tie) is added to the chain; the
  next prompt alternates ««X» — первая ассоциация» / «X и …» (EN «First thing you think of: “X”» / «X and …»). A round
  without a match empties the chain; the best length is kept.
- **Meet in the middle**: a round has up to 4 tries; a try matches when the biggest group has at least max(2, ⌈n/2⌉)
  players and is not tied; its players get 4/3/2/1 points by the try. A miss keeps the round; the next try's prompt is
  «Слово между «A» и «B»» with the words of the (up to 3) biggest groups; nobody answered → the same prompt again.
  Streaks change only when a round ends.
- The evening's score (`G.tonight`, `G.wins`) adds up games in the same room.

## The round on the TV

Steps in `G.step`: `intro` (2.6 s: the prompt card flies in; the phones show the prompt as a message) → `input`
(the text view with `timer` = the time left, or no timer; an answered phone gets «Answer received · answered k of n»
and «Change my answer»; the TV shows tokens: «writing…» / ✓; all seated players who are online have answered → the
reveal 0.7 s later; the time ran out → 1.3 s of grace for late submits) → `reveal` (flips from 0.7 s, one per
380–620 ms; the cards fly into their groups; +points and the banner 1.1 s later; «Next» 0.8 s after that) → the next
intro, or the final. The answers are in `G.step.ans` (TV memory + localStorage), never in the TV DOM before the
reveal (tested: changing them leaves the TV's HTML the same).

- **Cards**: absolutely placed, moved only with `transform` (the row while flipping, a fan per group after: a step of
  0.42 of the card width, a small rotation; only the front card of a group shows the word, the others their player's
  name). Card width from the field: up to 240 px, smaller for more players; the word's font from its longest word.
  Matching groups get a teal glow (an opacity-animated layer, not a box-shadow), the top group gold. A TV restart
  mid-reveal rebuilds the cards in their final places without transitions or flip sounds.
- **Merges**: a proposal `{a, b, aw, bw, by, voters, yes, no}` in the step. With a host online the host decides alone
  (the host's own proposal passes at once); otherwise the other online seated players vote, ⌈k/2⌉ yes of k passes,
  too many no fails; the remote decides at once. A merge re-judges the round and the cards fly to their new places.
- **«Next»**: the host's phone acts at once; otherwise each seated online phone toggles a vote, `Party.nextNeed(n)`
  pass; the remote always works. The final screen uses `room.voteButtons`.
- **Pause**: the timer stops (`G.left`), the phones' fields are locked in place (same view id); on resume a new view
  id with the time left (what was typed in the field before the pause is lost).
- **The remote player**: seat `tv`, no phone; an on-screen keyboard (RU 33 letters / EN 26 + hyphen, space, ⌫,
  Done) gets the focus while that player has to answer; a real keyboard's letters also type (desktop); the field shows
  dots only. After answering, «Change» brings the keyboard back.
- **Latecomers**: a phone joining after the start is a spectator; «Let me play from the next round» seats it at the
  next round (not in the pair mode, at most 8).
- **Leaving**: a seat removed mid-round drops its answer; a reveal is re-judged; fewer than 2 seats ends the game
  (in the pair mode as «a player left»).

## Not verified / known issues

- Nothing was run on a real TV or real phones. The text field relies on the phone's own keyboard; autocorrect is off
  in the field (`autocorrect="off"`), but some keyboards still suggest words.
- The stemmer is deliberately simple: it can merge different words that share a stem (rare with one-word answers),
  and it does not merge irregular forms («человек»/«люди», «mouse»/«mice»); the players can merge those.
- Typo tolerance may merge two real words one letter apart with the same first letter («коза»/«кора»); there is no
  «split» vote — switch typos off in the rules if it gets in the way.
- Closeness in the hint mode is by spelling only; meaning would need a word-vector model the TV does not have.
- The remote player's answer is typed on the shared screen; the letters are hidden, the focused key is not.
