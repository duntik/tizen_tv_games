# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- LG TVs (webOS) build the frames themselves, with no home server: the game's service on the TV runs the same pack builder as the hub (`lg/service/packs/kadr_films.js`, a port of `packs/kadr_films.py` with the same films, categories, titles and frames). Your TMDB key goes into a private package of your own: `lg/tools/build_kadr_private.sh kadr_config.json` (see `packs/README.md`). The first build takes about 15 minutes while the game is open; frames found so far are kept if the TV is switched off in between.
- «How to connect frames» shows what is being collected («frames 120 of 640») and, on LG, how to build the game with your key.

### По-русски

**Новое**
- Телевизоры LG (webOS) сами собирают кадры, без домашнего сервера: служба игры на телевизоре запускает тот же сборщик, что и хаб (`lg/service/packs/kadr_films.js` — перенос `packs/kadr_films.py`: те же фильмы, категории, названия и кадры). Ключ TMDB вшивается только в вашу личную сборку: `lg/tools/build_kadr_private.sh kadr_config.json` (см. `packs/README.md`). Первая сборка — около 15 минут, пока игра открыта; найденные кадры не теряются, если телевизор выключили посередине.
- «Как подключить кадры» показывает, что сейчас собирается («кадры 120 из 640»), а на LG — как собрать игру со своим ключом.

## [1.1.0] - 2026-12-26

### Added
- Everything you used to need the TV remote for during a game can now be done from the phones: «Next» after the answer (the next frame then starts by itself; the TV shows «Next from phones: 1 of 2») and «Play again» / «Menu» on the result screen. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.
- Hardcore can have a host (judge) chosen from the phones: in the lobby the phones show who hosts («Become the host», ask for the role, hand it over; the next player is asked if the host leaves), and the TV has a Host row. The host still plays: after each frame their phone lists the other players' typed titles, a tap accepts or rejects one at once, and «Next» moves on at once. Without a host the remote does it as before. Other modes have no host.
- The TV stays awake while you play (the `.tpk` app): each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

### Changed
- «Guess the film» and «Piece by piece» begin with a 3-second still picture (the coarsest pixels / all tiles closed), so everybody can read the question; the clock, the points and the phones' timer start after it.
- Phone page: a typed answer shows just the number of characters typed (no «12/60» limit counter).
- README: the TV the game was tested on (Samsung QE65S99HATXXU, Tizen 10), the minimum Tizen version (7.0) and where to report a problem.

### По-русски

**Новое**
- Всё, для чего во время игры был нужен пульт, теперь можно сделать с телефонов: «Дальше» после ответа (следующий кадр начинается сам; телевизор пишет, сколько телефонов уже нажали) и «Ещё раз» / «В меню» на итогах. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.
- В «Хардкоре» можно выбрать ведущего (судью) с телефонов: в лобби на телефонах видно, кто ведёт («Стать ведущим», попросить роль, передать её; если ведущий ушёл, роль предлагается следующему), а на телевизоре есть строка «Ведущий». Ведущий тоже играет: после каждого кадра на его телефоне — названия, которые написали остальные, одно нажатие засчитывает или отклоняет ответ, а «Дальше» сразу переходит к следующему кадру. Без ведущего это, как раньше, делают пультом. В других режимах ведущего нет.
- Телевизор не засыпает, пока вы играете (приложение `.tpk`): каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

**Изменено**
- «Угадай фильм» и «По кусочкам» начинаются с 3-секундной неподвижной картинки (самые крупные пиксели / все плитки закрыты), чтобы все успели прочитать задание; часы, очки и таймер на телефонах стартуют после неё.
- Страница на телефоне: при вводе ответа виден только счётчик набранных символов (без «12/60»).
- README: на каком телевизоре проверено (Samsung QE65S99HATXXU, Tizen 10), минимальная версия Tizen (7.0) и куда сообщать о проблемах.

## [1.0.0] - 2026-12-25

First standalone release.

### Added
- Modes: Guess the film (pixels), Piece by piece, Release year, From the plot and a daily game.
- Play with the remote alone or with phones; Hardcore mode with typed answers on the phones.
- Built-in film lists for Russian (120) and English (108) players with one-line plots, playable with no frames.
- Film frames from TMDB through the hub pack `kadr_films`, built on a server with your own TMDB key.
- English and Russian; English by default, the choice is remembered.
- Christmas films category and festive look from 1 December to 15 January.

[1.1.0]: https://github.com/duntik/tizen_game_frame/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_frame/releases/tag/v1.0.0
