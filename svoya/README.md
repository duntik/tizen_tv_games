# Quiz Board

A buzzer quiz for Samsung TVs in the classic board format: themes and prices on the TV, phones as buzzers,
and a host who reads the questions and judges the answers.

![The board](docs/screenshots/02-play-en.png)

## How to play

- **The board:** six themes, five questions each, from 100 to 500. A right answer lets you pick the next
  question, on your phone or by telling the host. Prices double in round two (and triple in round three of a
  long game).
- **The buzzer:** the host reads the question and gives the signal with OK. Then press the button on your
  phone; the first press wins. Press too early and your button is locked for a second.
- **The answer** is said out loud. Right adds the price, wrong takes it away, and scores can go below zero.
  The host judges with the colour keys (B right, A wrong, C show the answer) or from a phone that alone sees
  the answers.
- **Surprises:** Cat in the bag (you hand the question to another player) and Auction (bid for the right to
  answer). **Final:** everyone above zero removes themes in turn, stakes from 1 up to their score and types
  the answer on the phone.
- **Without phones:** 2–8 colour teams raise their hands and the host presses the team's number. This mode
  also works when the TV cannot reach a hub.
- Short, normal or long game (one, two or three rounds). From 1 December to 15 January there is a
  **Christmas game** with its own festive themes and final.

## Screenshots

| Home | The buzzer | Russian | Christmas |
|---|---|---|---|
| ![Home](docs/screenshots/01-home-en.png) | ![Phone](docs/screenshots/03-phone-en.png) | ![Russian](docs/screenshots/04-home-ru.png) | ![Christmas](docs/screenshots/05-festive-en.png) |

## Install

The TV must be in Developer Mode (open Apps, press `1 2 3 4 5` on the remote, turn Developer mode on, enter
the IP of the computer you install from, restart the TV).

1. Download `QuizBoard.tpk` from the latest [release](https://github.com/duntik/tizen_game_quizboard/releases/latest).
2. Install it with the Apps2Samsung desktop app, or from the command line:
   ```
   apps2samsung-cli install QuizBoard.tpk --tv <TV IP>
   ```

The same release also has `QuizBoard.wgt`, the plain web app. It works too, but then the phones need a Party
Hub (`party/server.py`) running somewhere on your home network.

## Phones

Scan the QR code on the TV with the phone camera. The phone must be on the same Wi-Fi as the TV. Nothing to
install: the buzzer is a web page served by the TV itself, so it also works without internet. 2–8 players.
In the lobby anyone can tap "Become the host" on their phone (or ask the current host to hand over), and the
remote can pick the host too; with no host, the remote judges. Late joiners start with 0, and after a TV restart
"Continue game" reopens the same room, board and scores.

**The TV's buttons on the phones:** Without a host phone, «Next» after a question and the round break's button are on the players' phones; «Play again» / «Menu» on the result too. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian. The game starts in English; the Language button on the home screen (or the row in
Settings) switches it, and the TV remembers the choice. The themes are not translations: English has its own
set written for English-speaking players.

## Build from source

From the root of this repository (Python 3, and .NET 8 for the `.tpk`):

```
python3 kit/build.py svoya                                     # svoya/dist/SvoyaIgra1.wgt
python3 tools/build_shell.py svoya --packs svoya/packs-data    # build/shell/svoya/ (C# project)
dotnet build build/shell/svoya/TvShell.csproj -c Release       # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release. The tests:
`npm install` in `svoya/tests/` once, then `sh svoya/tests/run_all.sh` (Playwright with Chromium).

## Content and credits

- **Our themes** (built in): 58 Russian themes (309 questions) and 46 English themes (242 questions), written
  for this game, with accepted answer variants and host notes. Sources: `tools/themes/` and
  `tools/themes_en/`, built by `tools/build_data.py`.
- **Encyclopedia** (optional hub pack `svoya_wikidata`): themes built from [Wikidata](https://www.wikidata.org)
  facts (CC0), in both languages.
- **SIGame packages** (optional, `svoya_siq`): the hub converts `.siq` files that you put on your own home
  server. [SIGame](https://github.com/VladimirKhil/SI) is by Vladimir Khil; the packages are written by many
  different people and have no common licence.
- **ЧГК questions** (optional, Russian only, `svoya_chgk`): «Своя игра» themes from the question database
  [db.chgk.info](https://db.chgk.info). Its terms allow local, non-commercial games with the source named, and
  forbid changing the questions; the TV shows the source link under every such question.

SIGame packages and ЧГК questions are for home use only. This repository and its release files contain no
packages and no ЧГК questions — only the code that reads them on your own server — and they must not be
redistributed. These two packs need a Party Hub on your home network; they are not built in the cloud and are
not shipped inside the `.tpk`.

QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase, MIT
(inside `party.js`).

## License

Code: MIT — see LICENSE. Third-party data keeps its own licence or terms, listed above.

Tested on a Samsung QE65S99HATXXU (Tizen 10). Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_quizboard/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Своя игра

Викторина с кнопками на телевизоре Samsung в классическом формате: табло тем и цен на экране, телефоны —
кнопки, ведущий читает вопросы и судит ответы.

![Главный экран](docs/screenshots/04-home-ru.png)

## Как играть

- **Табло:** шесть тем, в каждой пять вопросов от 100 до 500. Кто ответил верно, выбирает следующий вопрос —
  на телефоне или говорит ведущему. Во втором раунде цены вдвое выше (в третьем раунде длинной игры — втрое).
- **Кнопка:** ведущий читает вопрос и даёт сигнал кнопкой OK. После сигнала жмите кнопку на телефоне — кто
  первый, тот и отвечает. Нажали раньше — кнопка закрыта на секунду.
- **Ответ** — вслух. Верно — плюс цена вопроса, неверно — минус, счёт может уйти ниже нуля. Ведущий судит
  цветными кнопками пульта (B — верно, A — неверно, C — показать ответ) или с телефона, на котором видны
  ответы.
- **Сюрпризы:** «Кот в мешке» (вопрос отдаёте другому игроку) и «Аукцион» (торгуйтесь за право ответить).
  **Финал:** все, у кого счёт выше нуля, по очереди убирают темы, ставят от 1 до всего счёта и пишут ответ
  на телефоне.
- **Без телефонов:** от 2 до 8 цветных команд поднимают руку, ведущий нажимает номер команды. Этот режим
  работает и тогда, когда хаба нет.
- Короткая, обычная или длинная игра (один, два или три раунда). С 1 декабря по 15 января есть
  **Новогодняя игра** со своими праздничными темами и финалом.

## Скриншоты

| Табло | Кнопка на телефоне | English | Новый год |
|---|---|---|---|
| ![Табло](docs/screenshots/02-play-en.png) | ![Телефон](docs/screenshots/03-phone-en.png) | ![English](docs/screenshots/01-home-en.png) | ![Новый год](docs/screenshots/05-festive-en.png) |

## Установка

Телевизор должен быть в режиме разработчика (откройте «Приложения», наберите на пульте `1 2 3 4 5`, включите
Developer mode, введите IP компьютера, с которого ставите, перезагрузите телевизор).

1. Скачайте `QuizBoard.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_quizboard/releases/latest).
2. Установите его программой Apps2Samsung или из командной строки:
   ```
   apps2samsung-cli install QuizBoard.tpk --tv <IP телевизора>
   ```

В том же релизе есть `QuizBoard.wgt` — обычное веб-приложение. Оно тоже работает, но тогда телефонам нужен
Party Hub (`party/server.py`) на каком-нибудь компьютере в домашней сети.

## Телефоны

Наведите камеру телефона на QR-код на экране. Телефон должен быть в той же сети Wi-Fi, что и телевизор.
Ставить ничего не нужно: кнопка — это веб-страница, которую раздаёт сам телевизор, поэтому интернет не нужен.
От 2 до 8 игроков. В лобби любой может нажать на телефоне «Стать ведущим» (или попросить нынешнего ведущего
передать роль), ведущего можно выбрать и пультом; без ведущего судят пультом. Опоздавшие начинают с нуля, а после
перезапуска телевизора «Продолжить игру» открывает ту же комнату, табло и счёт.

**Кнопки телевизора на телефонах:** Без ведущего с телефоном «Дальше» после вопроса и кнопка перерыва между раундами есть на телефонах игроков; новая игра или меню на итогах — тоже. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

## Языки

Английский и русский. При первом запуске — английский; кнопка «Язык» на главном экране (или строка в
настройках) переключает язык, телевизор запоминает выбор. Темы не переведены: у английского свой набор,
написанный для англоязычных игроков.

## Сборка из исходников

Из корня репозитория (Python 3, для `.tpk` — .NET 8):

```
python3 kit/build.py svoya                                     # svoya/dist/SvoyaIgra1.wgt
python3 tools/build_shell.py svoya --packs svoya/packs-data    # build/shell/svoya/ (проект C#)
dotnet build build/shell/svoya/TvShell.csproj -c Release       # .tpk
```

GitHub Actions делает то же самое при каждом push и прикладывает оба файла к релизу. Тесты: один раз
`npm install` в `svoya/tests/`, потом `sh svoya/tests/run_all.sh` (Playwright с Chromium).

## Контент и благодарности

- **Наши темы** (встроены): 58 русских тем (309 вопросов) и 46 английских (242 вопроса), написаны для этой
  игры, с вариантами ответов и подсказками ведущему. Исходники — `tools/themes/` и `tools/themes_en/`,
  собирает `tools/build_data.py`.
- **Энциклопедия** (необязательный набор хаба `svoya_wikidata`): темы из фактов [Wikidata](https://www.wikidata.org)
  (CC0), на обоих языках.
- **Пакеты SIGame** (необязательно, `svoya_siq`): хаб превращает в темы файлы `.siq`, которые вы сами кладёте на
  свой домашний сервер. [SIGame](https://github.com/VladimirKhil/SI) — программа Владимира Хиля; пакеты пишут
  разные люди, общей лицензии у них нет.
- **Вопросы ЧГК** (необязательно, только на русском, `svoya_chgk`): темы «Своей игры» из
  [Базы вопросов «Что? Где? Когда?»](https://db.chgk.info). Её условия разрешают домашние некоммерческие игры
  с указанием источника и запрещают менять вопросы; под каждым таким вопросом на экране видна ссылка на источник.

Пакеты SIGame и вопросы ЧГК — только для домашней игры. В этом репозитории и в файлах релиза нет ни пакетов,
ни вопросов ЧГК — только код, который читает их на вашем сервере, — и распространять их нельзя. Для этих двух
наборов нужен Party Hub в домашней сети; в облаке они не собираются и в `.tpk` не входят.

QR-коды: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), Kazuhiko Arase, MIT
(внутри `party.js`).

## Лицензия

Код: MIT — см. LICENSE. Данные третьих сторон — под своими лицензиями и условиями, они перечислены выше.

Проверено на Samsung QE65S99HATXXU (Tizen 10). Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_quizboard/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
