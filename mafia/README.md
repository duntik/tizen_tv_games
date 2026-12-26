# Mafia

The party game Mafia for Samsung Smart TVs (Tizen). The TV is the host and the narrator; every player gets a secret
role and makes their night moves on their own phone, so nobody has to sit out as the host.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- 5 to 16 players, one phone each. Choose **Play**, scan the QR code on the TV and type your name.
- **Deal roles**: each phone shows its card (Mafia, Don, Detective, Doctor and others). Read it, hide it, keep quiet.
- **Night**: everyone makes two moves on their phone at the same time. The mafia pick a victim, the Detective checks
  someone, the Doctor protects someone. Townspeople answer two harmless questions, so nobody can tell who is busy.
- **Morning**: the TV says who was hit, or that the night was calm. **Day**: everyone speaks in turn against a timer,
  nominates a suspect from the phone, and the town votes. A tie means a short defence and a revote.
- The town wins when the mafia (and the Maniac, if there is one) are gone; the mafia win when they match the rest.
- Roles come from a classic preset for the number of players, a tournament preset, or your own mix. Three looks:
  Town, Village (wolves instead of a mafia; nobody gets killed, they are carried off to the forest) and, from
  1 December to 15 January, Christmas.
- The remote runs the game: Back pauses it, and the TV can add time, skip a speaker or remove a player. If the TV app
  is closed, the game carries on from the same moment next time.

## Screenshots

| | |
|---|---|
| ![The first night](docs/screenshots/02-play-en.png) | ![Players join with the QR code](docs/screenshots/06-lobby-en.png) |
| ![Home screen in Russian](docs/screenshots/04-home-ru.png) | ![Christmas season](docs/screenshots/05-festive-en.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="A role card on a phone">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `Mafia.tpk` from the latest [release](https://github.com/duntik/tizen_game_mafia/releases/latest).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install Mafia.tpk --tv <TV IP>
   ```
3. Open **Mafia** from the TV's app list.

`Mafia.wgt` in the same release is the plain web app. It plays the same, but phones then need a Party Hub
(`party/server.py`) running on a computer in your home network.

## Phones

Choose **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be
on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. A phone that locks or reloads gets its role and its current move back; someone who joins mid-game watches
and plays from the next game.

**The TV's buttons on the phones:** «Play again» / «Menu» on the final screen; the first choice with a majority wins. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian. The game starts in English; switch with the **Language** button on the home screen or in
Settings. The TV remembers the choice. Role names, the narration and the phone screens change with it.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py mafia                                   # mafia/dist/MafiaTVgm1.wgt
python3 tools/build_shell.py mafia --packs mafia/packs-data  # build/shell/mafia/ (C# project)
dotnet build build/shell/mafia/TvShell.csproj -c Release     # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release.
Tests: `sh mafia/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; run `npm install` in
`mafia/tests` once). `python3 mafia/tests/screenshots.py` remakes the pictures in `docs/`. Rules as implemented and
the research behind them: `mafia/NOTES.md`.

## Content and credits

- Roles, narration and all texts were written for this game. The rules follow common club and party conventions
  (sources in `NOTES.md`); nothing is downloaded at runtime.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_mafia/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Мафия

Настольная «Мафия» для телевизоров Samsung (Tizen). Телевизор — ведущий и рассказчик, а тайная роль и ночные ходы у
каждого игрока на своём телефоне, так что ведущему не приходится сидеть без игры.

### Как играть

- От 5 до 16 игроков, у каждого телефон. Нажмите **Играть**, отсканируйте QR-код на экране и впишите имя.
- **Раздать роли**: на каждом телефоне своя карта (Мафия, Дон, Комиссар, Доктор и другие). Посмотрели, скрыли, молчим.
- **Ночь**: все одновременно делают по два хода на телефонах. Мафия выбирает жертву, Комиссар проверяет, Доктор
  лечит. Мирные жители отвечают на два безобидных вопроса — по тому, кто тычет в экран, ничего не понять.
- **Утро**: телевизор объявляет, кто выбыл, или что ночь прошла спокойно. **День**: все говорят по очереди под таймер,
  выставляют подозреваемых с телефона, город голосует. При ничьей — короткое оправдание и переголосование.
- Город побеждает, когда не осталось мафии (и Маньяка, если он есть); мафия — когда её столько же, сколько остальных.
- Роли — по классической раскладке для числа игроков, по спортивной или свой набор. Три оформления: Город, Деревня
  (волки вместо мафии, никого не убивают — уносят в лес) и с 1 декабря по 15 января Новогодняя.
- Пульт управляет игрой: «Назад» ставит паузу, можно добавить время, передать слово следующему или исключить игрока.
  Если закрыть приложение, партия продолжится с того же места.

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать
IP компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `Mafia.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_mafia/releases/latest).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install Mafia.tpk --tv <IP телевизора>
   ```
3. Откройте **Мафию** в списке приложений телевизора.

`Mafia.wgt` в том же релизе — та же игра как обычное веб-приложение, но тогда телефонам нужен Party Hub
(`party/server.py`) на компьютере в домашней сети.

### Телефоны

Нажмите **Играть** и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть в той
же сети Wi-Fi, что и телевизор. Ставить ничего не нужно: страница для телефона открывается с самого телевизора,
интернет не нужен. Если телефон заснул или страницу перезагрузили, роль и текущий ход вернутся; кто подключился
посреди партии, смотрит и играет со следующей.

**Кнопки телевизора на телефонах:** Выбор на финальном экране — «Ещё партия» или «В меню»; побеждает вариант, первым набравший большинство. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

### Языки

Английский и русский. При первом запуске — английский; кнопка **Язык** на главном экране или в настройках
переключает его, телевизор запоминает выбор. Вместе с языком меняются названия ролей, тексты ведущего и экраны
телефонов.

### Сборка из исходников

Из корня репозитория (Python 3, для `.tpk` — ещё .NET 8) — те же три команды, что выше. GitHub Actions выполняет их
на каждый push и прикладывает оба файла к релизу. Тесты: `sh mafia/tests/run_all.sh` (Node и Python Playwright с
Chromium, оба языка; один раз `npm install` в `mafia/tests`). Картинки в `docs/` пересоздаёт
`python3 mafia/tests/screenshots.py`. Правила и источники — в `mafia/NOTES.md`.

### Тексты и авторство

- Роли, реплики ведущего и все тексты написаны для этой игры. Правила — по распространённым клубным и домашним
  традициям (источники в `NOTES.md`); во время игры ничего не скачивается.
- QR-коды: qrcode-generator (MIT, © Kazuhiko Arase), внутри `party/party.js`.

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). У библиотеки QR-кодов своя лицензия MIT, она указана выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_mafia/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
