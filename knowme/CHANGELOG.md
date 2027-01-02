# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.0.0] — 2027-01-02

First release.

- A party game about each other for 2 to 8 players on phones: the TV asks a question about one of you, the hero of
  the round answers in secret, the others guess the hero's answer; the cards flip on the TV — the hero's first, then
  every guess — and the right ones glow and scatter hearts.
- Four modes: **Party** (a rotating hero, 1–3 laps, 2 points a right guess), **Couple** (exactly two: both answer
  about themselves and guess the other every question, a point a right guess, «same taste ♥», the compatibility in
  per cent and a verdict at the end), **Who said it?** (3 or more: anonymous answers on postcards, guess the authors,
  2 points each), **Scale** (the hero on a 1–10 slider, the others guess: 3 / 2 / 1 points by closeness).
- Free-text answers compared after normalisation — case, ё/е, punctuation, endings, little words («на море» =
  «море», «the sea» = «sea»), Latin look-alike letters, accents — with typos forgiven (an option), synonyms (words
  and phrases, number words) and the same words in another order. A close answer («pizza» for «pineapple pizza») is
  marked ≈ and the one the question is about accepts it on the phone («≈ Accept»), or any other guess; the remote
  can decide for a hero without a phone.
- 478 questions per language (Russian and English) in 12 topic files — couples, friends, family and kids, childhood,
  food, travel, dreams, «What if…», films and music, work and study, funny, New Year — 76 of them 1–10 scales,
  options on many. Family-friendly by default; «Grown-ups only» adds 18 deeper couple questions (nothing rude). Topics
  and depth (light / medium / deep / any) are remembered; the TV does not repeat a question until every fitting one
  has been asked (the ids only, with «Forget asked questions» in Settings).
- On the TV: a warm evening room — a garland of bulbs, soft lights, the question on a postcard with a stamp,
  polaroids of the players, answer cards that flip, hearts and sparks on a match, a wooden ruler for the scale, the
  scores, and the final awards («Knows … best», «Mystery of the evening», «An open book», «Scale sniper»).
- On the phones: big fields and options, «You're the hero of the round», the couple's two steps, the who-wrote-it
  picks, a new slider view for the scale (party phone page, below), «Change my answer», the hero's accept buttons.
  Typing is never interrupted by the others' answers and every countdown ends with the TV's (the 1.9.0 addendum).
- A host on a phone (rules, start, «Next»), spectators with reactions who can join from the next question, a player
  on the remote (the TV keyboard with the letters hidden, options, numbers, names), pause, +15 / +30 s, remove a
  player, a TV restart keeps the evening (a question in progress is asked again).
- Privacy: the answers live only in the memory of the TV page (and the hub's current views until the room closes);
  the saved evening, the statistics and the no-repeat memory hold no answers and no names.
- Graphics levels (kit gfx.js): the garland and the lights move only at «high» and rest while the cards flip; fewer
  hearts at «low», the fewest at «min»; the frame record goes to the hub (`/perf`).
- In the Samsung shell build (port 8823) and the LG build (`com.duntik.lg.knowme`, its own hub service).

### Party phone page (2 January 2027)

- The `scale` view: a 1–10 slider with a big number, a row of values to tap and labelled ends; an update waits while a
  finger is on the slider. `party.js` and the hubs are unchanged.
