# Codewords

A word-association game for two teams on a Samsung TV: 25 words on the screen, and only the captains know which ones
belong to their team. Captains give one-word clues from their phones; the teams find their words and stay away from
the trap. 4 to 24 players, one TV, a phone each.

![Home screen](codenames/docs/screenshots/01-home-en.png)

## How to play

- Everyone scans the QR code on the TV and picks Red or Blue on their phone; one player in each team asks to be
  captain (or the TV sorts out teams and captains).
- The board has 9 words for the team that starts, 8 for the other, 7 bystanders and one assassin. Only the captains'
  phones show which is which.
- The captain types a clue: one word and a number, “ocean 2”. A clue that is a word on the board is refused; one that
  looks like a board word gets a warning.
- The team talks it over and taps a word on a phone (it asks to confirm), up to the number plus one. An own word
  lets you go on; a bystander or a rival word ends the turn; the assassin loses the round at once.
- The first team to find all its words wins the round. Play a match to 1, 2 or 3 wins; by default the captains change every round.
- Options: a guessing timer (60 s to 3 min, or none), word sets (Classic, Kids — with a trap instead of an assassin).
  From 1 December to 15 January there is also a Christmas board with festive words and snow.
- The host can open a word with the remote too, and if a captain's phone acts up, “Spoken clue” lets them say the
  clue out loud and enter only the number on the TV.

## Screenshots

| | |
|---|---|
| ![A round](codenames/docs/screenshots/02-play-en.png) | ![The phones](codenames/docs/screenshots/03-phone-en.png) |
| ![Home screen in Russian](codenames/docs/screenshots/04-home-ru.png) | ![The Christmas board](codenames/docs/screenshots/05-festive-en.png) |

## Install

You need a Samsung TV with Developer Mode on (Apps, then 1 2 3 4 5 on the remote; switch Developer Mode on and enter
the IP address of your computer; restart the TV).

1. Download `Codewords.tpk` from the latest [release](https://github.com/duntik/tizen_game_codewords/releases/latest).
2. Install it with [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung): pick the file in the desktop app, or
   run `apps2samsung-cli install Codewords.tpk --tv <TV IP>`.
3. The game appears among the TV's apps as “Codewords”.

The release also has `Codewords.wgt`, the same game as a plain web app; with it the phones need a Party Hub
(`party/server.py`) running somewhere on your home network.

## Phones

Scan the QR code on the TV (or open the address under it) — the phone's browser is enough, no app to install. Phones
must be on the same Wi-Fi as the TV. The `.tpk` has its own small game server inside, so the phones talk to the TV
directly: no internet, no account, no other computer. The TV never shows the colour of a word before it is opened.
Late joiners go into the smaller team; if a captain leaves, the next player of the team takes over the key.

**The TV's buttons on the phones:** «Next round» / «New match» on the result. «Teams» stays on the remote. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian, each with its own word lists (chosen for that language, many with several meanings: bank, bat,
spring). The game starts in English; the Language button on the home screen and in Settings switches it, and the TV
remembers the choice.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs the .NET 8 SDK and access to nuget.org):

```
python3 kit/build.py codenames                                        # codenames/dist/KodNames01.wgt
python3 tools/build_shell.py codenames --packs codenames/packs-data   # build/shell/codenames/ (the C# project)
dotnet build build/shell/codenames/TvShell.csproj -c Release          # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release. Tests:
`sh codenames/tests/run_all.sh` (Python Playwright with Chromium, Node.js).

## Content and credits

- The word lists were written for this game: English 557 classic, 226 kids, 121 Christmas; Russian 660, 323, 196
  (`codenames/tools/words-en.txt`, `words.txt`). To change them without rebuilding the app, edit
  `codenames_words.json` on a Party Hub (`codenames/packs/`).
- Family-friendly: no alcohol, no real weapons, nothing gory.
- QR codes: QR Code Generator for JavaScript © 2009 Kazuhiko Arase, MIT licence. “QR Code” is a registered trademark of
  DENSO WAVE INCORPORATED.

## License

Code: MIT — see LICENSE. Content and third-party parts keep their own licences, listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_codewords/issues/new/choose) — please include your TV model and app version.

---

## Русский

**Шифровки** — игра в ассоциации для двух команд на телевизоре Samsung: на экране 25 слов, и только капитаны
знают, какие из них свои. Капитаны подсказывают одним словом со своих телефонов, команды ищут свои слова и обходят
ловушку. От 4 до 24 игроков, один телевизор и у каждого свой телефон.

### Как играть

- Все сканируют QR-код на экране и выбирают на телефоне «Красные» или «Синие»; в каждой команде кто-то вызывается
  быть капитаном (или команды и капитанов раздаёт телевизор).
- На поле 9 слов команды, которая ходит первой, 8 — второй, 7 мирных жителей и один убийца. Какое слово чьё, видят
  только капитаны у себя на телефонах.
- Капитан вписывает подсказку: одно слово и число, «море 2». Слово с поля не примут, а похожее на слово с поля —
  с предупреждением.
- Команда обсуждает и нажимает слово на телефоне (он переспросит), не больше числа плюс одно. Своё слово — можно
  дальше; мирный житель или чужой агент — ход переходит; убийца — раунд проигран сразу.
- Кто первым нашёл все свои слова, выиграл раунд. Матч до 1, 2 или 3 побед; капитаны по умолчанию меняются каждый раунд.
- Настройки: таймер на угадывание (от 60 секунд до 3 минут или без него), наборы слов («Классика», «Детский» —
  вместо убийцы ловушка). С 1 декабря по 15 января есть ещё новогоднее поле с праздничными словами и снегом.
- Ведущий может открыть слово и пультом, а если телефон капитана капризничает, «Подсказка вслух» позволяет сказать
  подсказку голосом и ввести на телевизоре только число.

### Установка

Нужен телевизор Samsung с режимом разработчика (Apps, затем 1 2 3 4 5 на пульте; включить Developer Mode и ввести
IP-адрес компьютера; перезагрузить телевизор).

1. Скачайте `Codewords.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_codewords/releases/latest).
2. Установите его через [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung): выберите файл в программе на
   компьютере или выполните `apps2samsung-cli install Codewords.tpk --tv <IP телевизора>`.
3. Игра появится среди приложений телевизора — «Шифровки» (или «Codewords», если телевизор на английском).

В релизе есть и `Codewords.wgt` — та же игра как обычное веб-приложение; с ним телефонам нужен Party Hub
(`party/server.py`), запущенный где-нибудь в домашней сети.

### Телефоны

Отсканируйте QR-код на экране (или откройте адрес под ним) — хватит браузера, ставить ничего не нужно. Телефоны
должны быть в той же сети Wi-Fi, что и телевизор. В `.tpk` встроен свой маленький игровой сервер, телефоны
подключаются прямо к телевизору: ни интернет, ни аккаунт, ни второй компьютер не нужны. Телевизор не показывает цвет
слова, пока его не открыли. Опоздавшие попадают в меньшую команду; если капитан ушёл, ключ получает следующий игрок
его команды.

**Кнопки телевизора на телефонах:** «Следующий раунд» или новый матч на итогах. Смена команд — по-прежнему пультом. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

### Языки

Английский и русский, у каждого свои списки слов (подобраны под язык, многие с несколькими значениями: ключ, коса,
лук). Первый запуск — на английском; кнопка «Язык» на главном экране и в настройках переключает язык, телевизор
запоминает выбор.

### Сборка из исходников

В корне репозитория (Python 3; для `.tpk` ещё .NET 8 SDK и доступ к nuget.org):

```
python3 kit/build.py codenames                                        # codenames/dist/KodNames01.wgt
python3 tools/build_shell.py codenames --packs codenames/packs-data   # build/shell/codenames/ (проект на C#)
dotnet build build/shell/codenames/TvShell.csproj -c Release          # .tpk
```

GitHub Actions делает то же самое при каждом push и прикладывает оба файла к релизу. Тесты:
`sh codenames/tests/run_all.sh` (Python Playwright с Chromium, Node.js).

### Содержимое и благодарности

- Списки слов написаны для этой игры: английские — 557 «Классика», 226 «Детский», 121 новогоднее; русские — 660, 323,
  196 (`codenames/tools/words-en.txt`, `words.txt`). Поменять их без пересборки приложения можно в
  `codenames_words.json` на Party Hub (`codenames/packs/`).
- Для семьи: без алкоголя, без настоящего оружия, без жестокости.
- QR-коды: QR Code Generator for JavaScript © 2009 Kazuhiko Arase, лицензия MIT. «QR Code» — зарегистрированный
  товарный знак DENSO WAVE INCORPORATED.

### Лицензия

Код — MIT, см. LICENSE. У содержимого и сторонних частей свои лицензии, они перечислены выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_codewords/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
