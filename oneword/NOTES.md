# «Одно слово» / One Word — notes

A story game: 2–8 players take turns adding one word (or up to 2–3, or a sentence, or a line) to one story from their
phones (party hub, the `text` view with punctuation keys), the TV shows the story as a typewritten book page, reads it
aloud at the end, runs the votes and keeps the story on the hub for the phones (`/story/<id>`). 2–8 writers (the remote
can be one of them), anyone else watches. `id` WordByWord (Tizen wants 10 letters), package `org.duntik.tvoneword`, LG
`com.duntik.lg.oneword`, shell port 8821, test hub ports 8986 (en) / 8987 (ru).

```
game.json            id, names (ru/en), version 1.0.0, descriptions, repo
src/index.html       kit skeleton + one <script> per genre file
src/engine.js        pure rules (global OneWord, also a Node module): the genre registry, parsing a turn into tokens,
                     capitals and quotes, the family filter, secret words (dealing, finding forms), rhymes, turns and
                     time-outs, leaving, the end (guesses, «natural?», tally, best-word candidates, an automatic title,
                     the pieces of the kept story), standings
src/genres/          fairy.js detective.js horror.js scifi.js newyear.js romance.js absurd.js kids.js (ru + en each),
                     words.js (general secret words)
src/ui.js            app state (global Ow), game rules, sounds, reading aloud (speechSynthesis + karaoke), the scene,
                     icons, home / how to play / settings / hub address / game rules / genres / stories / story
src/play.js          room, the step machine, phone views, votes, host and spectators, the remote keyboard, the book
                     (typing, sliding), lobby / the game / kick / final screens, keeping the story on the hub
src/main.js, lang.js (EN/RU shim), party.js (copy of ../party/party.js, 1.9.0), tvkit.*, game.css, icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, common.py, screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

No content pack and nothing fetched at runtime except the hub. Needs from the party family (all of 1 January 2027):
the phone page's `text` view fields `keys`, `autocap`, `book`, `pocket` and the message/choice `link` (an older phone
page simply shows no keys, no pocket and no button — the player can type punctuation, the text carries the story);
`room.story()` of party.js 1.9.0 and the stories of hub 1.5.0 (an older hub: the final screen says it can't keep the
story; the story is still on the TV under «Stories»).

## A turn (`OneWord.parse`, `check`, `play`)

- **Tokens**: words (letters Latin / Cyrillic / accented, digits, inner `-` and `'`), punctuation `. , ! ? … : ; — « »
  “ ” " ( )`, `¶` (the «New paragraph» key) = a paragraph; everything else is dropped. `...` → `…`; `--`, `–` and a
  lone `-` → `—`; no `..` or `,,`, at most three `!`/`?` in a row.
- **Checks**: words per turn (1–3, a sentence or a line: at most 25, in «Consequences» / «Rhymes» at least 2), a word
  of at most 30 letters, the family filter; a refused turn gets a new text view with the reason in its kicker (the
  field is empty again).
- **Adding**: a capital at the start of the story, after `. ! ? …` and after a paragraph; `"` opens or closes by the
  quotes still open (RU «», EN “”); a paragraph never twice; a sentence turn gets its full stop. In «Rhymes» every turn
  is a line (a capital, then a line break; every 4 lines a stanza).
- **Spacing** (`OneWord.space`): no space before `. , ! ? … : ; ) » ”`, none after `« “ (`; a dash has spaces.
- **Time-out**: the timer of a turn = the timer (10–60 s) for one word, +5 s per extra word, ×3 for a sentence / a line;
  after it (+1.3 s grace) the TV adds a random filler word (marked, grey italic) or «…» («…» always in the sentence
  modes). A writer who is offline is skipped after 15 s (also without a timer).
- **Leaving**: the player's words stay; their future turns are taken out of the total; if it was their turn, the next
  player goes on. Fewer than two writers → the story ends.

## Secret words, rhymes, the family filter

- **Dealing**: from the genre's words + the general list, shuffled with the game's seed, all different by their stem;
  2 each in «Secret words», 1 each with the keyword twist, none for the remote player (everyone would see them).
- **Found** (`usesWord`, `sameWord`): a word of the turn with the same stem, or one stem starting the other (4+ letters,
  at most 3 more) — «пингвин» = «пингвинами», «penguin» = «penguins»; a phrase needs all its words in order. Only the
  owner's own turn counts (+1). The token is remembered for the end.
- **Guesses**: right guesses +1 each; the author +1 when at most ⌊voters/2⌋ found them. **Natural?**: yes from at least
  ⌈n/2⌉ of the others → +2. **Best word**: +1 in a game with a score.
- **Rhymes** (`rhymes`): by the ending from the last vowel (from the one before it when the word ends in a vowel), or the
  same last three letters, or the same last two letters ending in a vowel; the same word / form is not a rhyme. By
  spelling, not by sound or stress — good enough for «кот / рот», «мечта / красота», «moon / spoon», «day / play».
- **Family filter** (`rude`): roots of Russian and English swear words on the folded word (lower case, ё → е, Latin
  look-alikes → Cyrillic, repeated letters also once), with anchors so that look-alikes pass: «мудрый», «сукно»,
  «хулиган», «небо», «себе», «мандарин», «cockroach», «Scunthorpe», «shiitake»… (the lists are in test_engine.js).
  On by default; it also checks the titles.

## The TV

- Steps in `G.step`: `intro` (2.8 s + 40 ms per letter of the opening, at most 8 s) → `turn` (one per turn) → `read` →
  `guess` (per used secret word, 20 s, the answer for 3.2 s) → `natural` (per used keyword, 15 s) → `title` (40 s) →
  `vtitle` (25 s) → `vword` (25 s) → the final. Every vote ends early when all online phones have voted; a phase with
  nothing to ask is skipped (one title: no vote; no phone online: the TV's own title).
- **The book**: one span per token, words underlined (`border-bottom`) in their author's colour, the opening in italics;
  new tokens type out letter by letter (45 ms, faster when many wait) behind a blinking caret; the text slides up with
  `transform` when it fills the page (the ruled lines move with it — a background on the text). Nothing is re-rendered:
  a new token is appended; a TV restart (or the end) lays the story out at once. «Consequences» shows folded strips
  (the last 7, width by length, only the last word of the last one).
- **Reading**: the story in sentences (`Ow.chunks`), one `SpeechSynthesisUtterance` each with a voice whose `lang`
  starts with the game's language (a local one first); the words light up by `onboundary` (by the char index), else by
  an estimate from the word's length until the first boundary comes; speech that never starts (2.5 s) or has no voice
  → the same karaoke on a timer. The step also ends by itself after 1.8 × the estimate + 12 s.
- **Keeping the story**: at the final the TV builds «story 1» (`OneWord.pieces`: paragraphs of `[text, author]`,
  authors with colours, title, genre, mode, best word, the scores as a note), keeps it on the TV (the last 20) and sends
  it with `room.story()`; on success the final screen shows the QR code of `http://<hub>/story/<id>` and every phone a
  «Open the story» `link`. A network failure is retried 3 times; an old hub → a note.
- **Performance** (weak TVs): the book, the strips and the side change only their own nodes; animations are transform /
  opacity only (the caret blink, the lamp breathing, the pop-ins); no blur or filters; the timer bar is a transform;
  reactions are a few absolutely placed pills.

## Not verified / known issues

- Nothing was run on a real TV or real phones. The voice depends on the TV: Tizen's web engine may have no
  speechSynthesis (then the karaoke runs alone); on webOS the voices vary by model and region.
- Rhymes are judged by spelling only; stressed vowels are not known («за́мок / замо́к»).
- The family filter is a list of roots: new slang and creative spellings get through; it may refuse a rare innocent
  word — switch it off in the rules if it gets in the way.
- A phone page older than 1 January 2027 shows no punctuation keys, no pocket of secret words and no «Open the story»
  button (the story link still works from the TV's QR code).
- The cloud hub keeps stories as their own Durable Objects for 90 days; it has to be redeployed to have them.
