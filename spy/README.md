# Spy

A party game for Samsung TVs: everyone gets a secret place on their phone, except the spy, who has to work out where
you all are without giving themselves away. 3 to 12 players, one TV, a phone each.

![Home screen](spy/docs/screenshots/01-home-en.png)

## How to play

- Everyone scans the QR code on the TV and gets a card on their phone: the same place for everyone and a role there
  (on a plane: the co-pilot, a nervous flyer). One player's card says SPY instead.
- The TV shows the clock and the field of possible places. Players take turns asking each other questions about
  the place: specific enough to catch the spy, vague enough not to give the place away.
- Anyone can accuse a player from their phone once per round. If everyone else votes yes, the round ends.
- When the time is up, everyone names a suspect on their phone; the most-named player is revealed (a tie lets the
  spy go).
- The spy can stop the round at any time and guess the place on the phone. Points go to whoever won the round.
- Options: 5–10 minute rounds, 12/18/24 places on the field, 3/5/8 rounds, two spies from 7 players, a category hint
  for the spy, place sets (Classic, Unusual, Kids, Everyday life). From 1 December to 15 January there is also a
  Christmas Spy with its own places and snow.
- The remote runs the game on the TV: arrows, OK and Back. Back pauses the round.

## Screenshots

| | |
|---|---|
| ![A round](spy/docs/screenshots/02-play-en.png) | ![Cards on the phones](spy/docs/screenshots/03-phone-en.png) |
| ![Home screen in Russian](spy/docs/screenshots/04-home-ru.png) | ![Christmas Spy](spy/docs/screenshots/05-festive-en.png) |

## Install

You need a Samsung TV with Developer Mode on (Apps, then 1 2 3 4 5 on the remote; switch Developer Mode on and enter
the IP address of your computer; restart the TV).

1. Download `Spy.tpk` from the latest [release](https://github.com/duntik/tizen_game_spy/releases/latest).
2. Install it with [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung): pick the file in the desktop app, or
   run `apps2samsung-cli install Spy.tpk --tv <TV IP>`.
3. The game appears among the TV's apps as “Spy”.

The release also has `Spy.wgt`, the same game as a plain web app; with it the phones need a Party Hub
(`party/server.py`) running somewhere on your home network.

## Phones

Scan the QR code on the TV (or open the address under it) — the phone's browser is enough, no app to install. Phones
must be on the same Wi-Fi as the TV. The `.tpk` has its own small game server inside, so the phones talk to the TV
directly: no internet, no account, no other computer. A phone that locks or reloads comes back to its card, and the
TV can be restarted mid-game: “Continue” picks the room up again.

**The TV's buttons on the phones:** The reveal's «Score», the scores' «Next round» and the final «One more round» / «New game» / «Menu». A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian, with their own place lists (not translations of each other). The game starts in English; the
Language button on the home screen and in Settings switches it, and the TV remembers the choice.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs the .NET 8 SDK and access to nuget.org):

```
python3 kit/build.py spy                                    # spy/dist/ShpionGame.wgt
python3 tools/build_shell.py spy --packs spy/packs-data     # build/shell/spy/ (the C# project)
dotnet build build/shell/spy/TvShell.csproj -c Release      # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release. Tests: `sh spy/tests/run_all.sh`
(Python Playwright with Chromium, Node.js).

## Content and credits

- All places and roles (78 places, 624 roles in each language) were written for this game: `spy/tools/locations.txt`
  and `locations-en.txt`. To change them without rebuilding the app, edit `spy_locations.json` on a Party Hub
  (`spy/packs/`).
- Family-friendly: no alcohol, crime only as comedy.
- QR codes: QR Code Generator for JavaScript © 2009 Kazuhiko Arase, MIT licence. “QR Code” is a registered trademark of
  DENSO WAVE INCORPORATED.

## License

Code: MIT — see LICENSE. Content and third-party parts keep their own licences, listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_spy/issues/new/choose) — please include your TV model and app version.

---

## Русский

**Шпион** — игра для компании на телевизоре Samsung: у всех на телефоне одно и то же секретное место, кроме шпиона — ему нужно
понять, где вы все находитесь, и не выдать себя. От 3 до 12 игроков, один телевизор и у каждого свой телефон.

### Как играть

- Все сканируют QR-код на экране и получают карточку на телефон: место (одно на всех) и свою роль в нём — в самолёте
  это второй пилот или пассажир, который боится летать. У одного на карточке написано «ШПИОН».
- На телевизоре — время и поле возможных мест. По очереди задаёте друг другу вопросы о месте: такие, чтобы шпион
  выдал себя, но не настолько прямые, чтобы он догадался.
- Один раз за раунд каждый может обвинить игрока со своего телефона. Если все остальные согласны — раунд
  заканчивается.
- Когда время вышло, каждый называет подозреваемого на телефоне; того, кого назвали чаще всех, раскрывают (при
  ничьей шпион уходит).
- Шпион в любой момент может остановить раунд и назвать место. Очки получает тот, кто выиграл раунд.
- Настройки: раунд 5–10 минут, 12/18/24 места на поле, 3/5/8 раундов, два шпиона от 7 игроков, подсказка шпиону
  (категория места), наборы мест: «Классика», «Необычные», «Детский», «Наш быт». С 1 декабря по 15 января есть
  «Новогодний шпион» со своими местами и снегом.
- На телевизоре всё управляется пультом: стрелки, OK и «Назад». «Назад» ставит раунд на паузу.

### Установка

Нужен телевизор Samsung с режимом разработчика (Apps, затем 1 2 3 4 5 на пульте; включить Developer Mode и ввести
IP-адрес компьютера; перезагрузить телевизор).

1. Скачайте `Spy.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_spy/releases/latest).
2. Установите его через [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung): выберите файл в программе на
   компьютере или выполните `apps2samsung-cli install Spy.tpk --tv <IP телевизора>`.
3. Игра появится среди приложений телевизора — «Шпион» (или «Spy», если телевизор на английском).

В релизе есть и `Spy.wgt` — та же игра как обычное веб-приложение; с ним телефонам нужен Party Hub
(`party/server.py`), запущенный где-нибудь в домашней сети.

### Телефоны

Отсканируйте QR-код на экране (или откройте адрес под ним) — хватит браузера, ставить ничего не нужно. Телефоны
должны быть в той же сети Wi-Fi, что и телевизор. В `.tpk` встроен свой маленький игровой сервер, телефоны
подключаются прямо к телевизору: ни интернет, ни аккаунт, ни второй компьютер не нужны. Телефон, который заснул или
перезагрузил страницу, вернётся к своей карточке; телевизор можно перезапустить посреди игры — «Продолжить» вернёт
комнату.

**Кнопки телевизора на телефонах:** Подсчёт очков после раскрытия, следующий раунд после счёта и выбор в конце — ещё раунд, новая игра или меню. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

### Языки

Английский и русский, у каждого свой список мест (это не перевод друг друга). Первый запуск — на английском; кнопка
«Язык» на главном экране и в настройках переключает язык, телевизор запоминает выбор.

### Сборка из исходников

В корне репозитория (Python 3; для `.tpk` ещё .NET 8 SDK и доступ к nuget.org):

```
python3 kit/build.py spy                                    # spy/dist/ShpionGame.wgt
python3 tools/build_shell.py spy --packs spy/packs-data     # build/shell/spy/ (проект на C#)
dotnet build build/shell/spy/TvShell.csproj -c Release      # .tpk
```

GitHub Actions делает то же самое при каждом push и прикладывает оба файла к релизу. Тесты:
`sh spy/tests/run_all.sh` (Python Playwright с Chromium, Node.js).

### Содержимое и благодарности

- Все места и роли (78 мест и 624 роли на каждом языке) написаны для этой игры: `spy/tools/locations.txt` и
  `locations-en.txt`. Поменять их без пересборки приложения можно в `spy_locations.json` на Party Hub (`spy/packs/`).
- Для семьи: без алкоголя, преступления — только в шутку.
- QR-коды: QR Code Generator for JavaScript © 2009 Kazuhiko Arase, лицензия MIT. «QR Code» — зарегистрированный
  товарный знак DENSO WAVE INCORPORATED.

### Лицензия

Код — MIT, см. LICENSE. У содержимого и сторонних частей свои лицензии, они перечислены выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_spy/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
