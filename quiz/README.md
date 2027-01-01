# Quiz

A party quiz for Samsung TVs: the question is on the TV, everyone answers on their own phone, and the scores
move after every round.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- **Game with phones.** Players scan the QR code on the TV and type a name; up to 30 players, alone or in teams.
  The TV shows the question, the phones show the answer buttons. A right answer is worth 100 points, plus up to
  50 for speed and up to 50 for a streak.
- Ten kinds of rounds are mixed into a game: Picture, True or false, In order, Odd one out, Clue by clue,
  Several right, Duel, Letters, Closest wins and Fastest finger. The last question is the Stake: bet any part
  of your points, or all of them.
- **One remote.** No phones: up to four players or teams take turns with the TV remote.
- **Daily ten.** Ten questions, the same for everyone that day. The TV keeps your result and your best score.
- **28 categories** to switch on and off before a game, from History, Capitals and Space to Superheroes, Cartoons,
  Anime, Video games, Football, Logic & riddles and For kids; with none switched on, all of them play. The TV
  remembers the choice. Difficulty: any, easier or harder.
- **Pause.** Back during a game stops the clock on the TV and on the phones; «Continue» gives everyone the time
  they had left. The game also pauses by itself when the TV leaves it (Home, another app).
- From 1 December to 15 January the home screen also offers a **Christmas quiz** with easier festive questions.
  It can be switched on or off in Settings.
- Arrows, OK and Back work everywhere; Back during a game asks before leaving it.

## Screenshots

| Playing | The answer | Categories | Scoreboard |
|---|---|---|---|
| ![Question](docs/screenshots/02-play-en.png) | ![Answer](docs/screenshots/06-reveal-en.png) | ![Categories](docs/screenshots/07-categories-en.png) | ![Scoreboard](docs/screenshots/08-scores-en.png) |

| Winners | On the phone | Russian | Christmas |
|---|---|---|---|
| ![Podium](docs/screenshots/09-final-en.png) | ![Phone](docs/screenshots/03-phone-en.png) | ![Russian](docs/screenshots/10-reveal-ru.png) | ![Christmas](docs/screenshots/05-festive-en.png) |

## Install

The TV must be in Developer Mode (open Apps, press `1 2 3 4 5` on the remote, turn Developer mode on, enter
the IP of the computer you install from, restart the TV).

1. Download `Quiz.tpk` from the latest [release](https://github.com/duntik/tizen_game_quiz/releases/latest).
2. Install it with the Apps2Samsung desktop app, or from the command line:
   ```
   apps2samsung-cli install Quiz.tpk --tv <TV IP>
   ```

The same release also has `Quiz.wgt`, the plain web app. It works too, but then the phones need a Party Hub
(`party/server.py`) running somewhere on your home network.

## Phones

Scan the QR code on the TV with the phone camera. The phone must be on the same Wi-Fi as the TV. Nothing to
install: the controller is a web page served by the TV itself, so it also works without internet. Players who
join late play from the next question, and a phone that reloads gets its place back.

**The TV's buttons on the phones:** «Next» after the answer and on the scoreboard (with «Next question: on OK»), and «Another game» / «Menu» on the final screen; the first choice with a majority wins. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian. The game starts in English; the button in the top right of the home screen (or the
Language row in Settings) switches it, and the TV remembers the choice. The questions are not translations:
each language has its own set, written for players of that language.

## Build from source

From the root of this repository (Python 3, and .NET 8 for the `.tpk`):

```
python3 kit/build.py quiz                                    # quiz/dist/PartyQuizT.wgt
python3 tools/build_shell.py quiz --packs quiz/packs-data    # build/shell/quiz/ (C# project)
dotnet build build/shell/quiz/TvShell.csproj -c Release      # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release. The tests:
`npm install` in `quiz/tests/` once, then `sh quiz/tests/run_all.sh` (Playwright with Chromium).

## Content and credits

- Questions: about 1,400 in Russian and 800 in English in 28 categories, plus the content of the special rounds,
  written for this game. The categories added in 1.2 are plain text files, one per category with both languages
  (`questions/*.txt`, format in [questions/README.md](questions/README.md)): **a new file is a new category**,
  no code to change. The older sets are in `tools/`; `tools/build_questions.py` checks everything and writes `src/`.
- Optional hub packs (`packs/`): extra questions and pictures built from [Wikidata](https://www.wikidata.org)
  (CC0). Photos come from [Wikimedia Commons](https://commons.wikimedia.org) at run time and are never
  bundled; only public domain, CC0, CC BY and CC BY-SA files are used, and the author and licence are shown
  on screen.
- Flags: [flag-icons](https://github.com/lipis/flag-icons) 7.9.0, MIT (`src/img/flags/LICENSE-flag-icons.txt`).
- Country outlines: [Natural Earth](https://www.naturalearthdata.com) (public domain) via
  [world-atlas](https://github.com/topojson/world-atlas) (ISC).
- QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase, MIT
  (inside `party.js`).

## License

Code: MIT — see LICENSE. Third-party data and images keep their own licences, listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_quiz/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Квиз

Викторина для компании на телевизоре Samsung: вопрос на экране, каждый отвечает со своего телефона, а счёт
меняется после каждого раунда.

![Главный экран](docs/screenshots/04-home-ru.png)

## Как играть

- **Игра с телефонами.** Игроки сканируют QR-код на экране и вводят имя; до 30 человек, можно командами.
  Вопрос — на телевизоре, кнопки ответов — на телефоне. За верный ответ 100 очков, до 50 за скорость и до 50
  за серию.
- В игре перемешаны десять видов раундов: «Картинка», «Правда или ложь», «По порядку», «Найди лишнее»,
  «По подсказкам», «Несколько верных», «Дуэль», «Буквы», «Ближе всех» и «Кто быстрее». Последний вопрос —
  «Ставка»: ставьте сколько угодно из своих очков, хоть ва-банк.
- **С одним пультом.** Без телефонов: до четырёх игроков или команд отвечают по очереди с пульта.
- **Вопросы дня.** Десять вопросов, в этот день одни на всех. Телевизор помнит результат и рекорд.
- **28 категорий**, которые можно включать и убирать перед игрой: от истории, столиц и космоса до супергероев,
  мультфильмов, аниме, видеоигр, футбола, логики и загадок и детской категории; если ничего не включено —
  играют все. Телевизор запоминает выбор. Сложность: любая, полегче или посложнее.
- **Пауза.** «Назад» во время игры останавливает таймер и на телевизоре, и на телефонах; «Продолжить»
  возвращает каждому оставшееся время. Игра встаёт на паузу и сама, если телевизор её свернул (Home, другое
  приложение).
- С 1 декабря по 15 января на главном экране появляется **Новогодний квиз** с вопросами попроще. Его можно
  включить или выключить в настройках.
- Везде работают стрелки, OK и «Назад»; «Назад» во время игры сначала спрашивает, выйти ли.

## Скриншоты

| Игра | Ответ | По-русски | Категории |
|---|---|---|---|
| ![Вопрос](docs/screenshots/02-play-en.png) | ![Ответ](docs/screenshots/06-reveal-en.png) | ![По-русски](docs/screenshots/10-reveal-ru.png) | ![Категории](docs/screenshots/07-categories-en.png) |

| Табло | Победители | На телефоне | Новый год |
|---|---|---|---|
| ![Табло](docs/screenshots/08-scores-en.png) | ![Пьедестал](docs/screenshots/09-final-en.png) | ![Телефон](docs/screenshots/03-phone-en.png) | ![Новый год](docs/screenshots/05-festive-en.png) |

## Установка

Телевизор должен быть в режиме разработчика (откройте «Приложения», наберите на пульте `1 2 3 4 5`, включите
Developer mode, введите IP компьютера, с которого ставите, перезагрузите телевизор).

1. Скачайте `Quiz.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_quiz/releases/latest).
2. Установите его программой Apps2Samsung или из командной строки:
   ```
   apps2samsung-cli install Quiz.tpk --tv <IP телевизора>
   ```

В том же релизе есть `Quiz.wgt` — обычное веб-приложение. Оно тоже работает, но тогда телефонам нужен
Party Hub (`party/server.py`) на каком-нибудь компьютере в домашней сети.

## Телефоны

Наведите камеру телефона на QR-код на экране. Телефон должен быть в той же сети Wi-Fi, что и телевизор.
Ставить ничего не нужно: пульт — это веб-страница, которую раздаёт сам телевизор, поэтому интернет не нужен.
Кто подключился позже, играет со следующего вопроса; перезагруженный телефон возвращается на своё место.

**Кнопки телевизора на телефонах:** «Дальше» после ответа и на табло (в режиме «Следующий вопрос: по кнопке OK»), а на финальном экране — новая игра или меню; побеждает вариант, первым набравший большинство. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

## Языки

Английский и русский. При первом запуске — английский; кнопка вверху справа на главном экране (или строка
«Язык» в настройках) переключает язык, телевизор запоминает выбор. Вопросы не переведены: у каждого языка
свой набор, написанный для его игроков.

## Сборка из исходников

Из корня репозитория (Python 3, для `.tpk` — .NET 8):

```
python3 kit/build.py quiz                                    # quiz/dist/PartyQuizT.wgt
python3 tools/build_shell.py quiz --packs quiz/packs-data    # build/shell/quiz/ (проект C#)
dotnet build build/shell/quiz/TvShell.csproj -c Release      # .tpk
```

GitHub Actions делает то же самое при каждом push и прикладывает оба файла к релизу. Тесты: один раз
`npm install` в `quiz/tests/`, потом `sh quiz/tests/run_all.sh` (Playwright с Chromium).

## Контент и благодарности

- Вопросы: около 1400 на русском и 800 на английском в 28 категориях плюс содержимое особых раундов — написаны
  для этой игры. Категории версии 1.2 — обычные текстовые файлы, по одному на категорию, оба языка в одном файле
  (`questions/*.txt`, формат — в [questions/README.md](questions/README.md)): **новый файл — новая категория**,
  код менять не нужно. Прежние наборы — в `tools/`; `tools/build_questions.py` проверяет всё и пишет файлы в `src/`.
- Необязательные наборы хаба (`packs/`): дополнительные вопросы и картинки из [Wikidata](https://www.wikidata.org)
  (CC0). Фотографии загружаются с [Wikimedia Commons](https://commons.wikimedia.org) во время игры и в пакет
  не входят; берутся только файлы в общественном достоянии, CC0, CC BY и CC BY-SA, автор и лицензия видны
  на экране.
- Флаги: [flag-icons](https://github.com/lipis/flag-icons) 7.9.0, MIT (`src/img/flags/LICENSE-flag-icons.txt`).
- Контуры стран: [Natural Earth](https://www.naturalearthdata.com) (общественное достояние) через
  [world-atlas](https://github.com/topojson/world-atlas) (ISC).
- QR-коды: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), Kazuhiko Arase, MIT
  (внутри `party.js`).

## Лицензия

Код: MIT — см. LICENSE. Данные и изображения третьих сторон — под своими лицензиями, они перечислены выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_quiz/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
