# Ultimate Tic-Tac-Toe

Tic-tac-toe grown up, for Samsung Smart TVs (Tizen) and for two players. The big board is three by three, and each of
its squares holds a small board of three by three. Win a small board and it is yours; get three small boards in a
row and you win. The catch: the cell you play sends the other player to the board in the same place — so every move
is also a choice of where your opponent plays next. Play from two phones, on the TV remote, or against the computer
(easy, medium, hard). A classic 3 × 3 mode is there for children and a warm-up, and two «infinite» games where your
oldest mark vanishes when you place a fourth.

The board is a page of squared paper on a walnut desk: the big lines drawn with a marker, the small ones in pencil,
crosses in blue ballpoint and noughts in red; the board you may play in is lit with a yellow highlighter.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- Two sides, X and O. Each side can be a **phone**, the **remote** or the **computer** (easy, medium, hard): choose in
  the lobby by pressing OK on a side. Two phones, one person on the remote against the computer, two people sharing
  the remote — as you like. X moves first; in a rematch the other side moves first.
- **Where to play:** the first move may go anywhere. After that, the cell you play decides the board the other player
  must play in: play the top right cell of a small board, and they play in the top right board. The board (or
  boards) you may play in is lit with a glowing yellow frame on the TV and on the phone.
- **A won or full board is closed.** Sent to a closed board, you may play in any open board (they are all lit).
  With the game rule «Won boards stay playable» (off by default) a won board stays open while it has free cells.
- Three in a row inside a small board wins it: a big cross or nought covers it. Three small boards in a row — across,
  down or diagonally — win the game, and the line is drawn across the board. No open board left and no line: a draw.
- **The hint** (on by default, for beginners): the free cells you may play are dotted, and the cell you pick shows
  where it would send the other player (a dashed frame, and a line of text on the TV and the phone).
- **Undo:** «Undo my move» on a phone asks the other player, who agrees on their phone (both press undo). Against the
  computer, or two people on one remote, it is immediate. Undo takes back your last move and anything after it.
- **Timer** (off by default; 15, 30 or 60 s a move): when the time runs out, the TV moves for the player into a
  random cell. Phones count down from the hub's clock, so they end together with the TV.
- The TV keeps the evening's score; the final screen has **Rematch**, **Sides** and **Menu** — also from the phones.
- **Classic 3×3** (game rules): one board, three in a row wins. The hard computer never loses it — try for a draw.
- **Infinite 3×3** (game rules): each side keeps at most three marks. Place a fourth and your oldest vanishes first,
  so it no longer counts for a line; the one that goes with your move blinks, faded, in a dashed frame beforehand. The
  board never fills: a position seen three times is a draw, and so is move 60.
- **Ultimate infinite**: the same rule in each small board (three of each side per board), with the sending rule of
  Ultimate. A won board is closed. At move 200 the side with more small boards wins.
- Graphics (Settings): auto, high, low or minimum. Auto starts at low on a TV and gets simpler by itself if frames
  come slowly; press 0 three times on the remote for a frame counter.

## Screenshots

| | |
|---|---|
| ![Late in a game](docs/screenshots/02-play-en.png) | ![A small board won](docs/screenshots/06-board-won-en.png) |
| ![Three boards in a row](docs/screenshots/07-win-en.png) | ![The final screen with the evening's score](docs/screenshots/08-final-en.png) |
| ![The lobby: who plays X and O](docs/screenshots/05-lobby-en.png) | ![The computer thinking](docs/screenshots/12-computer-en.png) |
| ![The game in Russian](docs/screenshots/10-game-ru.png) | ![Classic 3×3](docs/screenshots/13-classic-en.png) |
| ![No hub: the remote and the computer](docs/screenshots/15-lobby-nohub-en.png) | ![Infinite 3×3: the blinking mark goes next](docs/screenshots/16-infinite-en.png) |
| ![Ultimate infinite](docs/screenshots/18-uinfinite-en.png) | ![Infinite 3×3 in Russian](docs/screenshots/19-infinite-ru.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="Aiming on the phone: the dashed board is where the other player goes"> <img src="docs/screenshots/09-phone-sent-en.png" width="270" alt="Sent to one board: only its cells can be played"> <img src="docs/screenshots/11-phone-undo-ru.png" width="270" alt="Asked to undo a move"> <img src="docs/screenshots/14-phone-classic-en.png" width="270" alt="Classic 3×3 on the phone, with the move timer"> <img src="docs/screenshots/17-phone-infinite-en.png" width="270" alt="Infinite 3×3 on the phone: the blinking mark vanishes with your move">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `UltimateTT.tpk` from the latest [release](https://github.com/duntik/tizen_game_ultimate/releases/latest).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install UltimateTT.tpk --tv <TV IP>
   ```
3. Open **Ultimate Tic-Tac-Toe** from the TV's app list.

`UltimateTT.wgt` in the same release is the plain web app. The remote and the computer play the same; phones then
need a Party Hub (`party/server.py`) running on a computer in your home network.

An LG webOS build (`com.duntik.lg.ultimate`, with its own hub service on the TV) is made by `lg/build.py`.

## Phones

Press **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be
on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. The first two phones take the phone sides; any more watch and send reactions to the screen, and can take a
side that is free («I want to play»). A phone that locks or reloads gets its board back.

On your turn: tap a cell to pick it (only cells in the lit boards can be played), then tap it again or press
**Place**. The board fits a phone 390 px wide with cells of at least 36 px.

**The host:** any player can press «Become the host» on the phone in the lobby. The host changes the game, the hint,
the timer and the opponent from the phone, and starts the game.

**The remote:** in the lobby OK on a side changes it (phone, remote, computer: easy, medium, hard), **Swap** swaps the
sides, **Rules** opens the game rules. When the remote plays, the arrows move a frame from cell to cell (only over
cells that may be played) and OK places the mark; the LG Magic Remote can point at a cell. Right or Down off the board
goes to the buttons (**Undo move**, **Agree to undo** when a phone asks, **Menu**). Back opens the pause menu (rules,
remove a player, end the game); Play/Pause pauses the game.

**Without a hub** (the `.wgt` with no server, or the hub switched off) the game still plays: the remote against the
computer, or two people on one remote.

**The TV stays awake while you play (`.tpk`):** each move or button press on a phone, a new player joining or a key
on the remote keeps the TV's screensaver away for the next 10 minutes. When nobody has done anything for 10 minutes,
the TV's own screensaver comes as usual.

## Languages

English and Russian. The game starts in English; switch with the **Language** button on the home screen or in
Settings. The TV remembers the choice; the phones follow it.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py ultimate                                  # ultimate/dist/UltimateTT.wgt
python3 tools/build_shell.py ultimate                          # build/shell/ultimate/ (C# project)
dotnet build build/shell/ultimate/TvShell.csproj -c Release    # the .tpk
python3 lg/build.py ultimate                                   # lg/dist/com.duntik.lg.ultimate.ipk
```

GitHub Actions runs the same steps and commits `shell/dist/ultimate.tpk` and the LG package. Tests:
`sh ultimate/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; `npm install` in
`ultimate/tests` once; `ULTIMATE_HUB=cs` runs the phone tests against the C# hub, `ULTIMATE_HUB=lg` against the LG
service hub); `python3 ultimate/tests/perf.py` measures frame times. The rules as implemented: `ultimate/NOTES.md`.

## Content and credits

- Ultimate tic-tac-toe is a folk game played on paper; every text, the board, the marks and the sounds were made for
  this game (CSS and inline SVG, synthesised sounds). The computer players are written for this game.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_ultimate/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Крестики-нолики Ultimate

Крестики-нолики для взрослых — для телевизоров Samsung (Tizen), на двоих. Большое поле 3 на 3, и в каждой его клетке
— маленькое поле 3 на 3. Выиграл маленькое поле — оно твоё; собрал три маленьких поля в ряд — победил. Хитрость в том,
что клетка, куда ты пошёл, отправляет соперника в поле на том же месте: каждый ход — ещё и выбор, где сопернику
ходить дальше. Играйте с двух телефонов, с пульта или против компьютера (лёгкий, средний, сложный). Есть классика
3 × 3 — для детей и для разминки — и две «бесконечные» игры, где самый старый знак исчезает, когда ставишь четвёртый.

Поле — лист в клетку на столе из ореха: большие линии маркером, маленькие карандашом, крестики синей ручкой, нолики
красной; поле, куда можно ходить, подсвечено жёлтым маркером.

### Как играть

- Две стороны — крестики и нолики. За каждую может играть **телефон**, **пульт** или **компьютер** (лёгкий, средний,
  сложный): выбор в комнате ожидания, OK на стороне. Двое с телефонами, один с пультом против компьютера, двое за
  одним пультом — как удобнее. Первыми ходят крестики, в реванше — другая сторона.
- **Куда ходить:** первый ход — куда угодно. Дальше клетка, куда ты пошёл, решает, в каком поле ходит соперник: пошёл
  в правую верхнюю клетку маленького поля — он ходит в правом верхнем поле. Поле (или поля), куда можно ходить,
  подсвечено жёлтой рамкой — на телевизоре и на телефоне.
- **Выигранное или заполненное поле закрыто.** Если тебя отправили в закрытое поле, ходи в любое открытое (подсвечены
  все). С правилом «Сыгранные поля тоже можно выбирать» (по умолчанию выключено) выигранное поле остаётся открытым,
  пока в нём есть клетки.
- Три в ряд в маленьком поле — оно выиграно: его накрывает большой крестик или нолик. Три маленьких поля в ряд — по
  горизонтали, вертикали или диагонали — победа, через поле проводится линия. Ходить больше некуда, а линии нет —
  ничья.
- **Подсказка** (включена по умолчанию, для новичков): свободные клетки, куда можно ходить, отмечены точками, а
  выбранная клетка показывает, куда после неё пойдёт соперник (пунктирная рамка и строчка на телевизоре и телефоне).
- **Отмена хода:** «Отменить мой ход» на телефоне спрашивает соперника, он соглашается на своём телефоне (оба жмут
  «отменить»). Против компьютера или вдвоём за одним пультом — сразу. Отменяется твой последний ход и всё после него.
- **Таймер** (по умолчанию выключен; 15, 30 или 60 с на ход): кто не успел — за него ходит телевизор, в случайную
  клетку. Телефоны отсчитывают время по часам хаба и заканчивают вместе с телевизором.
- Телевизор ведёт счёт вечера; на экране итогов — **Реванш**, **Кто играет** и **В меню**, и с телефонов тоже.
- **Классика 3×3** (правила партии): одно поле, три в ряд — победа. Сложный компьютер в ней не проигрывает —
  попробуйте добиться ничьей.
- **Бесконечные 3×3** (правила партии): у каждого не больше трёх знаков. Ставишь четвёртый — самый старый сначала
  исчезает и в линию уже не идёт; тот, что уйдёт с твоим ходом, заранее бледнеет и мигает в пунктирной рамке. Поле
  не заполняется: позиция, повторившаяся трижды, — ничья, 60-й ход — тоже ничья.
- **Ultimate бесконечные**: то же правило в каждом маленьком поле (по три знака каждого в поле), правило отправки —
  как в Ultimate. Выигранное поле закрыто. На 200-м ходу побеждает тот, у кого больше полей.
- Графика (настройки): авто, высокая, низкая или минимум. «Авто» на телевизоре начинает с низкой и сама упрощается,
  если кадры идут медленно; 0 три раза на пульте — счётчик кадров.

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать IP
компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `UltimateTT.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_ultimate/releases/latest).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install UltimateTT.tpk --tv <IP телевизора>
   ```
3. Откройте **Крестики-нолики Ultimate** в списке приложений телевизора.

`UltimateTT.wgt` в том же релизе — та же игра как обычное веб-приложение. Пульт и компьютер играют так же, а
телефонам тогда нужен Party Hub (`party/server.py`) на компьютере в домашней сети.

Сборка для LG webOS (`com.duntik.lg.ultimate`, со своей службой-хабом на телевизоре) делается `lg/build.py`.

### Телефоны

Нажмите **Играть** и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть в
той же сети Wi-Fi, что и телевизор. Ставить ничего не нужно: страница для телефона открывается с самого телевизора,
интернет не нужен. Первые два телефона занимают стороны «телефон»; остальные смотрят и шлют реакции на экран и могут
занять свободную сторону («Хочу играть»). Если телефон заснул или страницу перезагрузили, поле вернётся.

В свой ход: нажмите клетку — она выделится (нажимать можно только в подсвеченных полях), нажмите ещё раз или
**Поставить**. Поле помещается на телефоне шириной 390 px, клетки не меньше 36 px.

**Ведущий:** любой игрок может нажать на телефоне «Стать ведущим» в комнате ожидания. Ведущий меняет с телефона игру,
подсказку, таймер и соперника и начинает партию.

**Пульт:** в комнате ожидания OK на стороне меняет её (телефон, пульт, компьютер: лёгкий, средний, сложный),
**Поменять** меняет стороны местами, **Правила** — правила партии. Когда ходит пульт, стрелки двигают рамку по клеткам
(только по тем, куда можно ходить), OK ставит знак; указкой LG Magic Remote можно показать на клетку. Вправо или вниз
с края поля — к кнопкам (**Отменить ход**, **Согласиться на отмену**, когда просит телефон, **Меню**). «Назад» — меню
паузы (правила, исключить игрока, закончить партию); Play/Pause ставит игру на паузу.

**Без хаба** (`.wgt` без сервера или выключенный хаб) игра всё равно идёт: пульт против компьютера или двое за одним
пультом.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ход или нажатие на телефоне, новый игрок или кнопка пульта
не дают включиться заставке следующие 10 минут. Если 10 минут ничего не происходит, заставка включается как обычно.

### Языки

Английский и русский. При первом запуске — английский; кнопка **Язык** на главном экране или в настройках
переключает его, телевизор запоминает выбор, телефоны следуют за ним.

### Сборка из исходников

Из корня репозитория — те же команды, что выше. Тесты: `sh ultimate/tests/run_all.sh` (Node и Python Playwright с
Chromium, оба языка; один раз `npm install` в `ultimate/tests`; `ULTIMATE_HUB=cs` гоняет тесты телефонов через хаб на
C#, `ULTIMATE_HUB=lg` — через хаб-службу LG); `python3 ultimate/tests/perf.py` меряет кадры. Правила в том виде, как
они сделаны, — в `ultimate/NOTES.md`.

### Тексты и авторство

- Ultimate tic-tac-toe — народная игра на бумаге; все тексты, поле, знаки и звуки сделаны для этой игры (CSS и SVG,
  синтезированные звуки). Компьютерные соперники написаны для этой игры.
- QR-коды: qrcode-generator (MIT, © Kazuhiko Arase), внутри `party/party.js`.

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). У библиотеки QR-кодов своя лицензия MIT, она указана выше.

Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_ultimate/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
