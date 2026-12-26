# Same Wavelength

A guessing game on a spectrum for Samsung Smart TVs (Tizen): one player knows where the target is and gives a single
clue, the team turns the needle on the TV and tries to land on it.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- A card has two ends, like "Cold ↔ Hot". A zone is hidden somewhere on the dial: 4 points in the middle, 3 and 2 at
  the sides. Only the psychic sees it.
- The psychic says one clue out loud: something that, in their opinion, sits right where the target is. One idea,
  no numbers.
- The team argues and turns the needle (◀ ▶ on the remote, or the buttons on their phones), then locks it in.
- **Two teams**: the other team bets whether the target is left or right of the needle (+1 if right). The shutter
  opens, points are added, and the first team to the goal (6, 10 or 15) wins. Hit the middle while behind — go again.
- **All together**: one team, 5, 7 or 10 cards, no bet. The middle gives 3 points and an extra card; at the end you
  get a rating of how well you are tuned in.
- Phones are optional. Without them the TV asks everyone but the psychic to look away and shows the target for a few
  seconds.
- Card sets: everyday and kids (277 and 75 cards in English, 263 and 75 in Russian), plus a Christmas set from
  1 December to 15 January. A game in progress is saved; you can leave to the menu and continue later.

## Screenshots

| | |
|---|---|
| ![The reveal](docs/screenshots/02-play-en.png) | ![Two teams in the lobby](docs/screenshots/06-lobby-en.png) |
| ![Home screen in Russian](docs/screenshots/04-home-ru.png) | ![Christmas season](docs/screenshots/05-festive-en.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="The psychic's phone">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `SameWavelength.tpk` from the latest [release](https://github.com/duntik/tizen_game_wavelength/releases/latest).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install SameWavelength.tpk --tv <TV IP>
   ```
3. Open **Same Wavelength** from the TV's app list.

`SameWavelength.wgt` in the same release is the plain web app. It plays the same with the remote; for phones it needs
a Party Hub (`party/server.py`) running on a computer in your home network.

## Phones

Pick a mode on the TV and scan the QR code in the lobby, or open the address under it and type the room code. Phones
must be on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works
without internet. Each phone picks a team (the TV can move players too). The psychic's phone shows the target, the
teammates get the needle buttons, the other team gets the bet. Late joiners go to the smaller team; a phone that
locks or reloads gets its screen back.

**The TV's buttons on the phones:** «Next» after the reveal and «Play again» / «Menu» on the result. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian, each with its own cards written for it (not a translation). The game starts in English; switch
with the **Language** button on the home screen or in Settings. The TV remembers the choice.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py wavelength                                        # wavelength/dist/VolnaGame1.wgt
python3 tools/build_shell.py wavelength --packs wavelength/packs-data  # build/shell/wavelength/ (C# project)
dotnet build build/shell/wavelength/TvShell.csproj -c Release          # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release.
Tests: `sh wavelength/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; run `npm install`
in `wavelength/tests` once). `python3 wavelength/tests/screenshots.py` remakes the pictures in `docs/`. Rules as
implemented: `wavelength/NOTES.md`.

## Content and credits

- All spectrum cards were written for this game and are released as CC0 (`src/cards.js`, `src/cards-en.js`).
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The cards are CC0 and the QR code library is MIT, as listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_wavelength/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Одной волной

Угадайка на шкале для телевизоров Samsung (Tizen): один игрок знает, где цель, и даёт одну подсказку, а команда
крутит стрелку на экране и старается в неё попасть.

### Как играть

- На карточке два края, например «Холодное ↔ Горячее». Где-то на шкале спрятан сектор: 4 очка в центре, по бокам
  3 и 2. Его видит только экстрасенс.
- Экстрасенс говорит вслух одну подсказку — что-то, что, по его мнению, лежит ровно там, где цель. Одна мысль, без чисел.
- Команда спорит и крутит стрелку (◀ ▶ на пульте или кнопки на телефонах), потом фиксирует.
- **Две команды**: соперники ставят, левее цель или правее стрелки (угадали — +1). Шторка открывается, очки
  начисляются, побеждает тот, кто первым наберёт 6, 10 или 15. Попали в центр и всё ещё отстаёте — ходите ещё раз.
- **Все вместе**: одна команда, 5, 7 или 10 карточек, без ставок. Центр даёт 3 очка и лишнюю карточку, в конце —
  оценка вашей «настройки».
- Телефоны не обязательны. Без них телевизор просит всех, кроме экстрасенса, отвернуться и показывает цель несколько секунд.
- Наборы карточек: обычный и детский (263 и 75 по-русски, 277 и 75 по-английски), а с 1 декабря по 15 января ещё и
  новогодний. Начатая игра сохраняется — можно выйти в меню и продолжить позже.

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать
IP компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `SameWavelength.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_wavelength/releases/latest).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install SameWavelength.tpk --tv <IP телевизора>
   ```
3. Откройте **Одной волной** в списке приложений телевизора.

`SameWavelength.wgt` в том же релизе — обычное веб-приложение: с пультом играется так же, а для телефонов ему нужен
Party Hub (`party/server.py`) на компьютере в домашней сети.

### Телефоны

Выберите режим и отсканируйте QR-код в комнате ожидания или откройте адрес под ним и введите код комнаты. Телефоны
должны быть в той же сети Wi-Fi, что и телевизор. Ставить ничего не нужно: страница для телефона открывается с самого
телевизора, интернет не нужен. Каждый выбирает команду на телефоне (пересадить игрока можно и с пульта). У экстрасенса
на телефоне цель, у его команды — кнопки стрелки, у соперников — ставка. Опоздавшие попадают в меньшую команду; если
телефон заснул или страницу перезагрузили, экран вернётся.

**Кнопки телевизора на телефонах:** «Дальше» после раскрытия, а на итогах — сыграть ещё или выйти в меню. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

### Языки

Английский и русский, у каждого свои карточки, написанные отдельно, а не переведённые. При первом запуске —
английский; кнопка **Язык** на главном экране или в настройках переключает его, телевизор запоминает выбор.

### Сборка из исходников

Из корня репозитория (Python 3, для `.tpk` — ещё .NET 8) — те же три команды, что выше. GitHub Actions выполняет их
на каждый push и прикладывает оба файла к релизу. Тесты: `sh wavelength/tests/run_all.sh` (Node и Python Playwright
с Chromium, оба языка; один раз `npm install` в `wavelength/tests`). Картинки в `docs/` пересоздаёт
`python3 wavelength/tests/screenshots.py`. Правила подробно — в `wavelength/NOTES.md`.

### Тексты и авторство

- Все карточки написаны для этой игры и отданы в общественное достояние (CC0): `src/cards.js`, `src/cards-en.js`.
- QR-коды: qrcode-generator (MIT, © Kazuhiko Arase), внутри `party/party.js`.

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). Карточки — CC0, библиотека QR-кодов — MIT, как указано выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_wavelength/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
