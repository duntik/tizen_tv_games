# Frame

Guess the film on a Samsung TV: a frame starts as a few big pixels and gets sharper every few seconds — who
names the film first? Play with the remote or with everyone's phones.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- **Guess the film:** the frame sharpens from big pixels over 20 seconds; pick one of four titles. The sooner
  you answer, the more points (1000 down to 250).
- **Piece by piece:** the sharp frame is hidden under squares that open one by one.
- **Release year:** a frame and the title — name the year. Exact is 1000 points; with several players the
  closest gets a bonus.
- **From the plot:** the story in one line on a silent-film card; pick the film. Works without frames.
- **Daily frame:** five rounds, the same for everyone that day, with a record and a streak of days.
- **With phones**, everyone answers on their own phone; **Hardcore** makes you type the title (small typos are
  forgiven). In Hardcore one player can be the host: they play too, and after each frame accept or reject the
  typed titles on their phone (without a host, the remote does it). Categories and difficulty are chosen in the
  lobby; films you saw recently are skipped.
- From 1 December to 15 January the home screen also has **Christmas films**.

## Screenshots

| Playing | On the phone | Russian | Christmas |
|---|---|---|---|
| ![From the plot](docs/screenshots/02-play-en.png) | ![Phone](docs/screenshots/03-phone-en.png) | ![Russian](docs/screenshots/04-home-ru.png) | ![Christmas](docs/screenshots/05-festive-en.png) |

The play screenshots use "From the plot": film frames are copyrighted and are not shown here.

## Install

The TV must be in Developer Mode (open Apps, press `1 2 3 4 5` on the remote, turn Developer mode on, enter
the IP of the computer you install from, restart the TV).

1. Download `Frame.tpk` from the latest [release](https://github.com/duntik/tizen_game_frame/releases/latest).
2. Install it with the Apps2Samsung desktop app, or from the command line:
   ```
   apps2samsung-cli install Frame.tpk --tv <TV IP>
   ```

The same release also has `Frame.wgt`, the plain web app. It works too, but then the phones need a Party Hub
(`party/server.py`) running somewhere on your home network.

### Film frames (optional)

The game carries no film frames. They come from [TMDB](https://www.themoviedb.org) through the film pack
`kadr_films`, which a server builds with **your own free TMDB API key** — the Party Hub at home
(`packs/README.md` explains getting a key and where to put it) or the cloud build (the `TMDB_API_KEY` secret).
The key stays on that server: it is never in the game, on the TV or in this repository. The TV then loads the
pictures from `image.tmdb.org`, so frames need internet. Without the pack, From the plot, Release year and the
daily game work from the built-in film list.
On an LG TV (webOS) no server is needed: the game's own service on the TV builds the same pack, with the key in
a private package of your own (`lg/tools/build_kadr_private.sh kadr_config.json`; see `packs/README.md`).

## Phones

Scan the QR code on the TV with the phone camera. The phone must be on the same Wi-Fi as the TV. Nothing to
install: the controller is a web page served by the TV itself, so the phones need no internet. Late joiners
get the round that is on screen, and after a TV restart the game continues in the same room.

**The TV's buttons on the phones:** «Next» after the answer (the next frame then starts by itself; the TV shows «Next from phones: 1 of 2») and «Play again» / «Menu» on the result screen. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

## Languages

English and Russian. The game starts in English; the Language button on the home screen (or the row in
Settings) switches it, and the TV remembers the choice. The film lists differ: English has British films and
TV, Russian has Soviet and Russian cinema, and each language has its own plot lines.

## Build from source

From the root of this repository (Python 3, and .NET 8 for the `.tpk`):

```
python3 kit/build.py kadr                                    # kadr/dist/KadrGame01.wgt
python3 tools/build_shell.py kadr --packs kadr/packs-data    # build/shell/kadr/ (C# project)
dotnet build build/shell/kadr/TvShell.csproj -c Release      # the .tpk
```

GitHub Actions runs the same steps on every push and attaches both files to a release. The tests:
`npm install` in `kadr/tests/` once, then `sh kadr/tests/run_all.sh` (Playwright with Chromium and Pillow; the
tests use a fake TMDB server and never call the real one).

## Content and credits

- Built-in films: 120 for Russian and 108 for English players — titles, years and one-line plots written for
  this game, no images (`src/films.js`, `src/films-en.js`).
- Film data and frames: [TMDB](https://www.themoviedb.org), loaded at run time, never bundled. The game
  shows the TMDB logo and the notice below on its About screen.

  **This product uses the TMDB API but is not endorsed or certified by TMDB.**

- QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase, MIT
  (inside `party.js`).

## License

Code: MIT — see LICENSE. TMDB data, frames and the TMDB logo are covered by TMDB's terms of use, not by this
licence.

---

## Русский

# Кадр

Угадай фильм на телевизоре Samsung: кадр сначала состоит из нескольких крупных пикселей и с каждыми секундами
становится чётче — кто первым назовёт фильм? Играйте с пультом или с телефонов всей компанией.

![Главный экран](docs/screenshots/04-home-ru.png)

## Как играть

- **Угадай фильм:** кадр за 20 секунд проявляется из крупных пикселей; выберите одно из четырёх названий.
  Чем раньше ответ, тем больше очков (от 1000 до 250).
- **По кусочкам:** чёткий кадр закрыт квадратиками, они открываются по одному.
- **Год выпуска:** кадр и название — назовите год. Точно — 1000 очков; если игроков несколько, самый близкий
  получает бонус.
- **По описанию:** сюжет одной строкой на карточке, как в немом кино; выберите фильм. Работает без кадров.
- **Кадр дня:** пять раундов, в этот день одни на всех, с рекордом и серией дней.
- **С телефонами** каждый отвечает со своего телефона; в режиме **«Хардкор»** название нужно написать (мелкие
  опечатки прощаются). В «Хардкоре» один игрок может быть ведущим: он тоже играет, а после каждого кадра на своём
  телефоне засчитывает или нет написанные названия (без ведущего это делают пультом). Категории и сложность
  выбираются в лобби; недавно виденные фильмы пропускаются.
- С 1 декабря по 15 января на главном экране есть **Новогоднее кино**.

## Скриншоты

| Игра | На телефоне | English | Новый год |
|---|---|---|---|
| ![По описанию](docs/screenshots/02-play-en.png) | ![Телефон](docs/screenshots/03-phone-en.png) | ![English](docs/screenshots/01-home-en.png) | ![Новый год](docs/screenshots/05-festive-en.png) |

На скриншотах игры — режим «По описанию»: кадры из фильмов защищены авторским правом, поэтому их здесь нет.

## Установка

Телевизор должен быть в режиме разработчика (откройте «Приложения», наберите на пульте `1 2 3 4 5`, включите
Developer mode, введите IP компьютера, с которого ставите, перезагрузите телевизор).

1. Скачайте `Frame.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_frame/releases/latest).
2. Установите его программой Apps2Samsung или из командной строки:
   ```
   apps2samsung-cli install Frame.tpk --tv <IP телевизора>
   ```

В том же релизе есть `Frame.wgt` — обычное веб-приложение. Оно тоже работает, но тогда телефонам нужен
Party Hub (`party/server.py`) на каком-нибудь компьютере в домашней сети.

### Кадры из фильмов (необязательно)

Кадров в игре нет. Их даёт [TMDB](https://www.themoviedb.org) через набор фильмов `kadr_films`, который
собирает сервер с **вашим личным бесплатным ключом TMDB API** — домашний Party Hub (как получить ключ и куда
его положить — в `packs/README.md`) или облачная сборка (секрет `TMDB_API_KEY`). Ключ остаётся на этом
сервере: его нет ни в игре, ни на телевизоре, ни в репозитории. Картинки телевизор загружает с
`image.tmdb.org`, так что для кадров нужен интернет. Без набора работают «По описанию», «Год выпуска» и
игра дня — по встроенному списку фильмов.
На телевизоре LG (webOS) сервер не нужен: служба игры на самом телевизоре собирает тот же набор, а ключ
вшивается в вашу личную сборку (`lg/tools/build_kadr_private.sh kadr_config.json`; см. `packs/README.md`).

## Телефоны

Наведите камеру телефона на QR-код на экране. Телефон должен быть в той же сети Wi-Fi, что и телевизор.
Ставить ничего не нужно: пульт — это веб-страница, которую раздаёт сам телевизор, поэтому телефонам интернет
не нужен. Опоздавшие сразу получают текущий раунд, а после перезапуска телевизора игра продолжается в той же
комнате.

**Кнопки телевизора на телефонах:** «Дальше» после ответа (следующий кадр начинается сам; телевизор пишет, сколько телефонов уже нажали) и «Ещё раз» / «В меню» на итогах. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

## Языки

Английский и русский. При первом запуске — английский; кнопка «Язык» на главном экране (или строка в
настройках) переключает язык, телевизор запоминает выбор. Списки фильмов разные: в английском есть британское
кино и сериалы, в русском — советское и российское кино, и у каждого языка свои описания сюжетов.

## Сборка из исходников

Из корня репозитория (Python 3, для `.tpk` — .NET 8):

```
python3 kit/build.py kadr                                    # kadr/dist/KadrGame01.wgt
python3 tools/build_shell.py kadr --packs kadr/packs-data    # build/shell/kadr/ (проект C#)
dotnet build build/shell/kadr/TvShell.csproj -c Release      # .tpk
```

GitHub Actions делает то же самое при каждом push и прикладывает оба файла к релизу. Тесты: один раз
`npm install` в `kadr/tests/`, потом `sh kadr/tests/run_all.sh` (Playwright с Chromium и Pillow; тесты ходят
в поддельный сервер TMDB, а не в настоящий).

## Контент и благодарности

- Встроенные фильмы: 120 для русских и 108 для английских игроков — названия, годы и сюжеты одной строкой
  написаны для этой игры, без картинок (`src/films.js`, `src/films-en.js`).
- Данные о фильмах и кадры: [TMDB](https://www.themoviedb.org), загружаются во время игры и в пакет не входят.
  Логотип TMDB и надпись ниже — на экране «Об игре».

  **This product uses the TMDB API but is not endorsed or certified by TMDB.**

- QR-коды: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), Kazuhiko Arase, MIT
  (внутри `party.js`).

## Лицензия

Код: MIT — см. LICENSE. На данные TMDB, кадры и логотип TMDB распространяются условия TMDB, а не эта лицензия.
