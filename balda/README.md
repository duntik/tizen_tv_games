# Balda

The Russian word game Balda for Samsung Smart TVs (Tizen), for two players (or up to four). A word lies in the middle
of the board. On your turn you add one letter next to the letters already there and trace a word through neighbouring
squares that uses it; the word's length is your score. Play from phones, take turns on the TV remote, or play against
the computer (easy, medium, hard). Russian and English words.

The board is green baize in a walnut frame with wooden letter tiles; each player's new letters carry a small dot of
their colour, and the word just played is drawn across the tiles in that colour.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- The board is 5 × 5 (or 6 × 6, 7 × 7), with a starting word of that length in the middle row.
- **Your move:** put one new letter into an empty square next to a letter (above, below, left or right), then trace
  a word through neighbouring squares — turning as you like, never diagonally, never through a square twice. The word
  must go through the new letter. Points = its letters.
- **Words:** common nouns in the singular (in Russian, the nominative): no names or places, no plurals or verbs. Each
  word only once a game; the starting word is taken. In Russian ё counts as е.
- **Not in the dictionary?** With «the players vote» (the default) you may ask «Does it count?» — the other players
  answer on their phones (players on the remote, or the computer's opponent, on the TV). Accepted words are remembered
  on the TV. With «never count» only the dictionary decides.
- If you see no word, pass. The game ends when the board is full or everyone has passed twice in a row; the most
  points wins. The TV keeps the evening's score; the final screen has **Rematch**, **Players** and **Menu**, also from
  the phones. In a rematch the next player moves first.
- **The computer:** easy plays short common words, medium middling ones, hard tries every square, letter and path and
  plays the longest word it knows.
- **Options** (game rules): board size, the dictionary (Russian or English, separate from the menu language), 2–4
  players, a move timer (60, 90 or 120 s; when it runs out the move is skipped), the vote, a **Hint** button that
  shows one word you can make, and **Undo** by agreement (against the computer at once).

## Screenshots

| | |
|---|---|
| ![A game against the computer](docs/screenshots/02-play-en.png) | ![The lobby](docs/screenshots/05-lobby-en.png) |
| ![Voting on a word the dictionary doesn't know](docs/screenshots/08-vote-en.png) | ![A hint on the TV](docs/screenshots/12-hint-en.png) |
| ![7 × 7 with four players](docs/screenshots/13-seven-en.png) | ![The final screen](docs/screenshots/14-final-en.png) |
| ![The letter picker on the remote](docs/screenshots/10-picker-ru.png) | ![A word traced with the remote](docs/screenshots/11-remote-word-ru.png) |
| ![The game in Russian](docs/screenshots/15-game-ru.png) | ![Home screen in Russian](docs/screenshots/04-home-ru.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="Sliding a word on the phone"> <img src="docs/screenshots/06-phone-keyboard-en.png" width="270" alt="Picking the new letter"> <img src="docs/screenshots/07-phone-refused-ru.png" width="270" alt="A word refused, with the reason"> <img src="docs/screenshots/09-phone-vote-ru.png" width="270" alt="Voting on the phone"> <img src="docs/screenshots/16-phone-hint-en.png" width="270" alt="A hint on the phone">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `BaldaWords.tpk` from the latest [release](https://github.com/duntik/tizen_game_balda/releases/latest).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install BaldaWords.tpk --tv <TV IP>
   ```
3. Open **Balda** from the TV's app list.

`BaldaWords.wgt` in the same release is the plain web app. The remote and the computer play the same; phones then
need a Party Hub (`party/server.py`) running on a computer in your home network.

An LG webOS build (`com.duntik.lg.balda`, with its own hub service on the TV) is made by `lg/build.py`.

## Phones

Press **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be
on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. The first phones take the phone seats; any more watch and send reactions to the screen.

On your turn: tap an empty square next to the letters, pick the letter on the keyboard, then slide a finger over the
letters of the word (or tap them one by one; a tap on the last one takes it back) and press **Done**. **Reset** clears
the word, a second **Reset** the new letter. The phone says at once why a word can't be made that way (not next to the
last letter, missing the new letter…), and the TV's answer for the dictionary — not a noun, already played — comes back
to the phone with the word still there to change. **Hint**, **Pass** and **Undo** are under the board.

**The host:** any player can press «Become the host» on the phone in the lobby and then set the board, the dictionary,
the timer and the vote from the phone, and start the game.

**The remote:** in the lobby OK on a player changes it (phone, remote, computer: easy, medium, hard), **Players**
sets 2–4, **Swap** moves the seats round, **Rules** opens the game rules. When the remote plays, the arrows move a
frame over the squares; OK on an empty square opens the letter picker; then mark the word's letters in order with the
arrows and OK (OK on the last one takes it back) and press **Done**. Right or Down off the board goes to the buttons
(Done, Reset, Hint, Pass, Undo, Replay the last move, Menu); Left comes back. The LG Magic Remote can click the
squares. Several players on the remote take turns. Back opens the pause menu.

**Without a hub** (the `.wgt` with no server, or the hub switched off) the game still plays: the remote against the
computer, or several people on one remote.

**The TV stays awake while you play (`.tpk`, LG):** each move or button press on a phone, a new player joining or a
key on the remote keeps the TV's screensaver away for the next 10 minutes; after that the TV's own screensaver comes
as usual.

## Languages

English and Russian menus. The game starts in English; switch with the **Language** button on the home screen or in
Settings. The dictionary follows the menu language at first and can be set apart in the game rules.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py balda                                     # balda/dist/BaldaWords.wgt
python3 tools/build_shell.py balda                             # build/shell/balda/ (C# project)
dotnet build build/shell/balda/TvShell.csproj -c Release       # the .tpk
python3 lg/build.py balda                                      # lg/dist/com.duntik.lg.balda.ipk
```

Tests: `sh balda/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; `npm install` in
`balda/tests` once; `BALDA_HUB=cs` / `BALDA_HUB=lg` run the phone tests against the C# / LG hub);
`python3 balda/tests/perf.py` measures frame times. The dictionaries are built by `balda/tools/build_words.py`. The
rules as implemented: `balda/NOTES.md`.

## Content and credits

- Balda is a folk word game played on paper. The texts, the board, the tiles and the sounds were made for this game;
  the computer players are written for it.
- Russian words: [Harrix/Russian-Nouns](https://github.com/Harrix/Russian-Nouns) (MIT, © Anton Sergienko), filtered
  with the OpenCorpora dictionary (CC BY-SA 3.0, via `pymorphy3`) and ranked by how common they are with
  [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (CC BY-SA 4.0, OpenSubtitles 2018). Because
  of the share-alike sources used for the selection, the bundled Russian list is distributed under CC BY-SA 4.0.
- English words: Princeton WordNet 3.1 (WordNet licence) and [SCOWL](http://wordlist.aspell.net/) © 2000–2016 Kevin
  Atkinson (permissive licence). Details and licence texts: `tools/words/LICENSES.md`.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The word lists keep their own licences, listed above.

Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_balda/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Балда

Балда для телевизоров Samsung (Tizen) — на двоих, а можно и до четырёх. В середине поля лежит слово. Своим ходом
ставишь одну букву рядом с уже стоящими и составляешь через неё слово по соседним клеткам; сколько букв в слове,
столько очков. Играйте с телефонов, по очереди с пульта или против компьютера (лёгкий, средний, сложный). Слова на
русском и на английском.

Поле — зелёное сукно в ореховой рамке, буквы — деревянные фишки; у новых букв каждого игрока точка его цвета, а
только что составленное слово прочерчено по фишкам этим цветом.

![Главный экран](docs/screenshots/04-home-ru.png)

## Как играть

- Поле 5 × 5 (или 6 × 6, 7 × 7), в среднем ряду — начальное слово во всю ширину.
- **Ход:** поставь одну новую букву в пустую клетку рядом с буквой (сверху, снизу, слева или справа) и составь слово
  по соседним клеткам — можно поворачивать, но не по диагонали и не заходя в клетку дважды. Слово обязательно идёт
  через новую букву. Очки — число букв.
- **Слова:** нарицательные существительные в именительном падеже, единственном числе: без имён и городов, без «котов» и
  «бежать». Каждое слово — раз за игру, начальное тоже занято. Ё считается за Е.
- **Нет в словаре?** В режиме «решают игроки» (по умолчанию) можно спросить «Засчитать?» — остальные отвечают на
  телефонах (игроки на пульте и тот, кто играет против компьютера, — на экране). Принятые слова телевизор запоминает.
  В режиме «не засчитываются» решает только словарь.
- Не видишь слова — пропусти ход. Игра кончается, когда поле заполнено или все пропустили по два раза подряд; больше
  очков — победа. Телевизор ведёт счёт вечера; на экране итогов — **Реванш**, **Кто играет** и **В меню**, и с телефонов
  тоже. В реванше первым ходит следующий игрок.
- **Компьютер:** лёгкий ставит короткие частые слова, средний — слова средней длины, сложный перебирает все клетки,
  буквы и пути и берёт самое длинное слово, какое знает.
- **Правила партии:** размер поля, словарь (русский или английский — отдельно от языка меню), 2–4 игрока, время на
  ход (60, 90 или 120 с; не успел — ход пропущен), голосование, кнопка **Подсказка** (показывает одно слово, которое
  можно составить) и **Отмена хода** по согласию (против компьютера — сразу).

## Скриншоты

| | |
|---|---|
| ![Партия на русском](docs/screenshots/15-game-ru.png) | ![Выбор буквы с пульта](docs/screenshots/10-picker-ru.png) |
| ![Слово, набранное пультом](docs/screenshots/11-remote-word-ru.png) | ![Голосование за слово](docs/screenshots/08-vote-en.png) |

<img src="docs/screenshots/07-phone-refused-ru.png" width="270" alt="Слово не принято — телефон говорит почему"> <img src="docs/screenshots/09-phone-vote-ru.png" width="270" alt="Голосование на телефоне">

## Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, указать IP
компьютера, с которого ставите, перезапустить телевизор).

1. Скачайте `BaldaWords.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_balda/releases/latest).
2. Установите его программой [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install BaldaWords.tpk --tv <IP телевизора>
   ```
3. Откройте **Балда** в списке приложений телевизора.

`BaldaWords.wgt` в том же релизе — обычное веб-приложение. Пульт и компьютер играют так же, а телефонам тогда нужен
Party Hub (`party/server.py`) на компьютере в домашней сети.

Сборку для LG webOS (`com.duntik.lg.balda`, со своим хабом на телевизоре) делает `lg/build.py`.

## Телефоны

Нажмите **Играть** и наведите камеру на QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть
в той же сети Wi-Fi, что и телевизор. Ставить ничего не нужно: страница приходит с самого телевизора, интернет не
нужен. Первые телефоны занимают места игроков, остальные смотрят и шлют реакции.

Свой ход: нажми пустую клетку рядом с буквами, выбери букву на клавиатуре, потом проведи пальцем по буквам слова (или
нажимай их по очереди; нажатие на последнюю убирает её) и нажми **Готово**. **Сброс** стирает слово, второй **Сброс** —
и новую букву. Телефон сразу говорит, почему так слово не составить (не рядом с предыдущей буквой, мимо новой буквы…),
а ответ телевизора по словарю — не существительное, уже было — приходит на телефон, и слово остаётся, чтобы его
поправить. **Подсказка**, **Пропустить** и **Отменить** — под полем.

**Ведущий:** любой игрок может нажать в комнате ожидания «Стать ведущим» и менять с телефона поле, словарь, таймер и
голосование, а потом начать игру.

**Пульт:** в комнате ожидания OK на игроке меняет его (телефон, пульт, компьютер: лёгкий, средний, сложный),
**Игроков** — от 2 до 4, **Поменять** сдвигает места по кругу, **Правила** — правила партии. Когда ходит пульт, стрелки
двигают рамку по клеткам; OK на пустой клетке открывает выбор буквы; затем стрелками и OK отметьте буквы слова по
порядку (OK на последней убирает её) и нажмите **Готово**. Вправо или вниз с края поля — к кнопкам (Готово, Сброс,
Подсказка, Пропустить ход, Отменить ход, Повтор хода, Меню), влево — обратно. Указкой Magic Remote можно нажимать
клетки. Несколько игроков на пульте ходят по очереди. «Назад» — меню паузы.

**Без хаба** (`.wgt` без сервера или выключенный хаб) игра всё равно идёт: пульт против компьютера или несколько
человек за одним пультом.

**Телевизор не засыпает, пока играют (`.tpk`, LG):** каждый ход или нажатие на телефоне, новый игрок или кнопка пульта
отодвигают заставку на 10 минут; если 10 минут ничего не происходит, заставка появляется как обычно.

## Языки

Меню на английском и русском. Первый запуск — на английском; переключение — кнопкой **Language** на главном экране
или в настройках. Словарь сначала совпадает с языком меню, его можно выбрать отдельно в правилах партии.

## Сборка из исходников

Команды — те же, что в английском разделе выше (`kit/build.py balda`, `tools/build_shell.py balda`, `dotnet build`,
`lg/build.py balda`). Тесты — `sh balda/tests/run_all.sh`, словари собирает `balda/tools/build_words.py`, правила как
они реализованы — `balda/NOTES.md`.

## Содержимое и благодарности

- Балда — народная игра на бумаге. Тексты, поле, фишки и звуки сделаны для этой игры, компьютерные игроки написаны для
  неё.
- Русские слова: [Harrix/Russian-Nouns](https://github.com/Harrix/Russian-Nouns) (MIT, © Антон Сергиенко), отобраны
  по словарю OpenCorpora (CC BY-SA 3.0, через `pymorphy3`) и по частоте из
  [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (CC BY-SA 4.0, OpenSubtitles 2018). Из-за
  источников с условием share-alike русский словарь игры распространяется по CC BY-SA 4.0.
- Английские слова: Princeton WordNet 3.1 (лицензия WordNet) и [SCOWL](http://wordlist.aspell.net/) © 2000–2016 Kevin
  Atkinson (свободная лицензия). Подробности и тексты лицензий — `tools/words/LICENSES.md`.
- QR-коды: qrcode-generator (MIT, © Kazuhiko Arase), внутри `party/party.js`.

## Лицензия

Код — MIT, см. [LICENSE](../LICENSE). У словарей свои лицензии, они перечислены выше.

Нужен Tizen 7.0 или новее.

Нашли ошибку? [Откройте issue](https://github.com/duntik/tizen_game_balda/issues/new/choose) — укажите модель телевизора и версию приложения.
