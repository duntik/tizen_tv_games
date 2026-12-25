# «Шифровки» / Codewords — notes

A word-association game for two teams for the Samsung Tizen TV game family. TV = the shared 5×5 board, turn,
clue, words left, timer; phones = the captains' secret key and clue input, the guessers' word buttons. Phones are
required (party hub). 4–24 players, at least 2 per team.

```
game.json                 id KodNames01 (10 chars, never change), name/name_en («Codewords»), version, descriptions, repo
README.md CHANGELOG.md    for the repository (English, then Russian)
src/index.html            kit skeleton
src/words.js              bundled word lists (GENERATED from tools/words.txt + words-en.txt)
src/core.js               pure logic: settings, season, deal, clue check, rules, paging (tested in Node)
src/ui.js                 home, how-to, settings, hub address, game options, festive decor, wordmark
src/play.js               room, lobby (teams, captains), phone views, round flow, board, result, match
src/main.js               start-up; ?hub=http://host:port overrides the hub for testing
src/game.css              ink-blue table with cream word cards; festive overrides at the end
src/icon.svg / icon.png   512x512
src/party.js tvkit.*      copies of ../party/party.js and ../kit
tools/words*.txt          THE content source (human-editable); tools/build_words.py -> words.js + pack json
packs/codenames_words.py  hub pack: serves packs/codenames_words.json (no network), validate() rejects junk
packs/codenames_words.json same data, same shape (version 1)
tests/                    run_all.sh (both languages), test_engine.js, test_pack.py, test_party.py, test_ui.py,
                          common.py, docs_shots.py (README screenshots), package.json (acorn, jsqr, pngjs)
docs/                     screenshots/*.png for the README, preview.png for the Apps2Samsung card
catalog/                  Apps2Samsung manifest + pull request text
shots/ dist/              test screenshots / build output (not in the repository)
```

## Rules as implemented (Russian edition terms: капитан, агенты, мирные жители, убийца)

- **Board.** 25 words, key: first team 9 agents, the other 8, 7 мирных жителей, 1 black card. The black card is
  «Убийца» in Классика and «Ловушка» in the kids and festive games (family with a child). The first team is random in
  the first round of a match, then alternates.
- **Clue.** The captain of the team on turn gets a `text` view with the key as one paragraph (own words in CAPITALS).
  Typed «море» -> a number step (1 … min(6, own words left), «∞ без счёта», «Другое слово»); typed «море 2» skips it
  (0 or ∞ = no limit). Checks: one word (hyphen allowed, no digits); a word on the board or a form of it (same stem of
  4+ letters, «волны» vs «волна») is refused; a word containing a board word, or a same-root word («ключик», «котёнок»,
  «мороз» vs «Дед Мороз», 3-letter stems only with a typical suffix so «лукавый» passes next to «лук») gives a warning
  with «Другое слово» / «Отправить «…»» — the captain can override, because the check is deliberately simple
  (it does not catch alternations like снег/снежный, and «левый» next to «лев» is a false warning).
- **Guessing.** Up to number + 1 words (∞ = no limit). Own agent: go on (until the limit); мирный житель or a
  rival agent: the turn passes; the black card: the team loses at once; opening the rival's last agent makes the rival
  win («gift»). At least one guess before «Закончить ход» (phone button appears after the first guess; TV button is
  disabled until then). Pause -> «Передать ход» passes the turn any time.
- **Who picks.** Rule chosen: *first tap with confirmation*. Any guesser of the team taps a word on the phone (6 words
  per page + «Ещё ▶ 1/4» + «Закончить ход»; 7 per page before the first guess); the phone asks «Открыть «…»?» and
  meanwhile the TV outlines the word and says «Аня выбирает «Ключ»». The first confirmed tap wins; everyone else's
  half-done confirmation is dropped (new view ids). Setting «Выбор слова на телефоне: с подтверждением / сразу».
  The host can always pick with the remote: OK on a card -> «Открыть «…»?» dialog.
- **Clue spoken aloud** (fallback when the captain's phone misbehaves): TV button «Подсказка вслух» during the clue
  phase -> pick 1–6 / ∞ on the TV; phones show «ВСЛУХ · 2».
- **Timer.** Options «Время на угадывание: без таймера / 60 / 90 с / 2 / 3 мин»; counted on the TV from the clue; time
  up -> the turn passes. Captains are not timed. Pause stops the clock. (Phone view timers are not used: they would
  lock the phone and restart with every new page.)
- **Match.** «Матч до 1 / 2 / 3 побед». Result after each round: the whole key on the board (opened cards plain,
  unopened hatched), how it ended, match score, «Лучшая подсказка» (most own words in one turn). «Следующий раунд»
  rotates captains (setting «Капитаны: меняются каждый раунд / постоянные»); at the target -> «Матч за красными» and
  «Новый матч».
- **Lobby.** QR + code; phones choose «Красные» / «Синие» / «Хочу быть капитаном» (or «Не хочу быть капитаном»);
  players without a team are placed in the smaller team at the start; a team without a captain gets its first member.
  On the TV: OK on a player -> «В красные», «В синие», «Сделать капитаном», «Удалить из игры»; «Случайные команды».
  Start needs 4 players and 2 per team (after placing the free ones).
- **Not implemented:** «Дуэт» (co-op) and «Картинки» (no image set we could ship without copyright problems);
  the "captains look at the key on the TV" fallback (skipped as the brief allowed); a daily mode (does not fit a team
  game); majority voting for picks.

## Robustness

- **Secrecy.** The key lives only in `G.R.key` (JS memory and `TV.store`). A closed card on the TV has exactly the
  class `cn-card` — the colour class `cn-k-*` is added only when the card is opened (tested: the count of `cn-k-` in
  the whole TV HTML equals the number of open cards). The whole key is drawn only on the result screen. Only the two
  captains' phones ever get key text (tested on every phone, at the start and mid-round).
- **Phones.** Every phone always shows `viewFor(id)` derived from the state; `sync()` sends it only when it changed,
  with a new id `v<page nonce>-<counter>` (a TV restart never reuses an old id). Phone reload: the hub returns the
  current view (tested). Late joiner mid-round: put in the smaller team, gets the right view (tested). Captain leaves
  or is kicked mid-round: the next team member becomes captain and gets the key (tested).
- **TV restart.** Game state in `TV.store('party')`; «Играть» says «Продолжить: раунд N · счёт · код», the room
  resumes and the board opens by itself; phones get their views again (half-done confirmations are dropped) (tested).
- **Hub unreachable.** «Играть» explains why and offers «Проверить снова» / «Адрес хаба» (tested; only `/health` and
  `/packs/codenames_words.json` are requested without a hub).
- **Words.** No repeats across recent games: the last 400 dealt words are remembered (`TV.store('recent')`) and fresh
  words are preferred, then the longest-unplayed ones (tested: 10 classic games / 5 festive games without a repeat).
  No two same-root words on one board («шар» + «шарик»). Settings «Забыть сыгранные слова».

## Festive mode («Новогодние шифровки»)

- Home tile 1 Dec – 15 Jan by the TV clock (test hook `window.CN_TODAY`), or always / never via Settings «Новогодний
  режим: авто / всегда / выкл»; «Снег» on/off. Tile text «Праздничные слова — сюрприз», no examples anywhere
  (tile, set description, settings, options — tested).
- Festive board: 16 festive + 9 classic words by default (more varied clues), or «только праздничные» in the options.
- Look: gold accent, garland, 42 CSS snowflakes (transform only, `pointer-events: none`, behind every screen — tested
  that the snow never covers a control), greenish card frames. The snow shows on menus and in the festive game only.

## Content

`tools/words.txt` — written for this game, not copied from any published word list:

| set | words | what |
|---|---|---|
| Классика | 660 | concrete nouns; ~250 chosen for double meanings (ключ, коса, лук, кран, замок, молния, лист, мышь, ручка, гриф, рысь, норка, клуб, бор, марка, корень, ствол, клетка, рукав, пробка, пломба, стрелка, титан, фокус, кадр, канал, гребень, весы, лента, лава, пачка, проводник, роман, форма, цилиндр, эфир, ток, икра, лама, ласка, такса, пик, орган, раковина, рожок, шайба, горка, шашка, хлопок, …) + animals, places, people, transport, things, food, nature |
| Детский | 323 | simple words a 6–8-year-old knows (animals, food, home, toys, fairy tales, nature, clothes) |
| Новогодний | 196 | the festive set (seasonal) — contents intentionally not listed here either |

Family filter: no alcohol (the New Year set has no champagne), no guns/bombs, no death/blood words; fantasy weapons
only (меч, щит, стрела, шпага). `validate()` of the pack rejects such roots, duplicates, non-Russian text, three-word
cards, cards over 16 letters, sets under 60 words. Words I was less sure about for a family table and kept: «мумия»,
«скелет», «призрак», «ведьма» (fairy-tale/Halloween level), «кабан», «клык», «жало».

The owner can add words without rebuilding the TV app: edit `packs/codenames_words.json` on the home server (or
`tools/words.txt` + `python3 tools/build_words.py`), then `POST /packs/codenames_words/rebuild`. The game loads
`Party.pack('codenames_words', bundled, cb, {version: 1})` and checks the shape itself (falls back to bundled).
No Wikidata/Wikipedia: there is no internet source of good game words; the pack builder makes no network requests.

## Research (sources) and what was taken from them

- Rules of the 2015 word-association board game this genre comes from (its English Wikipedia article): 5×5 board, one-word clue + number, cannot be or
  contain a board word, at least one guess, up to number + 1, bystander or rival agent ends the turn, assassin loses,
  a team can win on the rival's turn; Pictures (5×4, 200 picture cards) and Duet (co-op) variants.
- Rules of its Russian edition (igroved.ru/rules/2308.pdf): terms капитаны / агенты / мирные жители /
  убийца, 9/8/7/1, forms of a codename and parts of compound codenames are banned while visible (СВЕТ -> «светлый»),
  foreign words only if common in Russian, 0 and «неограниченно».
- Designer interview (tabletopgaming.co.uk): the game plays differently per language —
  English has many short words with many meanings; Czech/Russian are inflected — hence the stem-based clue check and
  the emphasis on Russian homonyms in the classic list.
- A paper on clue-giving with language graphs and word embeddings (arXiv 2105.05885): good clues rest on semantic
  relations, notably polysemy — the reason the classic list is built around words with several meanings.

## Hub limitations worked around

- No grid/table view on the phone: the captain's key is grouped by colour as text (`message` view keeps line breaks;
  the `text` view prompt does not, so there the key is one paragraph with the own words in CAPITALS).
- `choice` shows at most 8 buttons -> paged words with «Ещё ▶ 1/4».
- Each view accepts one answer -> every change of a phone screen is a new view id; the same error twice is forced to a
  new id so the captain can type again.
- Hidden `[hidden]` elements with a `display` class (kit `.tv-chip`, `.tv-btn`) stay visible — game.css adds
  `.tv-stage [hidden] { display: none !important; }`.

## Verified (browser only — not on a real TV)

`sh tests/run_all.sh` — see the final report for numbers. Nothing was run on the TV.

## Languages (BRIEF3, December 2026)

- English and Russian. First start = English (kit 1.3 `TV.lang`, shared by all games); `TV.langButton()` on the home
  screen (under the stats) and in Settings (under the side panel). OK saves and reloads. `?lang=ru|en` overrides.
- All strings via `TV.L(ru, en)`; team names Red / Blue, Assassin / Trap, English plurals; the phone key and clue
  input in English.
- Content: `tools/words-en.txt` — own English lists (not a translation): Classic 557 (many words with several
  meanings: bank, bat, bark, spring, pitch, seal, crane, mole, organ, trunk, plus animals, places, characters, things),
  Kids 226, Christmas 121 (description without examples). Family filter as in Russian (no alcohol, guns, bombs,
  gambling; fantasy weapons only). `build_words.py` builds them into `CN_WORDS.en` and the same pack
  `codenames_words` (`"en": {sets, words}`); `validate()` checks both languages.
- Clue check in English: board words refused, forms (`waves` ~ `wave`, English endings -s/-es/-ed/-ing/-er/-y…)
  refused, same-root/containing words (`piglet`, `snowman`, `pole` vs «North Pole», `bearable`) warned with override.
  Simple by design, like the Russian one (`kitten` next to `cat` is not caught).
- Tests: `tests/run_all.sh` runs everything with `GAME_LANG=en` (hub 8964) and `GAME_LANG=ru` (`?lang=ru`, hub 8965).
  `test_ui.py` [L] has the language checks. Screenshots `shots/en-*.png`, `shots/ru-*.png`.
- Known: a match saved in one language and resumed in the other keeps the board words of the old language.

## Release 1.0.0 (December 2026, BRIEF4)

- Repository `duntik/tizen_game_codewords`. **English name «Codewords»** everywhere in English text (title, wordmark
  CODE/WORDS, festive tile «Christmas Codewords», hub dialog, README, catalog): the other name is a trademark of
  another company. **Russian name «Шифровки»** for the same reason (title, one-line wordmark ШИФРОВКИ, festive tile
  «Новогодние шифровки», hub dialog, phone header, README, `game.json`). Internal ids stay as they were so saved data
  and the hub pack keep working: folder `codenames/`, storage id `codenames`, game id `codenames`, pack
  `codenames_words`. The English Settings text no longer shows the pack file name.
- Clean-up: removed the old LG `.ipk` from dist/, `__pycache__`, the dependency on ../quiz/tests/node_modules (tests
  have their own `package.json`; `run_all.sh` runs `npm install` once and exits 1 when a test fails).
- `python3 tests/docs_shots.py` (hub on port 8966) makes `docs/screenshots/*.png` and `docs/preview.png` with English
  player names. Re-run it after visual changes.
