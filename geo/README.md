# Geo

Geography games for Samsung TVs: flags, outlines, capitals, cities, sights, pins on the map, neighbours, clues, higher or
lower and a blitz — alone with the remote or with the whole family on their phones.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

Six modes, each with its rules on the screen (free play and the phone lobby):

- **Quiz** — four answers, pick one with the arrows and OK or press 1–4. 100 points plus up to 50 for speed, ×1.5 on
  Medium, ×2 on Hard. Topics: mix, flags (on Hard also 32 territories: Scotland, Greenland, Hong Kong…), outlines,
  capitals, the map, cities and sights (cities, sights, mountains, lakes, deserts, rivers), money and languages.
- **Where is it?** — a city, a sight or a mountain is named: move the cross with the arrows (hold to go faster) and
  press OK to drop the pin; on the world map the first OK zooms in. Up to 1000 points, the closer the more. On phones
  each player gets a map to pinch, zoom and tap; the TV then shows everyone's pins and distances.
- **Higher or lower** — two countries: which has more people, or more land? ◀ or ▶.
- **Clue by clue** — a new clue every five seconds (part of the world, population, language, currency, neighbours,
  the flag); the earlier you answer, the more points.
- **Neighbours** — mark every land neighbour of a country (or of a Russian region / US state) among seven names.
- **Blitz** — one minute, as many answers as you can, with a streak bonus. With phones everyone plays their own
  questions at once.
- **Regions**: the whole world, Europe, Asia, Africa, the Americas, Oceania — and **Russia** (85 regions and their
  centres) and the **USA** (50 states and their capitals).
- **Daily game**: ten mixed questions, the same on every TV that day. Only your first try counts.
- **No repeats**: the game remembers the questions it has asked (per mode, region and language) and goes through all of
  them before any comes back; countries you get wrong still come back more often.
- **Teams** (phones): two teams, the team score is the average of its players.
- Content: 193 UN member states, 531 cities, 106 sights, 120 mountains, lakes, rivers, deserts and waterfalls,
  32 territories' flags, currencies and languages of every country — about 3 700 different questions (1.1.0: 890).

## Screenshots

| | |
|---|---|
| ![A flag question](docs/screenshots/02-play-en.png) | ![A map question](docs/screenshots/05-map-en.png) |
| ![Free play: the modes](docs/screenshots/06-modes-en.png) | ![Where is it?](docs/screenshots/08-pin-answer-en.png) |
| ![Neighbours](docs/screenshots/09-neighbours-en.png) | ![Higher or lower](docs/screenshots/10-higher-lower-en.png) |
| ![Russia: a region on the map](docs/screenshots/11-russia-map-ru.png) | ![Where is it? with phones](docs/screenshots/13-party-pin-en.png) |
| ![The phone controller](docs/screenshots/03-phone-en.png) | ![The phone's map](docs/screenshots/12-phone-pin-en.png) |

## Install

You need a Samsung TV in Developer Mode and [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung).

1. Download `Geo.tpk` from the latest [release](https://github.com/duntik/tizen_game_geo/releases/latest).
2. Install it with the Apps2Samsung desktop app, or from the command line:
   ```
   apps2samsung-cli install Geo.tpk --tv <TV IP>
   ```

`Geo.wgt` in the same release is the plain web app. It plays the same, but phones then need a Party Hub
(`party/server.py`) running on a computer in your home network.

## Phones

Open "With phones" on the TV and scan the QR code. Phones must be on the same Wi-Fi as the TV. Nothing to install:
the phone page comes from the TV itself, and the game works without internet. Players can join late, and a phone
that locks or reloads goes back into the game.

**The TV's buttons on the phones:** With «After an answer: on OK», «Next» after the answer and the scoreboard's button; «Another round» / «Finish» on the podium (the first choice with a majority wins). A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian. The game starts in English; switch with the "Language" button on the home screen or in
Settings. The TV remembers the choice. Country names, capitals and the phone screens change with it.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py geo                                     # geo/dist/GeoGuessTV.wgt
python3 tools/build_shell.py geo --packs geo/packs-data      # build/shell/geo/ (C# project)
dotnet build build/shell/geo/TvShell.csproj -c Release       # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release.
Tests: `geo/tests/run_all.sh` (Python Playwright with Chromium, and Node). How the map data is made: `geo/NOTES.md`.

## Content and credits

- Country shapes and the world map: [Natural Earth](https://www.naturalearthdata.com/) (public domain), via the
  npm package [world-atlas](https://github.com/topojson/world-atlas) (ISC, © Mike Bostock).
- Flags: [flag-icons](https://github.com/lipis/flag-icons) (MIT, © Panayiotis Lipiridis), unmodified.
- Cities, Russian regions and US states: [Natural Earth](https://www.naturalearthdata.com/) populated places and
  admin-1 (public domain); the choice of cities, the regions' centres and the states' capitals, sights and nature are
  hand-checked tables in `geo/tools/tables/` (every position is checked against the map by the build). Population:
  Natural Earth (public domain). Currencies and languages: checked by hand from
  [countries-list](https://github.com/annexare/Countries) (MIT); language names from [CLDR](https://cldr.unicode.org/)
  (Unicode licence).
- Country names and capitals: a hand-checked table in `geo/tools/`, compared against
  [i18n-iso-countries](https://github.com/michaelwittig/node-i18n-iso-countries) (MIT). With a Party Hub the game can
  also load them from [Wikidata](https://www.wikidata.org/) (CC0).
- QR codes: qrcode-generator (MIT), inside `party/party.js`.

## License

Code: MIT — see LICENSE. The data and images listed above keep their own licences.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_geo/issues/new/choose) — please include your TV model and app version.

---

## Русский

**Гео** — игры по географии для телевизоров Samsung: флаги, силуэты, столицы, города, достопримечательности, булавки на
карте, соседи, подсказки, «больше или меньше» и блиц — одному с пультом или всей семьёй с телефонов.

![Главный экран](docs/screenshots/04-home-ru.png)

## Как играть

Шесть режимов, правила каждого — на экране (в свободной игре и в лобби с телефонами):

- **Викторина** — четыре ответа, выбор стрелками и OK или цифрами 1–4. 100 очков и до 50 за скорость, на «Средне» ×1,5,
  на «Сложно» ×2. Темы: микс, флаги (на «Сложно» ещё 32 территории: Шотландия, Гренландия, Гонконг…), силуэты,
  столицы, карта, города и места (города, достопримечательности, горы, озёра, пустыни, реки), валюты и языки.
- **Где это?** — названо место: город, достопримечательность, гора. Двигай крестик стрелками (если держать — быстрее) и
  ставь булавку кнопкой OK; на карте мира первое OK приближает. До 1000 очков: чем ближе, тем больше. С телефонами у
  каждого своя карта (раздвинуть пальцами, коснуться), а телевизор потом показывает все булавки и расстояния.
- **Больше или меньше** — две страны: где больше жителей или площадь? ◀ или ▶.
- **По подсказкам** — каждые пять секунд новая подсказка (часть света, население, язык, валюта, соседи, флаг); чем раньше
  ответишь, тем больше очков.
- **Соседи** — отметь среди семи названий всех соседей страны (или региона России, штата США) по суше.
- **Блиц** — одна минута, сколько успеешь, с бонусом за серию. С телефонами каждый отвечает на свои вопросы одновременно.
- **Регионы**: весь мир, Европа, Азия, Африка, Америка, Океания — и **Россия** (85 регионов и их центры), и **США**
  (50 штатов и их столицы).
- **Игра дня** — десять вопросов вперемешку, в этот день одинаковые на всех телевизорах. Засчитывается первая попытка.
- **Без повторов**: игра помнит заданные вопросы (отдельно для режима, региона и языка) и не повторяет их, пока не
  пройдёт все; страны, в которых ошибаешься, по-прежнему попадаются чаще.
- **Команды** (с телефонами): две команды, очки команды — среднее её игроков.
- Содержимое: 193 страны — члены ООН, 531 город, 106 достопримечательностей, 120 гор, озёр, рек, пустынь и водопадов,
  флаги 32 территорий, валюты и языки всех стран — около 3 700 разных вопросов (в 1.1.0 — 890).

## Скриншоты

| | |
|---|---|
| ![Вопрос по флагу](docs/screenshots/02-play-en.png) | ![Вопрос по карте](docs/screenshots/05-map-en.png) |
| ![Свободная игра: режимы](docs/screenshots/06-modes-en.png) | ![Где это?](docs/screenshots/08-pin-answer-en.png) |
| ![Соседи](docs/screenshots/09-neighbours-en.png) | ![Больше или меньше](docs/screenshots/10-higher-lower-en.png) |
| ![Россия: регион на карте](docs/screenshots/11-russia-map-ru.png) | ![Где это? с телефонами](docs/screenshots/13-party-pin-en.png) |
| ![Телефон-пульт](docs/screenshots/03-phone-en.png) | ![Карта на телефоне](docs/screenshots/12-phone-pin-en.png) |

## Установка

Нужен телевизор Samsung в режиме разработчика (Developer Mode) и [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung).

1. Скачай `Geo.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_geo/releases/latest).
2. Установи его через приложение Apps2Samsung на компьютере или из командной строки:
   ```
   apps2samsung-cli install Geo.tpk --tv <IP телевизора>
   ```

`Geo.wgt` в том же релизе — обычное веб-приложение. Играется так же, но для телефонов тогда нужен Party Hub
(`party/server.py`) на компьютере в домашней сети.

## Телефоны

На телевизоре открой «С телефонами» и отсканируй QR-код. Телефоны должны быть в той же сети Wi-Fi, что и телевизор.
Ничего ставить не нужно: страницу для телефона раздаёт сам телевизор, интернет не нужен. Можно присоединиться
посреди игры, а телефон, который заснул или перезагрузил страницу, вернётся в игру.

**Кнопки телевизора на телефонах:** В режиме «После ответа: по OK» — «Дальше» после ответа и кнопка на табло; на пьедестале — «Ещё раунд» / «Закончить» (побеждает вариант, первым набравший большинство). Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

## Языки

Английский и русский. При первом запуске игра на английском; переключается кнопкой «Язык» на главном экране или в
настройках, телевизор запоминает выбор. Вместе с языком меняются названия стран, столицы и экраны телефонов.

## Сборка из исходников

Из корня репозитория (Python 3; для `.tpk` ещё .NET 8):

```
python3 kit/build.py geo                                     # geo/dist/GeoGuessTV.wgt
python3 tools/build_shell.py geo --packs geo/packs-data      # build/shell/geo/ (проект C#)
dotnet build build/shell/geo/TvShell.csproj -c Release       # .tpk
```

GitHub Actions делает то же самое при каждом push и прикладывает оба файла к релизу.
Тесты: `geo/tests/run_all.sh` (Python Playwright с Chromium и Node). Как собираются данные карты — в `geo/NOTES.md`.

## Данные и благодарности

- Очертания стран и карта мира — [Natural Earth](https://www.naturalearthdata.com/) (общественное достояние), через
  npm-пакет [world-atlas](https://github.com/topojson/world-atlas) (ISC, © Mike Bostock).
- Флаги — [flag-icons](https://github.com/lipis/flag-icons) (MIT, © Panayiotis Lipiridis), без изменений.
- Города, регионы России и штаты США — [Natural Earth](https://www.naturalearthdata.com/) (населённые пункты и
  admin-1, общественное достояние); выбор городов, центры регионов, столицы штатов, достопримечательности и природа —
  таблицы, проверенные вручную (`geo/tools/tables/`; сборка сверяет каждую точку с картой). Население — Natural Earth.
  Валюты и языки — проверены вручную по [countries-list](https://github.com/annexare/Countries) (MIT); названия языков —
  [CLDR](https://cldr.unicode.org/) (лицензия Unicode).
- Названия стран и столиц — таблица, проверенная вручную (`geo/tools/`), сверена с
  [i18n-iso-countries](https://github.com/michaelwittig/node-i18n-iso-countries) (MIT). С Party Hub игра может брать их
  и из [Викиданных](https://www.wikidata.org/) (CC0).
- QR-коды — qrcode-generator (MIT), внутри `party/party.js`.

## Лицензия

Код — MIT, см. LICENSE. У данных и картинок из списка выше свои лицензии.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_geo/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
