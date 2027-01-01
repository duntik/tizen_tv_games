# Battleship

The classic sea battle for Samsung Smart TVs (Tizen), for two players. Each player places their fleet in secret on
their own phone and fires from it; the TV shows both seas the way the enemy sees them, as old sea charts — and every
shot: the shell flying across the screen on its trail of smoke, the splash of a miss, the explosion and the fire of
a hit, the ship going down and its wreck left on the sea. The ships are drawn from above, a battleship, cruisers,
destroyers and patrol boats, the same on the TV and on the phones.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- Two players, one phone each. Press **Play**, scan the QR code on the TV and type your name. Anyone else can watch
  from a phone and send reactions to the screen.
- Each player has ten ships on a 10 × 10 sea: one 4-decker, two 3-deckers, three 2-deckers and four 1-deckers.
  Ships are straight lines and may not touch each other, not even at a corner (the game rules can allow it).
- Placing the fleet, on the phone: tap a cell and the selected ship goes there; tap a ship to pick it, tap it again
  to turn it, or drag it with a finger. **Random** places the whole fleet, **Ready!** sends it. The TV shows only
  who is ready, never the ships; **Change my fleet** takes «ready» back until the other player is ready too.
- The battle: on your turn the phone shows the enemy sea, big, with your own fleet in the corner. Tap a cell to aim
  and tap it again (or **Fire!**). **Miss** — a splash, and the turn passes. **Hit** — the ship burns and you fire
  again. **Sunk** — the whole ship goes down, and the water around it is marked: no ship can be there.
- While the other player fires, your phone shows your own fleet with the damage and their last shot.
- Whoever sinks the whole enemy fleet wins. The final screen shows the hits, the accuracy and the evening's score;
  **Rematch** starts a new game with the same two players (the loser fires first).
- Game rules (in the lobby or Settings): ships may not touch on/off, hit — fire again on/off, marks around sunk
  ships on/off, a shot timer (off, 20–60 s; when time runs out the TV fires for the player, next to a wounded ship
  if there is one).
- Graphics (Settings): auto, high, low or minimum. Auto starts at low on a TV and gets simpler by itself if frames
  come slowly; press 0 three times on the remote for a frame counter.

## Screenshots

| | |
|---|---|
| ![A hit: the explosion and «Hit! Fire again!»](docs/screenshots/02-play-en.png) | ![A ship sunk](docs/screenshots/07-sunk-en.png) |
| ![The placement: one player ready](docs/screenshots/06-place-en.png) | ![The lobby with the QR code](docs/screenshots/05-lobby-en.png) |
| ![The battle in Russian](docs/screenshots/10-battle-ru.png) | ![The final screen with the evening's score](docs/screenshots/08-final-en.png) |
| ![Late in the battle: the wrecks of the sunk ships](docs/screenshots/12-wrecks-en.png) | |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="Aiming on the phone"> <img src="docs/screenshots/09-phone-place-en.png" width="270" alt="Placing the fleet on the phone"> <img src="docs/screenshots/11-phone-fleet-ru.png" width="270" alt="Your own fleet under fire"> <img src="docs/screenshots/13-phone-target-en.png" width="270" alt="A hit burning on the enemy sea, your fleet in the corner">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `Battleship.tpk` from the latest [release](https://github.com/duntik/tizen_game_battleship/releases/latest).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install Battleship.tpk --tv <TV IP>
   ```
3. Open **Battleship** from the TV's app list.

`Battleship.wgt` in the same release is the plain web app. It plays the same, but phones then need a Party Hub
(`party/server.py`) running on a computer in your home network.

An LG webOS build (`com.duntik.lg.battleship`, with its own hub service on the TV) is made by `lg/build.py`.

## Phones

Press **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be
on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. A phone that locks or reloads gets its board back (a fleet being placed is kept on the phone). Someone who
joins mid-game, or a third phone, watches as a spectator.

**The host:** any player can press «Become the host» on the phone in the lobby. The host changes the game rules and
starts the game from the phone. The host plays like the other player.

**The remote:** Start, the game rules and the host are buttons in the lobby; **Place for everyone** places a random
fleet for whoever isn't ready; **Next** skips a shot's animation; Back opens the pause menu (rules, remove a player,
end the game); Play/Pause pauses the battle (the phones can't fire while it is paused). **Rematch**, **New players**
and **Menu** on the final screen — also from the phones.

**The TV stays awake while you play (`.tpk`):** each shot or button press on a phone, a new player joining or a key
on the remote keeps the TV's screensaver away for the next 10 minutes. When nobody has done anything for 10 minutes,
the TV's own screensaver comes as usual.

## Languages

English and Russian. The game starts in English; switch with the **Language** button on the home screen or in
Settings. The TV remembers the choice; the phones follow it (columns A–J in English, А–К in Russian).

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py battleship                                  # battleship/dist/BattleshTV.wgt
python3 tools/build_shell.py battleship                          # build/shell/battleship/ (C# project)
dotnet build build/shell/battleship/TvShell.csproj -c Release    # the .tpk
python3 lg/build.py battleship                                   # lg/dist/com.duntik.lg.battleship.ipk
```

GitHub Actions runs the same steps and commits `shell/dist/battleship.tpk` and the LG package. Tests:
`sh battleship/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; `npm install` in
`battleship/tests` once; `BATTLESHIP_HUB=cs` runs the phone tests against the C# hub, `BATTLESHIP_HUB=lg` against the
LG service hub). The rules as implemented: `battleship/NOTES.md`.

## Content and credits

- The rules are the classic sea battle as it is played on squared paper; every text, the seas, the ships, the
  shells and the explosions were made for this game (CSS and inline SVG); the sounds are synthesised.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_battleship/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Морской бой

Классический морской бой для телевизоров Samsung (Tizen), на двоих. Каждый тайно расставляет флот на своём телефоне
и стреляет с него; телевизор показывает оба поля так, как их видит противник, — и каждый выстрел: полёт снаряда через
весь экран, всплеск при промахе, взрыв и пожар при попадании, тонущий корабль.

### Как играть

- Двое игроков, у каждого телефон. Нажмите **Играть**, отсканируйте QR-код на экране и впишите имя. Остальные могут
  смотреть с телефона и отправлять реакции на экран.
- У каждого десять кораблей на поле 10 × 10: один четырёхпалубный, два трёхпалубных, три двухпалубных и четыре
  однопалубных. Корабли — прямые линии, и они не касаются друг друга, даже углами (в правилах партии это можно
  разрешить).
- Расстановка на телефоне: нажмите клетку — туда встанет выбранный корабль; нажмите корабль, чтобы выбрать, ещё раз —
  повернуть, или перетащите пальцем. **Случайно** расставит весь флот, **Готов!** отправит его. Телевизор показывает
  только, кто готов, — но не корабли; **Изменить расстановку** отменяет «готов», пока соперник не готов.
- Бой: в свой ход на телефоне крупно поле соперника, а в уголке — ваш флот. Нажмите клетку, чтобы прицелиться, и ещё
  раз (или **Огонь!**). **Мимо** — всплеск, ход переходит к сопернику. **Ранил** — корабль горит, стреляете ещё.
  **Убил** — корабль тонет целиком, а клетки вокруг него отмечаются: там кораблей быть не может.
- Пока стреляет соперник, телефон показывает ваш флот с повреждениями и его последний выстрел.
- Кто первым потопит весь флот противника, тот победил. На экране итогов — попадания, точность и счёт за вечер;
  **Реванш** — новая партия теми же игроками (первым стреляет проигравший).
- Правила партии (в комнате ожидания или в настройках): корабли не касаются вкл/выкл, попал — стреляй ещё вкл/выкл,
  обводка потопленных вкл/выкл, время на выстрел (без таймера или 20–60 с; кто не успел — за него стреляет телевизор,
  рядом с раненым кораблём, если он есть).

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать IP
компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `Battleship.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_battleship/releases/latest).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install Battleship.tpk --tv <IP телевизора>
   ```
3. Откройте **Морской бой** в списке приложений телевизора.

`Battleship.wgt` в том же релизе — та же игра как обычное веб-приложение, но тогда телефонам нужен Party Hub
(`party/server.py`) на компьютере в домашней сети.

Сборка для LG webOS (`com.duntik.lg.battleship`, со своей службой-хабом на телевизоре) делается `lg/build.py`.

### Телефоны

Нажмите **Играть** и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть в
той же сети Wi-Fi, что и телевизор. Ставить ничего не нужно: страница для телефона открывается с самого телевизора,
интернет не нужен. Если телефон заснул или страницу перезагрузили, поле вернётся (недорасставленный флот хранится на
телефоне). Кто подключился посреди партии или третьим, становится зрителем.

**Ведущий:** любой игрок может нажать на телефоне «Стать ведущим» в комнате ожидания. Ведущий меняет правила партии и
начинает игру со своего телефона. Ведущий играет наравне с соперником.

**Пульт:** «Начать», правила партии и ведущий — кнопки в комнате ожидания; **Расставить за всех** ставит случайный
флот тем, кто не готов; **Дальше** пропускает анимацию выстрела; «Назад» открывает меню паузы (правила, исключить
игрока, закончить партию); Play/Pause ставит бой на паузу (телефоны в это время не стреляют). **Реванш**, **Другие
игроки** и **В меню** на экране итогов — и с телефонов.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый выстрел или нажатие на телефоне, новый игрок или кнопка
пульта не дают включиться заставке следующие 10 минут. Если 10 минут ничего не происходит, заставка включается как
обычно.

### Языки

Английский и русский. При первом запуске — английский; кнопка **Язык** на главном экране или в настройках
переключает его, телевизор запоминает выбор, телефоны следуют за ним (столбцы А–К по-русски, A–J по-английски).

### Сборка из исходников

Из корня репозитория — те же команды, что выше. Тесты: `sh battleship/tests/run_all.sh` (Node и Python Playwright с
Chromium, оба языка; один раз `npm install` в `battleship/tests`; `BATTLESHIP_HUB=cs` гоняет тесты телефонов через хаб
на C#, `BATTLESHIP_HUB=lg` — через хаб-службу LG). Правила в том виде, как они сделаны, — в `battleship/NOTES.md`.

### Тексты и авторство

- Правила — классический морской бой, как в него играют на листке в клетку; все тексты, поля, корабли, снаряды и
  взрывы сделаны для этой игры (CSS и SVG); звуки синтезируются.
- QR-коды: qrcode-generator (MIT, © Kazuhiko Arase), внутри `party/party.js`.

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). У библиотеки QR-кодов своя лицензия MIT, она указана выше.

Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_battleship/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
