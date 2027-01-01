# Perudo

The dice game Perudo (also known as Liar's Dice or Dudo) for Samsung Smart TVs (Tizen), for 2 to 6 players. Every
player's dice are rolled under a cup and shown only on their own phone; the TV is the table — it shows the cups, the
bids and, when someone calls a bluff, lifts the cups and counts the dice.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- 2 to 6 players, one phone each (it works well with two). Press **Play**, scan the QR code on the TV and type your
  name. Anyone else can watch from a phone and send reactions to the screen.
- Everyone starts with 5 dice (3–6 in the game rules). The TV shakes the cups; your phone shows your dice, big.
- Players take turns to bid about all the dice on the table: «at least 4 fives». Each bid must be higher: more dice
  of any face, or the same number of a higher face. On the phone you swipe to a face (or tap its number), set the
  count with **+1** / **−1** and press **Bid**; the phone offers only legal bids.
- Ones are wild: they count for whatever face is bid. A bid on ones needs half the count (rounded up), and going
  back from ones needs twice the count plus one. The first bid of a round can't be on ones.
- Instead of bidding, say **I doubt it!** (dudo): the cups come up and the TV counts the matching dice one by one.
  Fewer than bid — the bidder loses a die; as many or more — the doubter does. **Spot on!** (calza) says the bid is
  exactly right: right, you get a die back; wrong, you lose one.
- The first time a player is down to one die, the next round is **palifico**: ones are not wild and the face of the
  opening bid can't change. Lose your last die and you're out; the last player with dice wins. The TV keeps the
  evening's score.
- Game rules (in the lobby or Settings): 3–6 dice, ones wild on/off, palifico on/off, «Spot on!» on/off, a turn
  timer (off, 30–90 s; when time runs out the smallest possible raise is made for the player).

## Screenshots

| | |
|---|---|
| ![The reveal: the cups are up, the matching dice are counted](docs/screenshots/02-play-en.png) | ![The table during a turn](docs/screenshots/06-table-en.png) |
| ![The lobby with the QR code](docs/screenshots/05-lobby-en.png) | ![Home screen in Russian](docs/screenshots/04-home-ru.png) |
| ![A palifico round](docs/screenshots/07-palifico-en.png) | ![The final screen with the evening's score](docs/screenshots/08-final-en.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="The bid builder on a phone"> <img src="docs/screenshots/09-phone-dice-en.png" width="270" alt="Your dice on the phone">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `Perudo.tpk` from the latest [release](https://github.com/duntik/tizen_game_perudo/releases/latest).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install Perudo.tpk --tv <TV IP>
   ```
3. Open **Perudo** from the TV's app list.

`Perudo.wgt` in the same release is the plain web app. It plays the same, but phones then need a Party Hub
(`party/server.py`) running on a computer in your home network.

## Phones

Press **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be
on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. A phone that locks or reloads gets its dice back. Someone who joins mid-game, or a seventh player, watches
as a spectator.

**The host:** any player can press «Become the host» on the phone in the lobby. The host changes the game rules and
starts the game from the phone, and presses «Next round» after each reveal. The host plays like everyone else.
Without a host, «Next» is decided by a majority of the phones (half, rounded up) or by the remote.

**The remote:** Start, the game rules and the host are buttons in the lobby; «Next round» after a reveal; Back opens
the pause menu (rules, remove a player, end the game).

**The TV stays awake while you play (`.tpk`):** each bid or button press on a phone, a new player joining or a key
on the remote keeps the TV's screensaver away for the next 10 minutes. When nobody has done anything for 10 minutes,
the TV's own screensaver comes as usual.

## Languages

English and Russian. The game starts in English; switch with the **Language** button on the home screen or in
Settings. The TV remembers the choice; the phones follow it.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py perudo                                  # perudo/dist/PerudoTVgm.wgt
python3 tools/build_shell.py perudo                          # build/shell/perudo/ (C# project)
dotnet build build/shell/perudo/TvShell.csproj -c Release    # the .tpk
```

GitHub Actions runs the same steps and commits `shell/dist/perudo.tpk`. Tests: `sh perudo/tests/run_all.sh` (Node
and Python Playwright with Chromium, both languages; `npm install` in `perudo/tests` once; `PERUDO_HUB=cs` runs the
phone tests against the C# hub, `PERUDO_HUB=lg` against the LG service hub). The rules as implemented: `perudo/NOTES.md`.

## Content and credits

- The rules are the classic Perudo / Dudo as it is played in South America and in the published sets; every text,
  the table, the cups and the dice were made for this game (CSS and inline SVG); the sounds are synthesised.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_perudo/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Перудо

Игра в кости «Перудо» (её ещё называют «кости лжеца» или «дудо») для телевизоров Samsung (Tizen), от 2 до 6
игроков. Кости каждого бросаются под стаканом и видны только на его телефоне; телевизор — это стол: на нём стаканы,
ставки, а когда кто-то не верит, стаканы поднимаются и телевизор считает кости.

### Как играть

- От 2 до 6 игроков, у каждого телефон (вдвоём тоже отлично). Нажмите **Играть**, отсканируйте QR-код на экране и
  впишите имя. Остальные могут смотреть с телефона и отправлять реакции на экран.
- У каждого в начале 5 костей (3–6 в правилах партии). Телевизор трясёт стаканы, а телефон показывает твои кости —
  крупно.
- По очереди делаются ставки обо всех костях на столе: «не меньше четырёх пятёрок». Каждая ставка выше прошлой:
  больше костей любой грани или столько же, но грань выше. На телефоне листаете до нужной грани (или жмёте её цифру),
  кнопками **+1** / **−1** выставляете количество и нажимаете **Ставлю**; неправильную ставку телефон не предложит.
- Единицы — джокеры: считаются за ту грань, на которую поставили. Ставка на единицы — вдвое меньше (с округлением
  вверх), а с единиц обратно — вдвое больше плюс одна. Первая ставка раунда — не на единицы.
- Вместо ставки можно сказать **Не верю!** (дудо): стаканы поднимаются, телевизор по одной отмечает подходящие
  кости. Меньше, чем в ставке, — кость теряет тот, кто ставил; столько или больше — тот, кто не поверил.
  **Точно!** (кальса) — ставка ровно верна: угадал — вернёшь кость, нет — потеряешь свою.
- Когда у игрока впервые остаётся одна кость, следующий раунд — **палифико**: единицы не джокеры, а грань первой
  ставки менять нельзя. Кто потерял последнюю кость, выбывает; последний, у кого остались кости, побеждает.
  Телевизор ведёт счёт за вечер.
- Правила партии (в комнате ожидания или в настройках): 3–6 костей, единицы-джокеры вкл/выкл, палифико вкл/выкл,
  «Точно!» вкл/выкл, время на ход (без таймера или 30–90 с; кто не успел — за него ставится самая маленькая
  возможная ставка).

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать IP
компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `Perudo.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_perudo/releases/latest).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install Perudo.tpk --tv <IP телевизора>
   ```
3. Откройте **Перудо** в списке приложений телевизора.

`Perudo.wgt` в том же релизе — та же игра как обычное веб-приложение, но тогда телефонам нужен Party Hub
(`party/server.py`) на компьютере в домашней сети.

### Телефоны

Нажмите **Играть** и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть в
той же сети Wi-Fi, что и телевизор. Ставить ничего не нужно: страница для телефона открывается с самого телевизора,
интернет не нужен. Если телефон заснул или страницу перезагрузили, кости вернутся. Кто подключился посреди партии
или седьмым, становится зрителем.

**Ведущий:** любой игрок может нажать на телефоне «Стать ведущим» в комнате ожидания. Ведущий меняет правила партии
и начинает игру со своего телефона, а после каждого вскрытия жмёт «Следующий раунд». Ведущий играет наравне со
всеми. Без ведущего «Дальше» решает большинство телефонов (половина, с округлением вверх) или пульт.

**Пульт:** «Начать», правила партии и ведущий — кнопки в комнате ожидания; «Следующий раунд» после вскрытия; «Назад»
открывает меню паузы (правила, исключить игрока, закончить партию).

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждая ставка или нажатие на телефоне, новый игрок или кнопка
пульта не дают включиться заставке следующие 10 минут. Если 10 минут ничего не происходит, заставка включается как
обычно.

### Языки

Английский и русский. При первом запуске — английский; кнопка **Язык** на главном экране или в настройках
переключает его, телевизор запоминает выбор, телефоны следуют за ним.

### Сборка из исходников

Из корня репозитория — те же три команды, что выше. Тесты: `sh perudo/tests/run_all.sh` (Node и Python Playwright с
Chromium, оба языка; один раз `npm install` в `perudo/tests`; `PERUDO_HUB=cs` гоняет тесты телефонов через хаб на
C#, `PERUDO_HUB=lg` — через хаб-службу LG). Правила в том виде, как они сделаны, — в `perudo/NOTES.md`.

### Тексты и авторство

- Правила — классическое перудо (дудо), как в него играют в Южной Америке и в изданных наборах; все тексты, стол,
  стаканы и кости сделаны для этой игры (CSS и SVG); звуки синтезируются.
- QR-коды: qrcode-generator (MIT, © Kazuhiko Arase), внутри `party/party.js`.

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). У библиотеки QR-кодов своя лицензия MIT, она указана выше.

Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_perudo/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
