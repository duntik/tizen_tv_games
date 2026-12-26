# Hat Game

A party word game for Samsung Smart TVs (Tizen): explain words to your team before the timer runs out. Phones can hold
the secret word, but the remote is enough.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- Split into 2–4 teams. Teams take turns; in each turn one player explains and their team guesses.
- The word appears on the explainer's phone, or on the TV after a "Turn away!" screen if nobody has a phone.
  **OK** = got it, **▶** = skip, **◀** = mistake (or the buttons on the phone). Turns last 30, 45, 60 or 90 seconds.
- Three games:
  - **Hat Game** — the same 20–60 words go through three rounds: describe in words, act out, one word only.
  - **Charades** — gestures and faces only, for a set number of laps.
  - **Alias** — describe in words; the first team to reach the target score wins.
- No words with the same root, no translations, no "it starts with…". Penalties for skips and mistakes are set in the game setup.
- After each turn the TV lists the words, and the host can correct any of them before the score is written.
- Word sets: easy, medium, hard, films, food, animals, jobs, travel, kids, a mix, and "words of the day".
- From 1 December to 15 January there is a **Christmas Hat Game** tile with festive words and team names.
- A game survives a TV restart: the home screen offers to continue.

## Screenshots

| | |
|---|---|
| ![A turn with the word on the TV](docs/screenshots/02-play-en.png) | ![Phones: team choice, the explainer's card, the other team](docs/screenshots/03-phone-en.png) |
| ![Home screen in Russian](docs/screenshots/04-home-ru.png) | ![Christmas season](docs/screenshots/05-festive-en.png) |

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `HatGame.tpk` from the latest [release](https://github.com/duntik/tizen_game_hat/releases).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install HatGame.tpk --tv <TV IP>
   ```
3. Open **Hat Game** from the TV's app list.

The release also has `HatGame.wgt`, the same game as a plain Tizen web app; with it, phones need a Party Hub
(`party/server.py`) running on a computer in the same network.

## Phones

Phones are optional. Scan the QR code on the TV with the phone camera, type a name and pick a team. No app is needed,
only a browser. The phones must be on the same Wi-Fi as the TV. The `.tpk` runs its own small game server on the TV,
so it works without internet and without any other computer. Players can join late, and a phone that reloads or
locks its screen gets back into the game.

**The TV's buttons on the phones:** Starting a round («Let's go!»), «Save the score» after a turn and «Play again» / «Menu» at the end. Correcting the word list stays on the remote. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian, each with its own word sets, team names and saved games. The game starts in English; the
**Language** button on the home screen (or the last row in Settings) switches it, and the TV remembers the choice.
Phones follow the TV's language.

## Build from source

From the root of this repository (Python 3.8+, and .NET 8 for the `.tpk`):

```
python3 kit/build.py hat                                 # hat/dist/HatPartyTV.wgt
python3 tools/build_shell.py hat --packs hat/packs-data  # build/shell/hat/ (C# project with the game server)
dotnet build build/shell/hat/TvShell.csproj -c Release   # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release.
Tests: `sh hat/tests/run_all.sh` (Node, Python + Playwright with Chromium; both languages, a temporary hub on
127.0.0.1:8931). `python3 hat/tests/screenshots.py` remakes the pictures in `docs/`.

## Content and credits

- Russian words were written by hand for this game and checked against the openrussian.org noun list
  ([Badestrand/russian-dictionary](https://github.com/Badestrand/russian-dictionary), CC BY-SA 4.0); `src/words.js`
  and `tools/ranks.json` are therefore CC BY-SA 4.0. English words were written by hand for this game.
- Optional extra sets (well-known films, cartoons, countries) are built from [Wikidata](https://www.wikidata.org/)
  (CC0) by the content pack in `packs/hat_words.py`.
- The QR code on the TV is drawn with qrcode-generator by Kazuhiko Arase (MIT).

## License

Code: MIT — see [LICENSE](../LICENSE). The word lists and data keep their own licences, listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_hat/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Шляпа

Командная игра в слова для телевизоров Samsung (Tizen): объясни слово своей команде, пока не кончилось время.
Секретное слово можно показывать на телефоне, но хватит и одного пульта.

### Как играть

- Делитесь на 2–4 команды. Ходят по очереди: один объясняет, его команда угадывает.
- Слово появляется на телефоне объясняющего, а если телефонов нет — на телевизоре после экрана «Отвернитесь!».
  **OK** — угадали, **▶** — пропуск, **◀** — ошибка (или кнопки на телефоне). Ход длится 30, 45, 60 или 90 секунд.
- Три игры:
  - **Шляпа** — одни и те же 20–60 слов проходят три раунда: словами, жестами, одним словом.
  - **Крокодил** — только жесты и мимика, заданное число кругов.
  - **Алиас** — объясняешь словами, побеждает команда, первой набравшая нужный счёт.
- Нельзя однокоренные слова, перевод и «начинается на букву». Штрафы за пропуск и ошибку настраиваются перед игрой.
- После хода телевизор показывает список слов, и ведущий может поправить любое, прежде чем записать счёт.
- Наборы слов: лёгкие, средние, сложные, кино, еда, животные, профессии, путешествия, детский, микс и «слова дня».
- С 1 декабря по 15 января появляется плитка **«Новогодняя шляпа»** с праздничными словами и названиями команд.
- Игра переживает перезапуск телевизора: на главном экране будет «Продолжить».

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать
IP компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `HatGame.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_hat/releases).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install HatGame.tpk --tv <IP телевизора>
   ```
3. Откройте **Шляпу** в списке приложений телевизора.

В релизе есть и `HatGame.wgt` — та же игра как обычное веб-приложение Tizen; с ним телефонам нужен Party Hub
(`party/server.py`) на компьютере в той же сети.

### Телефоны

Телефоны — по желанию. Наведите камеру на QR-код на экране, впишите имя и выберите команду. Приложение не нужно,
хватит браузера. Телефоны должны быть в той же сети Wi-Fi, что и телевизор. Версия `.tpk` запускает маленький игровой
сервер прямо на телевизоре, поэтому интернет и другой компьютер не нужны. Можно подключиться посреди игры, а телефон,
который перезагрузил страницу или погас, возвращается в игру.

**Кнопки телевизора на телефонах:** Запуск раунда («Поехали!»), сохранение счёта после хода, а в конце — новая игра или выход в меню. Исправлять список слов — по-прежнему пультом. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

### Языки

Английский и русский, у каждого свои наборы слов, названия команд и сохранённые игры. При первом запуске игра на
английском; кнопка **Язык** на главном экране (или последняя строка в настройках) переключает язык, телевизор
запоминает выбор. Телефоны показывают тот же язык, что и телевизор.

### Сборка из исходников

Из корня репозитория (Python 3.8+, для `.tpk` — .NET 8) — те же три команды, что выше. GitHub Actions выполняет их
на каждый push и прикладывает оба файла к релизу. Тесты: `sh hat/tests/run_all.sh` (Node, Python + Playwright с
Chromium, оба языка, временный хаб на 127.0.0.1:8931). Картинки в `docs/` пересоздаёт `python3 hat/tests/screenshots.py`.

### Слова и авторство

- Русские слова написаны вручную для этой игры и сверены со списком существительных openrussian.org
  ([Badestrand/russian-dictionary](https://github.com/Badestrand/russian-dictionary), CC BY-SA 4.0), поэтому
  `src/words.js` и `tools/ranks.json` распространяются по CC BY-SA 4.0. Английские слова написаны вручную.
- Дополнительные наборы (известные фильмы, мультфильмы, страны) собирает из [Wikidata](https://www.wikidata.org/)
  (CC0) контент-пак `packs/hat_words.py`.
- QR-код на экране рисует qrcode-generator (Kazuhiko Arase, MIT).

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). У словарей и данных свои лицензии, они перечислены выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_hat/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
