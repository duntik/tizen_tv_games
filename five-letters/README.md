# Five Letters

A word-guessing game for Samsung Smart TVs (Tizen), played with the TV remote: find the hidden five-letter word in six tries.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- Type a five-letter word on the on-screen keyboard: arrows move, **OK** types a letter, **Back** deletes one.
  The colour keys work too: red deletes, green checks, yellow opens a hint.
- After each try the letters are marked: green square — right letter in the right place, yellow circle — the letter
  is in the word but somewhere else, dark — not in the word. The shapes differ as well as the colours, and Settings
  has a high-contrast palette.
- **Word of the day** is the same on every TV on that date, one game a day, with a day streak.
  **Free play** gives a new word whenever you like.
- Stuck? Up to three hints per word: its category, an association, one of its letters. Each hint costs points.
- Statistics keep games played, wins, streaks, the try you usually solve on, and your best score.
- From 1 December to 15 January there is a **Christmas** tile with festive words (Settings: festive mode auto / always / off, snow on or off).
- The game is saved after every try, so you can leave and come back.
- **The TV stays awake while you think** (the `.tpk` app): every key on the remote keeps the TV's screensaver away for
  the next 10 minutes. After 10 minutes without a key press the TV's own screensaver comes as usual about 2 minutes
  later, so an OLED screen is protected if you walk away.

## Screenshots

| | |
|---|---|
| ![A game in progress](docs/screenshots/02-play-en.png) | ![Result](docs/screenshots/03-result-en.png) |
| ![Home screen in Russian](docs/screenshots/04-home-ru.png) | ![Christmas season](docs/screenshots/05-festive-en.png) |

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `FiveLetters.tpk` from the latest [release](https://github.com/duntik/tizen_game_5letters/releases).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install FiveLetters.tpk --tv <TV IP>
   ```
3. Open **Five Letters** from the TV's app list.

The release also has `FiveLetters.wgt`, the same game as a plain Tizen web app, for Tizen Studio or any other `.wgt` installer.

## Languages

English and Russian, each with its own word list, keyboard (QWERTY / ЙЦУКЕН), daily word and statistics.
The game starts in English; the **Language** button on the home screen (or the last row in Settings) switches it,
and the TV remembers the choice. The Russian version uses nouns only and treats ё as е.

## Build from source

From the root of this repository (Python 3.8+, and .NET 8 for the `.tpk`):

```
python3 kit/build.py five-letters                                       # five-letters/dist/Bukvy5Game.wgt
python3 tools/build_shell.py five-letters --packs five-letters/packs-data # build/shell/five-letters/ (C# project)
dotnet build build/shell/five-letters/TvShell.csproj -c Release          # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release.
Tests: `sh five-letters/tests/run_all.sh` (Python + Playwright with Chromium; both languages).
`python3 five-letters/tests/screenshots.py` remakes the pictures in `docs/`.

## Content and credits

- Russian valid guesses and answers come from the OpenCorpora dictionary (CC BY-SA 3.0, via `pymorphy3-dicts-ru`)
  and [Harrix/Russian-Nouns](https://github.com/Harrix/Russian-Nouns) (MIT, © Anton Sergienko); answer candidates were
  ranked with [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (CC BY-SA 4.0, OpenSubtitles 2018)
  and then picked by hand.
- English valid guesses: [SCOWL](http://wordlist.aspell.net/) © 2000–2016 Kevin Atkinson (permissive licence, text in
  `tools/words/en/SCOWL-Copyright.txt`). English answers, all hints and the festive words were written by hand for this game.
- Because of the share-alike sources, the bundled word lists (`src/words-*.js`, `tools/words/`) are distributed under
  CC BY-SA. Details: `tools/words/LICENSES.md`.

## License

Code: MIT — see [LICENSE](../LICENSE). The word lists keep their own licences, listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_5letters/issues/new/choose) — please include your TV model and app version.

---

## Русский

# 5 букв

Игра в слова для телевизоров Samsung (Tizen), играется с пульта: угадай загаданное слово из пяти букв за шесть попыток.

### Как играть

- Слово набирается на экранной клавиатуре: стрелки — выбор буквы, **OK** — ввести, **Назад** — стереть.
  Цветные кнопки тоже работают: красная стирает, зелёная проверяет, жёлтая открывает подсказку.
- После каждой попытки буквы подсвечиваются: зелёный квадрат — буква на своём месте, жёлтый круг — буква есть,
  но в другом месте, тёмная — такой буквы нет. Отличаются и цвет, и форма, а в настройках есть контрастная палитра.
- **Слово дня** одно на всех в этот день, одна игра в день и серия дней. **Свободная игра** — новые слова без ограничений.
- Застрял — до трёх подсказок на слово: категория, ассоциация, одна из букв. Каждая подсказка стоит очков.
- В статистике — сыгранные партии, победы, серии, с какой попытки обычно угадываешь и лучший счёт.
- С 1 декабря по 15 января появляется **новогодняя** плитка с праздничными словами (в настройках: новогодний режим
  авто / всегда / выключен, снег).
- Игра сохраняется после каждой попытки — можно выйти и вернуться.
- **Телевизор не засыпает, пока вы думаете** (приложение `.tpk`): любая кнопка пульта отодвигает заставку телевизора
  на 10 минут. Если 10 минут ничего не нажимать, заставка включается как обычно, примерно через 2 минуты, — так
  OLED-экран защищён, если вы отошли.

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать
IP компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `FiveLetters.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_5letters/releases).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install FiveLetters.tpk --tv <IP телевизора>
   ```
3. Откройте **5 букв** в списке приложений телевизора.

В релизе есть и `FiveLetters.wgt` — та же игра как обычное веб-приложение Tizen, для Tizen Studio или другого установщика `.wgt`.

### Языки

Английский и русский, у каждого свой словарь, своя клавиатура (QWERTY / ЙЦУКЕН), своё слово дня и статистика.
При первом запуске игра на английском; кнопка **Язык** на главном экране (или последняя строка в настройках)
переключает язык, телевизор запоминает выбор. В русской версии загаданы только существительные, ё вводится как е.

### Сборка из исходников

Из корня репозитория (Python 3.8+, для `.tpk` — .NET 8) — те же три команды, что выше. GitHub Actions выполняет их
на каждый push и прикладывает оба файла к релизу. Тесты: `sh five-letters/tests/run_all.sh` (Python + Playwright с
Chromium, оба языка). Картинки в `docs/` пересоздаёт `python3 five-letters/tests/screenshots.py`.

### Слова и авторство

- Русские допустимые слова и ответы — из словаря OpenCorpora (CC BY-SA 3.0, пакет `pymorphy3-dicts-ru`) и
  [Harrix/Russian-Nouns](https://github.com/Harrix/Russian-Nouns) (MIT, © Антон Сергиенко); кандидатов в ответы
  упорядочили по [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (CC BY-SA 4.0, OpenSubtitles 2018)
  и отобрали вручную.
- Английские допустимые слова — [SCOWL](http://wordlist.aspell.net/) © 2000–2016 Kevin Atkinson (свободная лицензия,
  текст в `tools/words/en/SCOWL-Copyright.txt`). Английские ответы, все подсказки и праздничные слова написаны вручную для этой игры.
- Из-за источников с условием share-alike словари игры (`src/words-*.js`, `tools/words/`) распространяются по CC BY-SA.
  Подробности — в `tools/words/LICENSES.md`.

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). У словарей свои лицензии, они перечислены выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_5letters/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
