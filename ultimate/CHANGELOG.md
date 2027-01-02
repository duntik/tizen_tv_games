# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.1.0] — 2027-01-02

Infinite tic-tac-toe.

- «Infinite 3×3» (game rules → Game): each side keeps at most three marks; placing a fourth takes your oldest one
  off first, so it no longer counts for a line. The mark that goes with your move is faded and blinks in a dashed
  frame beforehand, on the TV and on your phone (the other side's next one is a little faded); when it goes it fades
  out on the TV and on the phones. The board never fills, so instead: a position seen for the third time is a draw,
  and so is move 60.
- «Ultimate infinite»: the same rule in each small board (three marks of each side per board, the oldest there
  vanishes), with the sending rule of Ultimate; a won board is closed; at move 200 the side with more small boards
  wins (equal: a draw).
- The computer plays both at all three levels; hard searches in slices between frames as before (in 3 × 3 it
  searches instead of the perfect play of the classic game).
- The move list strikes out the moves whose marks have gone; the final screen says why a game ended (a repeated
  position, the move limit).
- A host who is watching can take a free side from the phone («I want to play»); after a game has ended, a phone
  no longer takes the side of a player who left.
- Phones: the phone page draws the marks that vanish (`fade`, `fade2`, `gone` in the `ttt` board).

### По-русски

Бесконечные крестики-нолики.

- «Бесконечные 3×3» (правила партии → Игра): у каждого не больше трёх знаков; ставишь четвёртый — самый старый
  сначала исчезает и в линию уже не идёт. Знак, который исчезнет с твоим ходом, заранее бледнеет и мигает в
  пунктирной рамке — на телевизоре и на телефоне (следующий знак соперника — чуть бледнее); исчезая, он тает на
  телевизоре и на телефонах. Поле никогда не заполняется, поэтому: позиция, повторившаяся трижды, — ничья, 60-й ход —
  тоже ничья.
- «Ultimate бесконечные»: то же правило в каждом маленьком поле (по три знака каждого в поле, исчезает самый старый в
  этом поле), правило отправки — как в Ultimate; выигранное поле закрыто; на 200-м ходу побеждает тот, у кого больше
  полей (поровну — ничья).
- Компьютер играет в оба режима на всех трёх уровнях; сложный, как и раньше, считает порциями между кадрами (в 3 × 3 —
  поиском, а не безошибочной игрой классики).
- В списке ходов зачёркнуты ходы, чьи знаки исчезли; экран итогов говорит, почему партия кончилась (повтор позиции,
  лимит ходов).
- Ведущий, который смотрит, может с телефона занять свободную сторону («Хочу играть»); после конца партии телефон
  больше не занимает сторону ушедшего игрока.
- Телефоны: страница телефона рисует исчезающие знаки (`fade`, `fade2`, `gone` в поле `ttt`).

## [1.0.0] — 2027-01-02

First release.

- Ultimate tic-tac-toe for two: nine small boards in one big board; the cell you play sends the other player to the
  board in the same place; a won or full board is closed and being sent there gives a free move; three small boards
  in a row win; no open board left — a draw. Game rule «Won boards stay playable» (off by default).
- Each side — X and O — is a phone, the TV remote or the computer: easy (mostly random, takes a board now and then),
  medium (one move ahead: wins boards, blocks, avoids sending you where you can win) or hard (a Monte Carlo tree
  search in short slices between frames, about 0.7 s of work a move; perfect play in classic). Two people can share
  the remote. Without a hub the remote and the computer still play.
- On the TV: a page of squared paper, the big lines in marker, the small ones in pencil, crosses in blue ink and
  noughts in red; the boards you may play in lit with a glowing highlighter; a ring around the last move; a won board
  covered by its big mark as it is taken; the winning line drawn across the board; the move list, the sides with
  their boards and the evening's score.
- The hint for beginners (on by default): dots on the cells you may play, and the board your cell would send the
  other player to — dashed on the phone, in words on the TV.
- On the phones: the whole board in its 3 × 3 groups (cells of 40 px on a 390 px phone), only the lit boards can be
  played, tap to pick and tap again or «Place». Undo by agreement (asked on one phone, agreed on the other; at once
  against the computer). Spectators send reactions to the screen. A host on a phone sets the game and starts it.
- The remote: arrows move a frame over the cells that may be played, OK places; the Magic Remote can point at a cell.
- A move timer (off, 15, 30, 60 s): the phones count down from the hub's clock and never restart the countdown when
  the view is sent again; when time runs out the TV plays a random cell.
- Classic 3×3 for children. Rematch with the other side moving first, the evening's score, a TV or phone restart
  keeps the game. Smooth on weak TVs: the board is built once and only changed cells are touched; graphics levels
  (kit gfx.js) with nothing moving endlessly below «high», and the frame-time record on the TV's hub (`/perf`).
- English and Russian, English on first start; the choice is remembered.

### По-русски

Первый выпуск.

- Крестики-нолики Ultimate на двоих: девять маленьких полей в одном большом; клетка, куда ты пошёл, отправляет
  соперника в поле на том же месте; выигранное или заполненное поле закрыто, и если тебя отправили туда — свободный
  ход; три маленьких поля в ряд — победа; ходить некуда — ничья. Правило «Сыгранные поля тоже можно выбирать»
  (по умолчанию выключено).
- За каждую сторону — телефон, пульт или компьютер: лёгкий (почти наугад, иногда забирает поле), средний (на ход
  вперёд: берёт поля, мешает, не отправляет туда, где ты выиграешь сразу) или сложный (поиск по дереву методом
  Монте-Карло короткими порциями между кадрами, около 0,7 с работы на ход; в классике — без ошибок). Вдвоём можно
  играть за одним пультом. Без хаба пульт и компьютер всё равно играют.
- На телевизоре: лист в клетку, большие линии маркером, маленькие карандашом, крестики синей ручкой, нолики красной;
  поля, куда можно ходить, подсвечены маркером; кружок вокруг последнего хода; выигранное поле накрывает большой знак;
  линия победы через всё поле; список ходов, стороны с их полями и счёт вечера.
- Подсказка для новичков (включена): точки на клетках, куда можно ходить, и поле, куда выбранная клетка отправит
  соперника, — пунктиром на телефоне, словами на телевизоре.
- На телефонах: всё поле по группам 3 × 3 (клетки 40 px на телефоне шириной 390 px), нажимать можно только в
  подсвеченных полях; нажать — выбрать, ещё раз или «Поставить». Отмена хода по согласию (один просит, другой
  соглашается; против компьютера — сразу). Зрители шлют реакции. Ведущий с телефона настраивает и начинает партию.
- Пульт: стрелки двигают рамку по клеткам, куда можно ходить, OK ставит; указкой Magic Remote можно показать клетку.
- Таймер хода (нет, 15, 30, 60 с): телефоны считают по часам хаба и не начинают отсчёт заново, когда вид приходит
  повторно; время вышло — телевизор ходит в случайную клетку.
- Классика 3×3 для детей. Реванш, где первой ходит другая сторона, счёт вечера, перезапуск телевизора или телефона не
  прерывает партию. Плавно на слабых телевизорах: поле строится один раз, меняются только изменившиеся клетки; уровни
  графики (kit gfx.js), ниже «высокой» ничего не движется бесконечно; запись времени кадров на хабе телевизора
  (`/perf`).
- Английский и русский, при первом запуске — английский, выбор запоминается.

[1.1.0]: https://github.com/duntik/tizen_game_ultimate/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_ultimate/releases/tag/v1.0.0
