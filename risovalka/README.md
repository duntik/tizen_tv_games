# Doodle Party

A drawing game for Samsung Smart TVs (Tizen): one player draws on their phone, the strokes appear live on the TV, and
everyone else types guesses on their own phones.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- **Guess the Drawing** (2–12 players). The artist picks one of three words on the phone and draws it with a finger
  in 60–120 seconds. The others type guesses; the TV shows wrong ones, "close!" for near misses and who got it, never
  the word itself. A faster guess scores more, and the artist scores for every player who guessed. Letters of the
  word open as time runs out; the **Hint** button on the remote opens one more. 1–3 rounds, everyone draws once a round.
- **Telephone** (3–12 players). Everybody writes a phrase (or takes a random one), then the phones pass it on:
  draw the phrase, describe the drawing, draw the description… At the end the TV shows each chain as an album,
  step by step, from the first phrase to what it turned into.
- Word sets: everyday, kids, tricky (English only) or everything. No letters or numbers in the drawings — that is the
  one rule the game can't check for you.
- From 1 December to 15 January there is a **Christmas Doodles** tile with festive words and phrases.
- Back on the remote pauses; a game survives a TV restart and continues with the same players.

## Screenshots

| | |
|---|---|
| ![A drawing appearing on the TV](docs/screenshots/02-play-en.png) | ![Phones: the artist, a guesser typing, a player who got it](docs/screenshots/03-phone-en.png) |
| ![Home screen in Russian](docs/screenshots/04-home-ru.png) | ![Christmas season](docs/screenshots/05-festive-en.png) |

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `DoodleParty.tpk` from the latest [release](https://github.com/duntik/tizen_game_doodle/releases).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install DoodleParty.tpk --tv <TV IP>
   ```
3. Open **Doodle Party** from the TV's app list.

The release also has `DoodleParty.wgt`, the same game as a plain Tizen web app; with it, the phones need a Party Hub
(`party/server.py`) running on a computer in the same network.

## Phones

Every player needs a phone. Scan the QR code on the TV with the phone camera and type a name — no app, only a
browser. The phones must be on the same Wi-Fi as the TV. The `.tpk` runs its own small game server on the TV, so it
works without internet and without any other computer. Players can join a guessing game late; a phone that reloads
mid-drawing keeps its strokes and its place.

**The TV's buttons on the phones:** In the chain game the album turns from the phones («Next ▶»), and the result's «Play again» / «View the album» / «Menu» are on the phones too. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a drawing stroke, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian, each with its own words and phrases (written separately, not translated) and saved games.
The game starts in English; the **Language** button on the home screen (or the last row in Settings) switches it,
and the TV remembers the choice. Phones follow the TV's language.

## Build from source

From the root of this repository (Python 3.8+, and .NET 8 for the `.tpk`):

```
python3 kit/build.py risovalka                                       # risovalka/dist/RisovalkaG.wgt
python3 tools/build_shell.py risovalka --packs risovalka/packs-data  # build/shell/risovalka/ (C# project with the game server)
dotnet build build/shell/risovalka/TvShell.csproj -c Release         # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release.
Tests: `npm install` in `risovalka/tests/` once, then `sh risovalka/tests/run_all.sh` (Node, Python + Playwright with
Chromium; both languages, a temporary hub on 127.0.0.1:8932). `python3 risovalka/tests/screenshots.py` remakes the
pictures in `docs/`.

## Content and credits

- All words and phrases, Russian and English, were written for this game (`tools/words_src.py`, `tools/words_src_en.py`).
- The QR code on the TV is drawn with qrcode-generator by Kazuhiko Arase (MIT).
- No network services are used apart from the game server the phones connect to.

## License

Code: MIT — see [LICENSE](../LICENSE). The words and phrases are covered by the same licence.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_doodle/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Рисовалка

Игра в рисунки для телевизоров Samsung (Tizen): один рисует пальцем на телефоне, линии сразу появляются на
телевизоре, а остальные пишут догадки на своих телефонах.

### Как играть

- **Угадай рисунок** (2–12 игроков). Художник выбирает на телефоне одно из трёх слов и рисует его за 60–120 секунд.
  Остальные пишут догадки; на телевизоре видно неверные ответы, «почти!» и кто угадал — само слово не показывается.
  Чем быстрее угадал, тем больше очков; художник получает очки за каждого угадавшего. Ближе к концу открываются
  буквы, кнопка **Подсказка** на пульте открывает ещё одну. 1–3 круга, за круг каждый рисует один раз.
- **Испорченный телефон** (3–12 игроков). Каждый пишет фразу (или берёт случайную), дальше телефоны передают её
  по кругу: нарисуй фразу, опиши рисунок, нарисуй описание… В конце телевизор показывает каждую цепочку как альбом,
  шаг за шагом — от первой фразы до того, во что она превратилась.
- Наборы слов: обычные, детские или все вместе. Писать буквы и цифры на рисунке нельзя — это единственное правило,
  которое игра не проверит за вас.
- С 1 декабря по 15 января появляется плитка **«Новогодняя рисовалка»** с праздничными словами и фразами.
- **Назад** на пульте ставит паузу; игра переживает перезапуск телевизора и продолжается с теми же игроками.

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать
IP компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `DoodleParty.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_doodle/releases).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install DoodleParty.tpk --tv <IP телевизора>
   ```
3. Откройте **Рисовалку** в списке приложений телевизора.

В релизе есть и `DoodleParty.wgt` — та же игра как обычное веб-приложение Tizen; с ним телефонам нужен Party Hub
(`party/server.py`) на компьютере в той же сети.

### Телефоны

Телефон нужен каждому игроку. Наведите камеру на QR-код на экране и впишите имя — приложение не нужно, хватит
браузера. Телефоны должны быть в той же сети Wi-Fi, что и телевизор. Версия `.tpk` запускает маленький игровой сервер
прямо на телевизоре, поэтому интернет и другой компьютер не нужны. В «Угадай рисунок» можно подключиться посреди игры;
телефон, перезагрузивший страницу во время рисования, сохраняет свои линии и место в игре.

**Кнопки телевизора на телефонах:** В игре-цепочке альбом листается с телефонов, а на итогах можно сыграть ещё, посмотреть альбом или выйти в меню. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, штрих рисунка, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

### Языки

Английский и русский, у каждого свои слова и фразы (написаны отдельно, а не переведены) и свои сохранённые игры.
При первом запуске игра на английском; кнопка **Язык** на главном экране (или последняя строка в настройках)
переключает язык, телевизор запоминает выбор. Телефоны показывают тот же язык, что и телевизор.

### Сборка из исходников

Из корня репозитория (Python 3.8+, для `.tpk` — .NET 8) — те же три команды, что выше. GitHub Actions выполняет их на
каждый push и прикладывает оба файла к релизу. Тесты: один раз `npm install` в `risovalka/tests/`, затем
`sh risovalka/tests/run_all.sh` (Node, Python + Playwright с Chromium, оба языка, временный хаб на 127.0.0.1:8932).
Картинки в `docs/` пересоздаёт `python3 risovalka/tests/screenshots.py`.

### Слова и авторство

- Все слова и фразы, русские и английские, написаны для этой игры (`tools/words_src.py`, `tools/words_src_en.py`).
- QR-код на экране рисует qrcode-generator (Kazuhiko Arase, MIT).
- Никаких сетевых сервисов, кроме игрового сервера, к которому подключаются телефоны.

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). Слова и фразы — под той же лицензией.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_doodle/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
