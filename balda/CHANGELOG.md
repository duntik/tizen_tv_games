# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.0.0] — 2027-01-02

First release.

- Balda on a 5 × 5, 6 × 6 or 7 × 7 board with a random common noun of that length in the middle row; one new letter a
  move, a word traced through neighbouring squares (no diagonals, no square twice) that uses it; points = its letters.
  The game ends when the board is full or everyone has passed twice in a row.
- 2–4 players; each one a phone, the remote (several people can share it) or the computer: easy (short common words),
  medium (middling ones), hard (every square, letter and path searched, the longest word it knows). The search runs in
  slices between frames.
- Dictionaries: Russian, 48 368 nouns in the nominative singular (ё = е), and English, 24 355 nouns; no names, places,
  plurals or rude words. The dictionary can differ from the menu language.
- A word the dictionary doesn't know: «Does it count?» — the other players vote on their phones (or the TV decides);
  accepted words are remembered on the TV (Settings → Accepted words). Or «never count»: the dictionary only.
- Phones: the party phone page's grid view with the new skin «balda» — tap a square, pick the letter, slide a finger
  over the word (or tap its letters), Done / Reset; the phone says at once why a path doesn't work, and the TV's reason
  (not in the dictionary, already played) comes back with the word kept to change. An update of the view waits while a
  finger is on the board or a key.
- The remote: arrows over the squares, OK, a letter picker, the word marked with arrows and OK; the Magic Remote
  pointer clicks squares.
- The TV: wooden tiles on green baize, each player's letters dotted in their colour, the traced word drawn in and
  shown over the board, the new letter ringed, the players' word lists with points, «Replay» of the last move; hints,
  undo by agreement, a move timer (60/90/120 s, a skipped move when it runs out; the phones' countdown keeps to the
  TV's), pause, the evening's score, rematch; a host on a phone; spectators with reactions.
- Graphics levels (kit gfx.js) with the frame monitor and `/perf`; measured smooth at «low» with the CPU slowed 6 ×.
- English and Russian; English on first start.

### По-русски

Первый выпуск.

- Балда на поле 5 × 5, 6 × 6 или 7 × 7 со случайным частым существительным в среднем ряду; за ход одна новая буква и
  слово по соседним клеткам через неё (без диагоналей, без повторных клеток); очки — число букв. Игра кончается, когда
  поле заполнено или все пропустили ход по два раза подряд.
- 2–4 игрока; каждый — телефон, пульт (можно нескольким на одном) или компьютер: лёгкий (короткие частые слова),
  средний (слова средней длины), сложный (перебирает все клетки, буквы и пути и берёт самое длинное известное слово).
  Перебор идёт порциями между кадрами.
- Словари: русский — 48 368 существительных в именительном падеже единственного числа (ё = е), английский — 24 355; без
  имён, городов, множественного числа и грубых слов. Словарь можно выбрать отдельно от языка меню.
- Слова нет в словаре: «Засчитать?» — остальные голосуют на телефонах (или решает телевизор); принятые слова телевизор
  запоминает (Настройки → Принятые слова). Или «не засчитываются» — только словарь.
- Телефоны: вид `grid` страницы телефона с новой обложкой «balda» — нажми клетку, выбери букву, проведи пальцем по слову
  (или нажимай буквы), «Готово» / «Сброс»; телефон сразу объясняет, почему путь не подходит, а ответ телевизора (нет в
  словаре, уже было) приходит обратно, и слово остаётся, чтобы его поправить. Пока палец на поле или на клавише,
  обновление экрана ждёт.
- Пульт: стрелки по клеткам, OK, выбор буквы, слово отмечается стрелками и OK; указка Magic Remote нажимает клетки.
- Телевизор: деревянные фишки на зелёном сукне, буквы игроков с точкой их цвета, составленное слово прочерчивается и
  показывается над полем, новая буква обведена, списки слов игроков с очками, «Повтор хода»; подсказка, отмена хода по
  согласию, таймер хода (60/90/120 с; не успел — ход пропущен; отсчёт на телефонах совпадает с телевизором), пауза,
  счёт вечера, реванш; ведущий с телефона; зрители с реакциями.
- Уровни графики (kit gfx.js), монитор кадров и `/perf`; плавно на «низкой» при процессоре, замедленном в 6 раз.
- Английский и русский; первый запуск — на английском.
