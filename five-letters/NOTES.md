# «5 букв» — notes

Russian Wordle for the TV remote. Slug `five-letters`, id `FiveLetters`, version 0.1.0. No hub, no network.

## Files

```
game.json, src/index.html, src/game.js, src/game.css, src/icon.svg|png
src/words-answers.js   generated: FIVE_ANSWERS = {version, words[]}   (1309 answers, display spelling with ё)
src/words-guesses.js   generated: FIVE_GUESSES = {version, packed}    (4442 valid guesses, ё folded to е, 5 chars each)
words/answers.txt      SOURCE OF TRUTH for answers, one per line — edit by hand, then run tools/make_data.py
words/guesses.txt      source of truth for valid guesses
words/LICENSES.md      sources, versions, licences (+ the MIT text of Harrix/Russian-Nouns)
tools/derive_candidates.py -> tools/build_words.py (+ tools/curation.py) -> tools/make_data.py
tests/test_game.py     218 keyboard-only Playwright checks, writes shots/
tests/helpers.py       arrow-key typing helpers
```

## Rules as implemented

- 6 attempts, 5 letters, nouns only. Marking is exactly Wordle's: exact matches first, then remaining letters of
  the answer are handed out left to right, so a repeated letter is marked at most as many times as it occurs.
- **ё**: the keyboard is the standard 32-key ЙЦУКЕН without Ё. Everything is matched with ё folded to е
  (`актер` wins against `актёр`). The board shows what was typed (е); the result screen shows the proper
  spelling with ё. 50 of the answers contain ё.
- Three states are told apart by **shape as well as colour**: square = right place, circle = in the word but
  elsewhere, dark tile with a dim letter = absent. Settings offer a contrast palette (orange / blue).
- Keyboard: starts on «р» (centre), wraps in all four directions, keeps its column when moving between the
  staggered rows ("sticky column"), jumps to «Проверить» after the 5th letter (can be switched off), returns to
  the centre key after each accepted word. Back = delete a letter; red key = delete, green key = check.
  A key press during the reveal animation finishes the animation at once, so fast typists never wait.
  A real keyboard with a Russian layout also types (desktop convenience).
- Back on an empty row: straight to the menu if no attempt was made yet; otherwise a dialog. Games are saved
  after every attempt, so leaving loses nothing; free play also offers «Сдаться» (counts as a loss).

## Modes, storage (`TV.store`, prefix `tv.five-letters.`)

- `daily` `{day, answer, guesses[], status}` — the word of the day is
  `TV.shuffle(answers, TV.rng('five-letters-daily-v1'))[TV.dayNumber() % N]`: same for everybody on the same local
  date, no repeats for N = 1309 days. One game per day; a finished day reopens its result with a countdown to
  local midnight.
- `free` `{answer, guesses[], status, gaveUp?}` — random answer, never one of the last 300 (`recent`).
- `stats` `{daily: {...}, free: {...}}`, each `{played, wins, streak, best, dist[6], lastWinDay}`. The daily streak
  counts consecutive days won and is shown as 0 once a day has been missed.
- `settings` `{hc, auto}`; sound is the kit's own setting.

**Changing the lists**: adding or removing an answer reshuffles the daily sequence (future words change; a
game already saved for today stays valid only if its word is still the word of the day, otherwise today's daily
starts again). That is acceptable for a home game; if it ever matters, bump `DAILY_SEED` consciously instead.

## Word lists — how they were made, and how far to trust them

Sources and licences: see `words/LICENSES.md` (OpenCorpora via pymorphy3-dicts-ru, CC BY-SA 3.0;
Harrix/Russian-Nouns, MIT; hermitdave/FrequencyWords, CC BY-SA 4.0). The bundled lists are CC BY-SA derived data.

1. **Valid guesses (4442)**: every five-letter noun lemma that is in the nominative in OpenCorpora (singular, or
   plural for plural-only nouns like «сутки») and is not tagged as a name, surname, patronymic, place,
   organisation or abbreviation, united with the five-letter words of Harrix/Russian-Nouns, plus 22 common
   indeclinable nouns («метро», «какао»…). A short blocklist removes obscenities and slurs so the TV never
   "accepts" them. Inflected forms («книги») are not accepted — only dictionary forms, as in other Russian versions.
2. **Answers (1309)**: candidates had to be in BOTH dictionaries, nominative singular, without the
   informal/slang/archaic/erratum tags. 959 came from the subtitle frequency ranking; I read all of them and
   removed about 150 (vulgar, offensive, ethnonyms, religion, alcohol and drugs, grim words, obscure words, words
   that are not really nouns). Then I read the remaining ~2000 dictionary words that the frequency list had
   missed and hand-picked about 500 well-known ones, and added 22 indeclinables. Finally I read the complete
   resulting list once more and removed about 70 further words.
3. What is NOT verified: no second reader and no native-speaker playtest. The cut-off "a typical adult knows it"
   is my judgement; expect a few words that feel bookish («отрок», «сюита», «ферзь»)
   and possibly a few everyday words that are missing from the valid-guess list. Both are fixed by editing
   `words/*.txt` and running `python3 tools/make_data.py`.

## Verified (Chromium via Playwright, file://, 1920x1080, keyboard events only)

`python3 tests/test_game.py` — 218 checks pass: focus graph of every screen and dialog (every focusable
reachable, exactly one focus), keyboard wrap/sticky column/auto-jump, Back = delete, invalid/short/repeated
word handling, marking compared with an independent implementation on 4005 word pairs, free play win, loss,
give-up, resume after reload, daily: resume, win, one game per day, same word in a second browser profile,
400 distinct consecutive daily words, next-day streak, broken streak, daily loss, statistics and reset,
contrast palette, ё handling, no console errors, no network requests. Screenshots in `shots/` were inspected.

## Not verified / known issues

- Never run on the TV. Colour keys were exercised through `TV.press()` only (no desktop equivalent).
- The clock is the TV's local clock: changing the date gives another "word of the day".
- Focused letter keys overlap their neighbours' edge by ~3 px (76 px keys, 14 px gaps): 12 keys in a row do not
  fit otherwise next to the board. The focus ring itself is not weakened.
- Mouse clicks (debug only) on a letter do not jump to «Проверить»: the kit re-focuses the clicked element.
- No hub status in settings: this game does not use the hub.

## Kit observations (not changed; worked around here)

1. `onStageClick` re-focuses the activated element after its click listeners ran (TV.activate → el.click()),
   so a handler cannot move the focus elsewhere. Worked around by handling OK in the game screen's `onKey`.
2. Spatial navigation uses live rectangles, so during `tv-anim-rise` entrance animations the "nearest" element
   can differ from the settled layout (seen going Down from a wide tile to two tiles below). Fixed with
   `data-nav-down` on that tile.
3. `.is-good` / `.is-bad` are global state classes with backgrounds: do not reuse the names for text states.
4. `.tv-mt-*` has no effect on `.tv-lead` / `.tv-text` (their `margin: 0` comes later in the file).

## Новогодний режим (0.2.0)

- Плитка «Новогодний» на главном экране с 1 декабря по 15 января (по часам ТВ); в настройках «Новогодний режим: авто / всегда / выкл» и «Снег».
- 51 новогоднее слово в `src/words-xmas.js` (написаны вручную, к каждому — короткое пояснение на экране результата). Все слова сначала выпадают по одному разу, потом по новой.
- Своя статистика (вкладка «Новогодний»), «Сдаться» как в свободной игре.
- Снег — 36 точек за всеми экранами, только transform-анимации; в игре приглушён.
- Тесты: `tests/test_xmas.py` (49 проверок) + обновлённый `tests/test_game.py` (218).
