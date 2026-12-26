# Higher or Lower

A quiz for Samsung TVs: two cards, one number hidden — is it higher or lower? Mountains, rivers, cities, films,
famous birthdays. Play with the remote or with everyone's phones.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- The left card shows its value. Guess whether the right one is higher (▲) or lower (▼) and press OK.
- Every right answer adds one to the streak; the right card moves to the left and a new one comes in.
  The longer the streak, the closer the values. One mistake ends the game.
- **Play**: one topic or "Everything" (topics take turns). Each topic keeps its own record.
- **Daily game**: ten pairs, the same on every TV that day; a miss does not end it. Only the first try counts.
- **With phones**: ten rounds; everyone answers on their own phone. A right answer is worth 100 points,
  plus up to 50 for answering quickly.
- From 1 December to 15 January a festive game with five winter topics appears (or keep it on all year in Settings).

## Screenshots

| | |
|---|---|
| ![A pair of cards](docs/screenshots/02-play-en.png) | ![The festive game](docs/screenshots/05-festive-en.png) |
| ![The phone controller](docs/screenshots/03-phone-en.png) | ![Home screen in Russian](docs/screenshots/04-home-ru.png) |

## Install

You need a Samsung TV in Developer Mode and [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung).

1. Download `HigherorLower.tpk` from the latest [release](https://github.com/duntik/tizen_game_higherlower/releases/latest).
2. Install it with the Apps2Samsung desktop app, or from the command line:
   ```
   apps2samsung-cli install HigherorLower.tpk --tv <TV IP>
   ```

`HigherorLower.wgt` in the same release is the plain web app. It plays the same, but phones then need a Party Hub
(`party/server.py`) running on a computer in your home network.

## Phones

Open "With phones" on the TV and scan the QR code. Phones must be on the same Wi-Fi as the TV. Nothing to install:
the phone page comes from the TV itself, and the game works without internet. Players can join late, and a phone
that locks or reloads goes back into the game.

**The TV's buttons on the phones:** «Next» after each reveal and «Play again» / «To the room» on the podium. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian. The game starts in English; switch with the "Language" button on the home screen or in
Settings. The TV remembers the choice. The facts differ a little between the languages: English has British and
American films, people and landmarks, Russian has Russian ones.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py higher-lower                                           # higher-lower/dist/HigherLowr.wgt
python3 tools/build_shell.py higher-lower --packs higher-lower/packs-data   # build/shell/higher-lower/ (C# project)
dotnet build build/shell/higher-lower/TvShell.csproj -c Release             # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release.
Tests: `higher-lower/tests/run_all.sh` (Python Playwright with Chromium, and Node). Developer notes:
`higher-lower/NOTES.md`.

## Content and credits

- 641 English and 648 Russian facts in eight topics (plus 209 and 245 festive ones), written and rounded by hand for
  this game (`higher-lower/src/data*.js`). Close pairs are never asked, so small disagreements between sources
  cannot flip an answer.
- With a Party Hub the game can load more facts from [Wikidata](https://www.wikidata.org/) (CC0), built by
  `higher-lower/packs/hl_facts.py`, and show photos from [Wikimedia Commons](https://commons.wikimedia.org/)
  (each under its own free licence, credited on the photo with its author and licence; loaded from Commons at play
  time, not shipped).
- QR codes: qrcode-generator (MIT), inside `party/party.js`.

## License

Code: MIT — see LICENSE. The data listed above keeps its own licence.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_higherlower/issues/new/choose) — please include your TV model and app version.

---

## Русский

**Больше-меньше** — викторина для телевизоров Samsung: две карточки, у одной число спрятано — больше или меньше?
Горы, реки, города, фильмы, кто когда родился. Играть можно с пультом или всей компанией с телефонов.

![Главный экран](docs/screenshots/04-home-ru.png)

## Как играть

- На левой карточке значение видно. Угадай, больше у правой (▲) или меньше (▼), и нажми OK.
- Каждый верный ответ — плюс один к серии; правая карточка уходит налево, справа появляется новая.
  Чем длиннее серия, тем ближе значения. Одна ошибка — и игра окончена.
- **Играть** — одна тема или «Всё подряд» (темы чередуются). У каждой темы свой рекорд.
- **Игра дня** — десять пар, в этот день одинаковых на всех телевизорах; ошибка игру не заканчивает. Засчитывается
  первая попытка.
- **С телефонами** — десять раундов, каждый отвечает со своего телефона. Верный ответ — 100 очков и до 50 сверху
  за скорость.
- С 1 декабря по 15 января появляется новогодняя игра с пятью зимними темами (в настройках её можно оставить на
  весь год).

## Скриншоты

| | |
|---|---|
| ![Пара карточек](docs/screenshots/02-play-en.png) | ![Новогодняя игра](docs/screenshots/05-festive-en.png) |
| ![Телефон-пульт](docs/screenshots/03-phone-en.png) | ![Главный экран по-английски](docs/screenshots/01-home-en.png) |

## Установка

Нужен телевизор Samsung в режиме разработчика (Developer Mode) и [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung).

1. Скачай `HigherorLower.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_higherlower/releases/latest).
2. Установи его через приложение Apps2Samsung на компьютере или из командной строки:
   ```
   apps2samsung-cli install HigherorLower.tpk --tv <IP телевизора>
   ```

`HigherorLower.wgt` в том же релизе — обычное веб-приложение. Играется так же, но для телефонов тогда нужен
Party Hub (`party/server.py`) на компьютере в домашней сети.

## Телефоны

На телевизоре открой «С телефонами» и отсканируй QR-код. Телефоны должны быть в той же сети Wi-Fi, что и телевизор.
Ничего ставить не нужно: страницу для телефона раздаёт сам телевизор, интернет не нужен. Присоединиться можно и
посреди игры, а телефон, который заснул или перезагрузил страницу, вернётся в игру.

**Кнопки телевизора на телефонах:** «Дальше» после каждого ответа, а на пьедестале — сыграть ещё раз или вернуться в комнату. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

## Языки

Английский и русский. При первом запуске игра на английском; переключается кнопкой «Язык» на главном экране или в
настройках, телевизор запоминает выбор. Факты в языках немного разные: в английском — британские и американские
фильмы, люди и достопримечательности, в русском — наши.

## Сборка из исходников

Из корня репозитория (Python 3; для `.tpk` ещё .NET 8):

```
python3 kit/build.py higher-lower                                           # higher-lower/dist/HigherLowr.wgt
python3 tools/build_shell.py higher-lower --packs higher-lower/packs-data   # build/shell/higher-lower/ (проект C#)
dotnet build build/shell/higher-lower/TvShell.csproj -c Release             # .tpk
```

GitHub Actions делает то же самое при каждом push и прикладывает оба файла к релизу.
Тесты: `higher-lower/tests/run_all.sh` (Python Playwright с Chromium и Node). Заметки разработчика —
`higher-lower/NOTES.md`.

## Данные и благодарности

- 648 фактов на русском и 641 на английском в восьми темах (и ещё 245 и 209 новогодних), записаны и округлены
  вручную для этой игры (`higher-lower/src/data*.js`). Слишком близкие пары не задаются, так что небольшие
  расхождения источников не могут поменять ответ.
- С Party Hub игра может брать больше фактов из [Викиданных](https://www.wikidata.org/) (CC0) — их собирает
  `higher-lower/packs/hl_facts.py` — и показывать фото с [Wikimedia Commons](https://commons.wikimedia.org/)
  (у каждого своя свободная лицензия, на фото подписаны автор и лицензия; загружаются с Commons во время игры,
  в приложение не входят).
- QR-коды — qrcode-generator (MIT), внутри `party/party.js`.

## Лицензия

Код — MIT, см. LICENSE. У данных из списка выше своя лицензия.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_higherlower/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
