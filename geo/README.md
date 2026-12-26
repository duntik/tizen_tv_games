# Geo

A geography quiz for Samsung TVs: name the country from its flag, its outline, its place on the map or its capital,
alone with the remote or with the whole family on their phones.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- Every question has four answers. Pick one with the arrows and press OK, or press 1–4 on the remote.
- A right answer is worth 100 points, plus up to 50 for answering quickly. "Hard" counts double.
- **Daily game**: ten mixed questions, the same on every TV that day. Only your first try counts.
- **Free play**: choose the topic (flags, outlines, capitals, the map or a mix), a region and a level.
  Countries you get wrong come back more often.
- **With phones**: everyone answers on their own phone; the TV shows the question, who has answered and the scores.
- All 193 UN member states are in the game.

## Screenshots

| | |
|---|---|
| ![A flag question](docs/screenshots/02-play-en.png) | ![A map question](docs/screenshots/05-map-en.png) |
| ![The phone controller](docs/screenshots/03-phone-en.png) | ![Home screen in Russian](docs/screenshots/04-home-ru.png) |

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

**Гео** — викторина по географии для телевизоров Samsung: узнай страну по флагу, по очертаниям, по месту на карте или по
столице — одному с пультом или всей семьёй с телефонов.

![Главный экран](docs/screenshots/04-home-ru.png)

## Как играть

- В каждом вопросе четыре ответа. Выбери стрелками и нажми OK — или сразу цифру 1–4 на пульте.
- Верный ответ — 100 очков и до 50 сверху за скорость. На «Сложно» очки удваиваются.
- **Игра дня** — десять вопросов вперемешку, в этот день одинаковые на всех телевизорах. Засчитывается первая попытка.
- **Свободная игра** — выбираешь тему (флаги, силуэты, столицы, карта или всё сразу), регион и сложность.
  Страны, в которых ошибаешься, попадаются чаще.
- **С телефонами** — каждый отвечает со своего телефона, на телевизоре вопрос, кто уже ответил, и счёт.
- В игре все 193 страны — члены ООН.

## Скриншоты

| | |
|---|---|
| ![Вопрос по флагу](docs/screenshots/02-play-en.png) | ![Вопрос по карте](docs/screenshots/05-map-en.png) |
| ![Телефон-пульт](docs/screenshots/03-phone-en.png) | ![Главный экран по-английски](docs/screenshots/01-home-en.png) |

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
- Названия стран и столиц — таблица, проверенная вручную (`geo/tools/`), сверена с
  [i18n-iso-countries](https://github.com/michaelwittig/node-i18n-iso-countries) (MIT). С Party Hub игра может брать их
  и из [Викиданных](https://www.wikidata.org/) (CC0).
- QR-коды — qrcode-generator (MIT), внутри `party/party.js`.

## Лицензия

Код — MIT, см. LICENSE. У данных и картинок из списка выше свои лицензии.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_geo/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
