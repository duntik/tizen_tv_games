# Baloney

A bluffing quiz for Samsung Smart TVs (Tizen). The TV prints a surprising true fact with a word missing; everyone
types a believable fake answer on their phone, then tries to find the real one among the fakes.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- 3 to 8 players, one phone each. Choose **Play with phones** and scan the QR code on the TV.
- Before each question one player picks the topic on their phone (animals, food, history, words, science, strange
  laws, sport, film and TV).
- Everyone types a fake answer that sounds true. Typing the real answer is not allowed; the phone asks for another.
  Whoever runs out of time gets a fake from "the editors".
- All answers appear on the TV in the same style. Vote on your phone for the one you think is true, and give a like
  to the funniest fake.
- 1000 points for finding the truth, 500 for every player your fake fooled, 100 per like. The second round counts
  double and the final question triple.
- **Daily Paper** needs only the remote: eight facts, each with the truth and three fakes, the same paper for
  everyone on that day. It works without phones and without a hub.
- From 1 December to 15 January there is a Christmas issue with festive questions, with phones or with the remote.

## Screenshots

| | |
|---|---|
| ![Voting](docs/screenshots/02-play-en.png) | ![Daily Paper](docs/screenshots/06-paper-en.png) |
| ![Home screen in Russian](docs/screenshots/04-home-ru.png) | ![Christmas season](docs/screenshots/05-festive-en.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="Typing a fake answer on a phone">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `Baloney.tpk` from the latest [release](https://github.com/duntik/tizen_game_baloney/releases/latest).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install Baloney.tpk --tv <TV IP>
   ```
3. Open **Baloney** from the TV's app list.

`Baloney.wgt` in the same release is the plain web app. The Daily Paper plays the same; the game with phones then
needs a Party Hub (`party/server.py`) running on a computer in your home network.

## Phones

Choose **Play with phones** and scan the QR code, or open the address under it and type the room code. Phones must
be on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works
without internet. Late joiners come in with the next question; a phone that locks or reloads gets its screen back.
A ninth player can watch but not play.

**The TV's buttons on the phones:** «Next question» after the scores, «Start game» in the lobby (once three players are in) and «Play again» / «Menu» on the final page; the TV shows «From phones: 1 of 2» by the button. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian, each with its own questions (294 in English, 316 in Russian), written separately rather than
translated. The game starts in English; switch with the **Language** button on the home screen or in Settings.
The TV remembers the choice.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py brekhnya                                      # brekhnya/dist/BrekhnyaG1.wgt
python3 tools/build_shell.py brekhnya --packs brekhnya/packs-data  # build/shell/brekhnya/ (C# project)
dotnet build build/shell/brekhnya/TvShell.csproj -c Release        # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release.
The questions live in `brekhnya/tools/facts_*.txt`; `python3 brekhnya/tools/build_facts.py` turns them into
`src/facts.js` (bundled in the app) and `packs/brekhnya_facts.json` (served by a Party Hub, so questions can be fixed
without reinstalling the TV app). Tests: `sh brekhnya/tests/run_all.sh` (Node and Python Playwright with Chromium,
both languages; run `npm install` in `brekhnya/tests` once). `python3 brekhnya/tests/screenshots.py` remakes the
pictures in `docs/`. More in `brekhnya/NOTES.md`.

## Content and credits

- All questions, true answers, the editors' fakes and the explanations were written for this game. Each question
  names where the fact can be checked, mostly a Wikipedia article. Facts we were less sure of are listed in
  `NOTES.md`; if you spot a wrong one, please open an issue.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_baloney/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Брехня

Викторина-блеф для телевизоров Samsung (Tizen). На экране удивительный, но правдивый факт с пропуском; каждый пишет
на телефоне правдоподобную брехню, а потом все ищут правду среди чужих выдумок.

### Как играть

- От 3 до 8 игроков, у каждого телефон. Нажмите **Играть с телефонами** и отсканируйте QR-код на экране.
- Перед каждым вопросом один из игроков выбирает рубрику на телефоне (животные, еда, история, язык и слова, наука,
  странные законы, спорт, кино и мультфильмы).
- Все пишут ответ, похожий на правду. Правильный ответ писать нельзя — телефон попросит придумать другой. Кто не успел,
  за того соврёт «редакция».
- Все ответы появляются на экране одинаково. Голосуйте на телефоне за тот, что кажется правдой, и ставьте лайк самой
  смешной брехне.
- 1000 очков за найденную правду, 500 за каждого, кого обманула ваша брехня, 100 за лайк. Второй раунд — очки ×2,
  последний вопрос — ×3.
- **Газета дня** — только с пультом: восемь фактов, у каждого правда и три выдумки редакции, в этот день газета одна
  на всех. Работает без телефонов и без хаба.
- С 1 декабря по 15 января выходит новогодний выпуск с праздничными вопросами — с телефонами или с пультом.

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать
IP компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `Baloney.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_baloney/releases/latest).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install Baloney.tpk --tv <IP телевизора>
   ```
3. Откройте **Брехню** в списке приложений телевизора.

`Baloney.wgt` в том же релизе — обычное веб-приложение: «Газета дня» в нём такая же, а для игры с телефонами нужен
Party Hub (`party/server.py`) на компьютере в домашней сети.

### Телефоны

Нажмите **Играть с телефонами** и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны
быть в той же сети Wi-Fi, что и телевизор. Ставить ничего не нужно: страница для телефона открывается с самого
телевизора, интернет не нужен. Опоздавшие вступают со следующего вопроса; если телефон заснул или страницу
перезагрузили, экран вернётся. Девятый игрок может только смотреть.

**Кнопки телевизора на телефонах:** «Следующий вопрос» после счёта, «Начать игру» в лобби (когда игроков трое) и «Ещё партия» / «В меню» в конце; телевизор пишет у кнопки, сколько телефонов уже нажали. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

### Языки

Английский и русский, у каждого свои вопросы (316 по-русски, 294 по-английски), написанные отдельно, а не
переведённые. При первом запуске — английский; кнопка **Язык** на главном экране или в настройках переключает его,
телевизор запоминает выбор.

### Сборка из исходников

Из корня репозитория (Python 3, для `.tpk` — ещё .NET 8) — те же три команды, что выше. GitHub Actions выполняет их
на каждый push и прикладывает оба файла к релизу. Вопросы лежат в `brekhnya/tools/facts_*.txt`;
`python3 brekhnya/tools/build_facts.py` собирает из них `src/facts.js` (встроен в приложение) и
`packs/brekhnya_facts.json` (его раздаёт Party Hub, так что вопросы можно поправить без переустановки). Тесты:
`sh brekhnya/tests/run_all.sh` (Node и Python Playwright с Chromium, оба языка; один раз `npm install` в
`brekhnya/tests`). Картинки в `docs/` пересоздаёт `python3 brekhnya/tests/screenshots.py`. Подробности — в
`brekhnya/NOTES.md`.

### Тексты и авторство

- Все вопросы, правильные ответы, выдумки редакции и пояснения написаны для этой игры. У каждого вопроса указано, где
  проверить факт, чаще всего — статья в Википедии. Факты, в которых мы уверены меньше, перечислены в `NOTES.md`;
  если нашли ошибку, откройте issue.
- QR-коды: qrcode-generator (MIT, © Kazuhiko Arase), внутри `party/party.js`.

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). У библиотеки QR-кодов своя лицензия MIT, она указана выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_baloney/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
