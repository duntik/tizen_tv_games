# Who Am I?

The forehead guessing game for Samsung TVs: your phone, held to your forehead, shows a name that everyone can read
except you. Ask yes-or-no questions until you work out who you are. 2 to 12 players, one TV, a phone each.

![Home screen](whoami/docs/screenshots/01-home-en.png)

## How to play

- Everyone scans the QR code on the TV and types a name. When the TV says so, raise your phone with the screen facing
  out: for a few seconds everyone sees your card, then it hides again.
- Ask questions that can be answered “yes” or “no”: “Am I a person?”, “Am I from a cartoon?”. The others answer out
  loud (or tap Yes/No, so the TV counts the questions).
- Think you've got it? Tap “I know who I am!” and say the answer; the others confirm on their phones. The sooner you guess,
  the more points. Stuck players can buy a hint (category, a clue, the first letter) for a point.
- Three modes: **Round the circle** (“yes” — ask again, “no” — the turn moves on; optional turn timer), **Free for
  all** (no turns, optionally a new card after each guess), **Quick round** (one player guesses as many words as they
  can in 45–90 seconds while the others explain; solo or 2–3 teams).
- Ten card sets: cartoons, films and books, famous people, animals, jobs, food, things, an easy set for little ones,
  superheroes and games. From 1 December to 15 January there is also a Christmas game with its own cards and snow.
- The TV is the host and the scoreboard; the remote (arrows, OK, Back, colour keys as shortcuts) does the rest.

## Screenshots

| | |
|---|---|
| ![A round](whoami/docs/screenshots/02-play-en.png) | ![The phones](whoami/docs/screenshots/03-phone-en.png) |
| ![Home screen in Russian](whoami/docs/screenshots/04-home-ru.png) | ![The Christmas game](whoami/docs/screenshots/05-festive-en.png) |

## Install

You need a Samsung TV with Developer Mode on (Apps, then 1 2 3 4 5 on the remote; switch Developer Mode on and enter
the IP address of your computer; restart the TV).

1. Download `WhoAmI.tpk` from the latest [release](https://github.com/duntik/tizen_game_whoami/releases/latest).
2. Install it with [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung): pick the file in the desktop app, or
   run `apps2samsung-cli install WhoAmI.tpk --tv <TV IP>`.
3. The game appears among the TV's apps as “Who Am I?”.

The release also has `WhoAmI.wgt`, the same game as a plain web app; with it the phones need a Party Hub
(`party/server.py`) running somewhere on your home network.

## Phones

Scan the QR code on the TV (or open the address under it) — the phone's browser is enough, no app to install. Phones
must be on the same Wi-Fi as the TV. The `.tpk` has its own small game server inside, so the phones talk to the TV
directly: no internet, no account, no other computer. The TV never shows a card that hasn't been guessed yet, so
nobody can spoil it by looking at the screen. Players can join late, and a phone that reloads gets its card back.

**The TV's buttons on the phones:** The quick round's «Next» after a turn and «One more round» / «Menu» on the result. Settings stay on the remote. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian, each with its own cards (English ones are names English-speaking players know, not
translations). The game starts in English; the Language button on the home screen and in Settings switches it, and
the TV remembers the choice.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs the .NET 8 SDK and access to nuget.org):

```
python3 kit/build.py whoami                                     # whoami/dist/KtoYaGame1.wgt
python3 tools/build_shell.py whoami --packs whoami/packs-data   # build/shell/whoami/ (the C# project)
dotnet build build/shell/whoami/TvShell.csproj -c Release       # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release. Tests:
`sh whoami/tests/run_all.sh` (Python Playwright with Chromium, Node.js).

## Content and credits

- The cards (715 in Russian, 612 in English, each with a hint) were written for this game and are CC0:
  `whoami/tools/cards/` and `whoami/tools/cards_en/`.
- An optional extra set of famous people can be built from [Wikidata](https://www.wikidata.org/) (CC0) by the Party
  Hub pack in `whoami/packs/whoami_cards.py`; the game works fully without it.
- Family-friendly: no politicians in office, nothing violent.
- QR codes: QR Code Generator for JavaScript © 2009 Kazuhiko Arase, MIT licence. “QR Code” is a registered trademark of
  DENSO WAVE INCORPORATED.

## License

Code: MIT — see LICENSE. Content and third-party parts keep their own licences, listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_whoami/issues/new/choose) — please include your TV model and app version.

---

## Русский

**Кто я?** — игра «угадай, кто ты» для телевизора Samsung: телефон у лба показывает имя, которое видят все, кроме
тебя. Задавай вопросы с ответом «да» или «нет», пока не догадаешься. От 2 до 12 игроков, один телевизор и у каждого
свой телефон.

### Как играть

- Все сканируют QR-код на экране и вписывают имя. По команде телевизора поднимите телефоны экраном от себя:
  несколько секунд карточку видят все, потом она прячется.
- Задавайте вопросы, на которые отвечают «да» или «нет»: «Я человек?», «Я из мультика?». Остальные отвечают вслух
  (или жмут «Да»/«Нет» — тогда телевизор считает вопросы).
- Кажется, угадал — жми «Я знаю, кто я!» и скажи ответ, остальные подтвердят на телефонах. Кто угадал раньше, получает
  больше очков. Если совсем не идёт, можно взять подсказку (категория, намёк, первая буква) за одно очко.
- Три режима: **По кругу** («да» — спрашивай ещё, «нет» — ход дальше; можно включить таймер хода), **Все сразу**
  (без очереди, можно с новой карточкой после каждого угаданного), **Быстрый раунд** (один угадывает как можно
  больше слов за 45–90 секунд, остальные объясняют; каждый сам за себя или 2–3 команды).
- Десять наборов карточек: мультики и сказки, кино и книги, знаменитости, животные, профессии, еда, предметы,
  простой детский, супергерои и игры. С 1 декабря по 15 января есть ещё новогодняя игра со своими карточками и снегом.
- Телевизор ведёт игру и считает очки, всё остальное — пульт (стрелки, OK, «Назад», цветные кнопки для быстрых
  действий).

### Установка

Нужен телевизор Samsung с режимом разработчика (Apps, затем 1 2 3 4 5 на пульте; включить Developer Mode и ввести
IP-адрес компьютера; перезагрузить телевизор).

1. Скачайте `WhoAmI.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_whoami/releases/latest).
2. Установите его через [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung): выберите файл в программе на
   компьютере или выполните `apps2samsung-cli install WhoAmI.tpk --tv <IP телевизора>`.
3. Игра появится среди приложений телевизора — «Кто я?» (или «Who Am I?», если телевизор на английском).

В релизе есть и `WhoAmI.wgt` — та же игра как обычное веб-приложение; с ним телефонам нужен Party Hub
(`party/server.py`), запущенный где-нибудь в домашней сети.

### Телефоны

Отсканируйте QR-код на экране (или откройте адрес под ним) — хватит браузера, ставить ничего не нужно. Телефоны
должны быть в той же сети Wi-Fi, что и телевизор. В `.tpk` встроен свой маленький игровой сервер, телефоны
подключаются прямо к телевизору: ни интернет, ни аккаунт, ни второй компьютер не нужны. Телевизор никогда не
показывает неугаданную карточку, так что подсмотреть на экране нельзя. Можно присоединиться посреди игры, а телефон
после перезагрузки страницы получит свою карточку обратно.

**Кнопки телевизора на телефонах:** В быстром раунде — «Дальше» после хода, на итогах — «Ещё раунд» / «Меню». Настройки — по-прежнему пультом. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

### Языки

Английский и русский, у каждого свои карточки (английские — имена, которые знают англоязычные игроки, а не перевод).
Первый запуск — на английском; кнопка «Язык» на главном экране и в настройках переключает язык, телевизор
запоминает выбор.

### Сборка из исходников

В корне репозитория (Python 3; для `.tpk` ещё .NET 8 SDK и доступ к nuget.org):

```
python3 kit/build.py whoami                                     # whoami/dist/KtoYaGame1.wgt
python3 tools/build_shell.py whoami --packs whoami/packs-data   # build/shell/whoami/ (проект на C#)
dotnet build build/shell/whoami/TvShell.csproj -c Release       # .tpk
```

GitHub Actions делает то же самое при каждом push и прикладывает оба файла к релизу. Тесты:
`sh whoami/tests/run_all.sh` (Python Playwright с Chromium, Node.js).

### Содержимое и благодарности

- Карточки (715 на русском, 612 на английском, у каждой есть подсказка) написаны для этой игры, лицензия CC0:
  `whoami/tools/cards/` и `whoami/tools/cards_en/`.
- Дополнительный набор знаменитостей можно собрать из [Викиданных](https://www.wikidata.org/) (CC0) паком Party Hub
  `whoami/packs/whoami_cards.py`; без него игра работает полностью.
- Для семьи: без действующих политиков и без жестокости.
- QR-коды: QR Code Generator for JavaScript © 2009 Kazuhiko Arase, лицензия MIT. «QR Code» — зарегистрированный
  товарный знак DENSO WAVE INCORPORATED.

### Лицензия

Код — MIT, см. LICENSE. У содержимого и сторонних частей свои лицензии, они перечислены выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_whoami/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
