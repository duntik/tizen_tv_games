# Bulls and Cows

The code-breaking duel for Samsung Smart TVs (Tizen), for two players (or one to four). Each of you sets a secret
code on your own phone — four different digits, a word, or a row of colour pegs — and you take turns guessing the
other's. For every guess the TV lights its lamps: a **bull** for a right symbol in the right place, a **cow** for a
symbol of the code in another place. The first to crack the other's code has opened the safe.

The TV is a vault room: each player's board is a safe door with locked brass tumblers (the code, opened only at the
end) and the rows of guesses with their lamps — a lit amber lamp per bull, a teal ring per cow, lighting one by one.
The TV does the counting, so nobody can get it wrong or cheat.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- **The codes:** digits (3–6, all different by default, or with repeats), a **word** (a noun of 4–6 letters from the
  word list, Russian or English — the secret and every guess must be real words) or **colours** (4–6 pegs of 6–8
  colours, as in Mastermind; every peg also has its own shape, so nobody has to tell colours apart).
- **The answer** to a guess: bulls = right symbol, right place; cows = a symbol of the code, elsewhere. Code 1234,
  guess 1325: one bull (the 1), two cows (the 3 and the 2). With repeats the cows are fair: each symbol of a guess
  counts no more often than it is in the code.
- **Fair ending** (the default, «the round is finished»): when the first player cracks the code, the others still get
  their turn so that everyone has had as many guesses; whoever cracks it in the same number shares the win (a draw).
  Or «wins at once»: the first to crack it wins. A limit of 10 or 12 guesses can be set: if nobody cracks a code, it's
  a draw.
- **Modes:**
  - **Duel** — take turns. Three or four players: each cracks the code of the next one round the table; four can
    play as **two teams** (one code per team, the two players of a team take turns).
  - **Race** — everyone guesses at once at their own pace; the fewest guesses wins, the quicker one on a tie.
  - **Against the computer** — it sets a code and cracks yours, at three levels; or it only guesses and you watch it
    crack your code.
  - **Practice** — crack the computer's code on the remote (straight from the home screen).
  - **Code of the day** — one code for everyone today (digits, a word, colours): on the remote or as a race of phones,
    with the day's result, a streak and a histogram of guesses.
- **The computer:** easy remembers only the last answers, medium names codes that fit every answer, hard searches
  for the guess that leaves the fewest codes (about 5.3 guesses for 4 digits on average). It thinks in short slices
  between frames, so the TV stays smooth.
- **Options** (game rules): the mode, the code, its length, repeats (or all-different letters), colours, the word
  language, players, teams, the computer's level and role, a turn timer (30, 60 or 90 s; when it runs out the turn is
  skipped — it still counts), the limit of guesses, the fair ending, the hint. The TV keeps the evening's score.

## Screenshots

| | |
|---|---|
| ![The remote against the hard computer](docs/screenshots/02-play-en.png) | ![The lobby](docs/screenshots/05-lobby-en.png) |
| ![A safe cracked: the other player has the last turn](docs/screenshots/08-cracked-en.png) | ![The final screen: every code and every guess](docs/screenshots/09-final-en.png) |
| ![Colour pegs on the remote](docs/screenshots/12-colors-en.png) | ![Four players](docs/screenshots/13-four-en.png) |
| ![Teams of two](docs/screenshots/14-teams-en.png) | ![The code of the day](docs/screenshots/15-daily-en.png) |
| ![Setting a code on the remote](docs/screenshots/10-set-remote-ru.png) | ![Words on the remote](docs/screenshots/11-words-ru.png) |
| ![The game in Russian](docs/screenshots/16-game-ru.png) | ![Home screen in Russian](docs/screenshots/04-home-ru.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="A guess typed on the phone"> <img src="docs/screenshots/06-phone-notepad-en.png" width="270" alt="The notepad and your own code"> <img src="docs/screenshots/07-phone-set-ru.png" width="270" alt="Setting the secret code"> <img src="docs/screenshots/17-phone-race-ru.png" width="270" alt="A race of words"> <img src="docs/screenshots/18-phone-word-refused-en.png" width="270" alt="A word not in the list, refused">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `BullsCows1.tpk` from the latest [release](https://github.com/duntik/tizen_game_bulls/releases/latest).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install BullsCows1.tpk --tv <TV IP>
   ```
3. Open **Bulls and Cows** from the TV's app list.

`BullsCows1.wgt` in the same release is the plain web app. The remote and the computer play the same; phones then
need a Party Hub (`party/server.py`) running on a computer in your home network.

An LG webOS build (`com.duntik.lg.bulls`, with its own hub service on the TV) is made by `lg/build.py`.

## Phones

Press **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be
on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. The first phones take the phone seats; any more watch and send reactions to the screen.

- **Setting your code:** type it on the big keypad (digits, a letter keyboard or the colour pegs) and press **Set**,
  or **Random**. The phone says at once if a symbol repeats or the code is too short; the TV checks a word against the
  word list and says why if it isn't there, with your letters kept. Until everyone has set theirs, **Change the code**.
- **Your turn:** type a guess and press **Send**. The slots can be tapped to change one symbol, ⌫ deletes. Under the
  keypad: **your guesses** with their bulls and cows, the **notepad** (tap a symbol: not in the code → in the code → in
  place 1, 2 … — the marks show on the keypad too and stay for the whole game, even after a reload), the hint «codes
  that still fit», and **your code** (hidden until **Show**) with the other player's guesses at it.
- In a race, **Give up** is there too. An update of the screen never takes a tap away: while a finger is on a key, the
  phone waits until it lifts; the countdown on the phone keeps to the TV's.

**The host:** any player can press «Become the host» on the phone in the lobby and then set the mode, the code, its
length and the timer from the phone, and start the game.

**The remote:** in the lobby OK on a player changes it (phone, remote, computer: easy, medium, hard), **Mode** and
**Players** cycle, **Swap** moves the seats round, **Rules** opens the game rules. When the remote plays, a keypad
appears on the TV: pick a digit, letter or colour with the arrows and OK; the number keys type digits (and pick
colours 1–6…); ⌫ deletes, **Send** makes the guess. A player on the remote sets a code while the others look away
(«everyone else, look away!»). The LG Magic Remote can click the keys. Back opens the pause menu.

**Without a hub** (the `.wgt` with no server, or the hub switched off) the game still plays: the remote against the
computer, practice, the code of the day, or several people on one remote.

**The TV stays awake while you play (`.tpk`, LG):** each guess or button press on a phone, a new player joining or a
key on the remote keeps the TV's screensaver away for the next 10 minutes; after that the TV's own screensaver comes
as usual.

## Languages

English and Russian menus. The game starts in English; switch with the **Language** button on the home screen or in
Settings. The word list follows the menu language at first and can be set apart in the game rules.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py bulls                                     # bulls/dist/BullsCows1.wgt
python3 tools/build_shell.py bulls                             # build/shell/bulls/ (C# project)
dotnet build build/shell/bulls/TvShell.csproj -c Release       # the .tpk
python3 lg/build.py bulls                                      # lg/dist/com.duntik.lg.bulls.ipk
```

Tests: `sh bulls/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; `npm install` in
`bulls/tests` once; `BULLS_HUB=cs` / `BULLS_HUB=lg` run the phone tests against the C# / LG hub);
`python3 bulls/tests/perf.py` measures frame times. The word lists are made by `bulls/tools/build_words.py`. The rules
as implemented: `bulls/NOTES.md`.

## Content and credits

- Bulls and Cows is an old pencil-and-paper game; Mastermind (1970) is its board-game cousin with colour pegs. The
  texts, the vault look, the dial, the lamps and the sounds were made for this game; the computer players are written
  for it.
- The words are the nouns of 4–6 letters of the word lists of «Балда» / Balda in this repository. Russian:
  [Harrix/Russian-Nouns](https://github.com/Harrix/Russian-Nouns) (MIT, © Anton Sergienko), selected and ranked with
  the OpenCorpora dictionary (CC BY-SA 3.0) and [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords)
  (CC BY-SA 4.0); because of those share-alike sources the bundled Russian list is distributed under CC BY-SA 4.0.
  English: Princeton WordNet 3.1 (WordNet licence) and [SCOWL](http://wordlist.aspell.net/) © 2000–2016 Kevin
  Atkinson (permissive licence). Details and licence texts: `tools/words/LICENSES.md`.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The word lists keep their own licences, listed above.

Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_bulls/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Быки и коровы

Дуэль взломщиков для телевизоров Samsung (Tizen), на двоих (или от одного до четырёх). Каждый загадывает тайный код
на своём телефоне — четыре разные цифры, слово или ряд цветных фишек, — и вы по очереди отгадываете код соперника. На
каждую попытку телевизор зажигает лампы: **бык** — нужный символ на своём месте, **корова** — символ из кода, но на
другом месте. Кто первым вскрыл код соперника, тот и открыл сейф.

Телевизор — это хранилище: доска каждого игрока — дверь сейфа с запертыми латунными барабанами (код, открывается
только в конце) и рядами попыток с лампами: яркая янтарная лампа — бык, бирюзовое кольцо — корова, зажигаются по одной.
Считает телевизор — ошибиться или схитрить нельзя.

![Главный экран](docs/screenshots/04-home-ru.png)

## Как играть

- **Коды:** цифры (3–6, по умолчанию все разные, или с повторами), **слово** (существительное из 4–6 букв из словаря,
  русского или английского — и загадка, и каждая попытка должны быть настоящими словами) или **цвета** (4–6 фишек из
  6–8 цветов, как в «Мастермайнде»; у каждой фишки ещё и свой значок, так что цвета можно не различать).
- **Ответ** на попытку: быки — нужный символ на своём месте; коровы — символ из кода на другом месте. Код 1234,
  попытка 1325: один бык (1), две коровы (3 и 2). С повторами коровы считаются честно: каждый символ попытки — не
  больше раз, чем он есть в коде.
- **Честный финал** (по умолчанию, «соперник доходит круг»): если первый игрок отгадал, у остальных есть свой ход,
  чтобы попыток у всех было поровну; отгадал за столько же — победа общая (ничья). Или «сразу побеждает»: кто первым
  отгадал, тот и выиграл. Можно ограничить попытки (10 или 12): если никто не вскрыл код — ничья.
- **Режимы:**
  - **Дуэль** — по очереди. Втроём-вчетвером каждый отгадывает код следующего по кругу; вчетвером можно **командами
    2 на 2** (у команды один код, ходят по очереди оба игрока).
  - **Гонка** — все отгадывают одновременно, каждый в своём темпе; побеждает меньшее число попыток, при равенстве —
    кто быстрее.
  - **Против компьютера** — он загадывает код и отгадывает твой, три уровня; или только отгадывает, а ты смотришь,
    как он вскрывает твой код.
  - **Тренировка** — отгадай код компьютера с пульта (прямо с главного экрана).
  - **Задание дня** — один код на всех на сегодня (цифры, слово, цвета): с пульта или гонкой телефонов, с результатом
    дня, серией и гистограммой попыток.
- **Компьютер:** лёгкий помнит только последние ответы, средний называет коды, подходящие ко всем ответам, сложный
  ищет попытку, после которой останется меньше всего кодов (в среднем около 5,3 попытки на 4 цифры). Он думает
  короткими порциями между кадрами, поэтому телевизор не тормозит.
- **Правила партии:** режим, код, длина, повторы (или все разные буквы), число цветов, язык слов, игроки, команды,
  уровень и роль компьютера, таймер (30, 60 или 90 с; не успел — ход пропущен, он считается), предел попыток, честный
  финал, подсказка. Телевизор ведёт счёт вечера.

## Скриншоты

| | |
|---|---|
| ![Партия на русском](docs/screenshots/16-game-ru.png) | ![Загадываем код с пульта](docs/screenshots/10-set-remote-ru.png) |
| ![Слова на пульте](docs/screenshots/11-words-ru.png) | ![Итоги: все коды и все попытки](docs/screenshots/09-final-en.png) |

<img src="docs/screenshots/07-phone-set-ru.png" width="270" alt="Загадываем код"> <img src="docs/screenshots/17-phone-race-ru.png" width="270" alt="Гонка слов"> <img src="docs/screenshots/06-phone-notepad-en.png" width="270" alt="Блокнот и свой код">

## Установка

Нужен телевизор Samsung с включённым режимом разработчика (Приложения → набрать `12345` → Developer Mode ON, ввести IP
компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `BullsCows1.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_bulls/releases/latest).
2. Установите его программой [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install BullsCows1.tpk --tv <IP телевизора>
   ```
3. Откройте **Быки и коровы** в списке приложений телевизора.

`BullsCows1.wgt` в том же релизе — обычное веб-приложение. Пульт и компьютер играют так же, а телефонам тогда нужен
Party Hub (`party/server.py`) на компьютере в домашней сети.

Сборка для LG webOS (`com.duntik.lg.bulls`, со своим хабом на телевизоре) делается `lg/build.py`.

## Телефоны

Нажмите **Играть** на телевизоре и наведите камеру на QR-код или откройте адрес под ним и введите код комнаты.
Телефоны должны быть в той же сети Wi-Fi, что и телевизор. Ничего устанавливать не нужно: страница для телефона
приходит с самого телевизора, интернет не нужен. Первые телефоны занимают места игроков, остальные смотрят и шлют
реакции на экран.

- **Загадать код:** наберите его на большой клавиатуре (цифры, буквы или цветные фишки) и нажмите **Загадать** или
  **Случайный**. Телефон сразу скажет, если символ повторяется или код короткий; слово проверяет телевизор по словарю
  и говорит, если его нет, — буквы остаются на месте. Пока остальные загадывают — **Изменить код**.
- **Твой ход:** наберите попытку и нажмите **Отправить**. На клетку можно нажать, чтобы поменять один символ, ⌫
  стирает. Ниже: **твои попытки** с быками и коровами, **блокнот** (нажимайте символ: нет в коде → есть в коде → на
  месте 1, 2… — отметки видны и на клавиатуре и хранятся всю партию, даже после перезагрузки), подсказка «подходит
  кодов» и **твой код** (скрыт, пока не нажать **Показать**) с попытками соперника.
- В гонке есть ещё **Сдаться**. Обновление экрана не отнимает нажатие: пока палец на клавише, телефон ждёт, пока его
  отпустят; отсчёт на телефоне идёт вровень с телевизором.

**Ведущий:** любой игрок может нажать «Стать ведущим» на телефоне в комнате ожидания и менять с телефона режим, код,
его длину и таймер, а потом начать игру.

**Пульт:** в комнате ожидания OK на игроке меняет его (телефон, пульт, компьютер: лёгкий, средний, сложный), **Режим**
и **Игроков** переключаются, **Поменять** сдвигает места, **Правила** — правила партии. Когда играет пульт, на
телевизоре появляется клавиатура: выбирайте цифру, букву или цвет стрелками и OK; цифровые кнопки пульта набирают
цифры (и выбирают цвета 1–6…); ⌫ стирает, **Отправить** — попытка. Игрок на пульте загадывает код, пока остальные
отворачиваются («остальные, отвернитесь!»). Указкой LG Magic Remote можно нажимать клавиши. «Назад» — меню паузы.

**Без хаба** (`.wgt` без сервера или выключенный хаб) игра всё равно идёт: пульт против компьютера, тренировка,
задание дня или несколько человек на одном пульте.

**Телевизор не засыпает, пока вы играете (`.tpk`, LG):** каждая попытка или кнопка на телефоне, новый игрок или
кнопка пульта отодвигают заставку телевизора на 10 минут; потом заставка появляется как обычно.

## Языки

Меню на английском и русском. При первом запуске — английский; переключается кнопкой **Язык** на главном экране или
в настройках. Язык слов сначала совпадает с языком меню и меняется отдельно в правилах партии.

## Сборка из исходников

Из корня этого репозитория (Python 3; для `.tpk` ещё .NET 8):

```
python3 kit/build.py bulls                                     # bulls/dist/BullsCows1.wgt
python3 tools/build_shell.py bulls                             # build/shell/bulls/ (проект C#)
dotnet build build/shell/bulls/TvShell.csproj -c Release       # .tpk
python3 lg/build.py bulls                                      # lg/dist/com.duntik.lg.bulls.ipk
```

Тесты: `sh bulls/tests/run_all.sh` (Node и Python Playwright с Chromium, оба языка; один раз `npm install` в
`bulls/tests`; `BULLS_HUB=cs` / `BULLS_HUB=lg` — тесты телефонов с хабом C# / LG); `python3 bulls/tests/perf.py` —
время кадров. Словари делает `bulls/tools/build_words.py`. Правила, как они сделаны: `bulls/NOTES.md`.

## Содержимое и благодарности

- «Быки и коровы» — старая игра на бумаге; «Мастермайнд» (1970) — её настольная родственница с цветными фишками.
  Тексты, оформление хранилища, диск, лампы и звуки сделаны для этой игры; компьютерные игроки написаны для неё.
- Слова — существительные из 4–6 букв из словарей «Балды» в этом репозитории. Русские:
  [Harrix/Russian-Nouns](https://github.com/Harrix/Russian-Nouns) (MIT, © Антон Сергиенко), отобраны и ранжированы
  по словарю OpenCorpora (CC BY-SA 3.0) и [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords)
  (CC BY-SA 4.0); из-за этих источников с условием share-alike русский список распространяется под CC BY-SA 4.0.
  Английские: Princeton WordNet 3.1 (лицензия WordNet) и [SCOWL](http://wordlist.aspell.net/) © 2000–2016 Kevin
  Atkinson (свободная лицензия). Подробности и тексты лицензий: `tools/words/LICENSES.md`.
- QR-коды: qrcode-generator (MIT, © Kazuhiko Arase), внутри `party/party.js`.

## Лицензия

Код: MIT — см. [LICENSE](../LICENSE). У словарей свои лицензии, они перечислены выше.

Нужен Tizen 7.0 или новее.

Нашли ошибку? [Создайте issue](https://github.com/duntik/tizen_game_bulls/issues/new/choose) — укажите модель телевизора и версию приложения.
