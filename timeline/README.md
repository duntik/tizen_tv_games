# Timeline

A party game for Samsung TVs: put events in order on one timeline — history, inventions, space, film and music —
with the remote or with everyone's phones.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- The timeline shows events in order, each with its year. A new card comes without one.
- Move along the line with ◀ ▶ to the gap where the event belongs and press OK. The card shows its year.
- **Play**: pick a hall. You have three lives; a wrong place costs one. The longer the line, the tighter the gaps.
- **Daily game**: ten cards, the same on every TV that day, no lives. Only the first try counts.
- **With phones**: every round, everyone gets the same 4–5 events on their phone and puts them in order.
  One point per event in the right place, two more for a perfect order.
- From 1 December to 15 January a festive hall opens, with ten short games (switch it off or keep it on in Settings).

## Screenshots

| | |
|---|---|
| ![Placing a card](docs/screenshots/02-play-en.png) | ![The festive hall](docs/screenshots/05-festive-en.png) |
| ![The phone controller](docs/screenshots/03-phone-en.png) | ![Home screen in Russian](docs/screenshots/04-home-ru.png) |

## Install

You need a Samsung TV in Developer Mode and [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung).

1. Download `Timeline.tpk` from the latest [release](https://github.com/duntik/tizen_game_timeline/releases/latest).
2. Install it with the Apps2Samsung desktop app, or from the command line:
   ```
   apps2samsung-cli install Timeline.tpk --tv <TV IP>
   ```

`Timeline.wgt` in the same release is the plain web app. It plays the same, but phones then need a Party Hub
(`party/server.py`) running on a computer in your home network.

## Phones

Open "With phones" on the TV and scan the QR code. Phones must be on the same Wi-Fi as the TV. Nothing to install:
the phone page comes from the TV itself, and the game works without internet. Players can join late, and
a phone that locks or reloads goes back into the game.

**The TV's buttons on the phones:** «Next round» after the reveal and «Play again» / «Close the room» on the results; the TV shows «From phones: 1 of 2» by the button. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian. The game starts in English; switch with the "Language" button on the home screen or in
Settings. The TV remembers the choice. The halls differ a little: English has British history and Reality TV,
Russian has Russian history and Russian reality shows.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py timeline                                       # timeline/dist/TimelineTV.wgt
python3 tools/build_shell.py timeline --packs timeline/packs-data   # build/shell/timeline/ (C# project)
dotnet build build/shell/timeline/TvShell.csproj -c Release         # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release.
Tests: `timeline/tests/run_all.sh` (Python Playwright with Chromium, and Node). Developer notes: `timeline/NOTES.md`.

## Content and credits

- 613 Russian and 504 English events (plus 141 and 122 festive ones), written and checked by hand for this game
  (`timeline/src/data*.js`). The Russian reality-show hall was built from research notes with a source for every year (`timeline/tools/`).
- With a Party Hub the game can add more events from [Wikidata](https://www.wikidata.org/) (CC0), built by
  `timeline/packs/timeline_events.py`.
- QR codes: qrcode-generator (MIT), inside `party/party.js`.

## License

Code: MIT — see LICENSE. The data listed above keeps its own licence.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_timeline/issues/new/choose) — please include your TV model and app version.

---

## Русский

**Хронология** — игра для телевизоров Samsung: расставь события на одной ленте — история, изобретения, космос, кино
и музыка. Играть можно с пультом или всей компанией с телефонов.

![Главный экран](docs/screenshots/04-home-ru.png)

## Как играть

- На ленте события по порядку, у каждого виден год. Новая карта приходит без года.
- Стрелками ◀ ▶ выбери промежуток, где этому событию место, и нажми OK. Карта откроет свой год.
- **Играть** — выбираешь зал. Жизней три, ошибка стоит одной. Чем длиннее лента, тем теснее промежутки.
- **Игра дня** — десять карт, в этот день одинаковых на всех телевизорах, без жизней. Засчитывается первая попытка.
- **С телефонами** — в каждом раунде все получают на телефон одни и те же 4–5 событий и расставляют их по порядку.
  Очко за каждое событие на своём месте и ещё два за безупречный порядок.
- С 1 декабря по 15 января открыт новогодний зал с десятью короткими партиями (в настройках его можно выключить или
  оставить на весь год).

## Скриншоты

| | |
|---|---|
| ![Карта ставится на ленту](docs/screenshots/02-play-en.png) | ![Новогодний зал](docs/screenshots/05-festive-en.png) |
| ![Телефон-пульт](docs/screenshots/03-phone-en.png) | ![Главный экран по-английски](docs/screenshots/01-home-en.png) |

## Установка

Нужен телевизор Samsung в режиме разработчика (Developer Mode) и [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung).

1. Скачай `Timeline.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_timeline/releases/latest).
2. Установи его через приложение Apps2Samsung на компьютере или из командной строки:
   ```
   apps2samsung-cli install Timeline.tpk --tv <IP телевизора>
   ```

`Timeline.wgt` в том же релизе — обычное веб-приложение. Играется так же, но для телефонов тогда нужен Party Hub
(`party/server.py`) на компьютере в домашней сети.

## Телефоны

На телевизоре открой «С телефонами» и отсканируй QR-код. Телефоны должны быть в той же сети Wi-Fi, что и телевизор.
Ничего ставить не нужно: страницу для телефона раздаёт сам телевизор, интернет не нужен. Присоединиться можно и посреди
игры, а телефон, который заснул или перезагрузил страницу, вернётся в игру.

**Кнопки телевизора на телефонах:** «Следующий раунд» после ответа, а на итогах — сыграть ещё или закрыть комнату; телевизор пишет у кнопки, сколько телефонов уже нажали. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

## Языки

Английский и русский. При первом запуске игра на английском; переключается кнопкой «Язык» на главном экране или в
настройках, телевизор запоминает выбор. Залы немного разные: в английском — история Британии и реалити-шоу Британии
и США, в русском — история России и русские реалити.

## Сборка из исходников

Из корня репозитория (Python 3; для `.tpk` ещё .NET 8):

```
python3 kit/build.py timeline                                       # timeline/dist/TimelineTV.wgt
python3 tools/build_shell.py timeline --packs timeline/packs-data   # build/shell/timeline/ (проект C#)
dotnet build build/shell/timeline/TvShell.csproj -c Release         # .tpk
```

GitHub Actions делает то же самое при каждом push и прикладывает оба файла к релизу.
Тесты: `timeline/tests/run_all.sh` (Python Playwright с Chromium и Node). Заметки разработчика — `timeline/NOTES.md`.

## Данные и благодарности

- 613 событий на русском и 504 на английском (и ещё 141 и 122 новогодних), написаны и проверены вручную для этой
  игры (`timeline/src/data*.js`). Зал русских реалити собран по исследованиям с источником для каждого года (`timeline/tools/`).
- С Party Hub игра может добавить события из [Викиданных](https://www.wikidata.org/) (CC0) — их собирает
  `timeline/packs/timeline_events.py`.
- QR-коды — qrcode-generator (MIT), внутри `party/party.js`.

## Лицензия

Код — MIT, см. LICENSE. У данных из списка выше своя лицензия.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_timeline/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
