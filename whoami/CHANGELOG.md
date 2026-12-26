# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-26

### Added
- Everything you used to need the TV remote for during a game can now be done from the phones: the quick round's «Next» after a turn and «One more round» / «Menu» on the result. Settings stay on the remote. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.
- The TV stays awake while you play (the `.tpk` app): each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

### Changed
- README: the TV the game was tested on (Samsung QE65S99HATXXU, Tizen 10), the minimum Tizen version (7.0) and where to report a problem.

### По-русски

**Новое**
- Всё, для чего во время игры был нужен пульт, теперь можно сделать с телефонов: в быстром раунде — «Дальше» после хода, на итогах — «Ещё раунд» / «Меню». Настройки — по-прежнему пультом. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.
- Телевизор не засыпает, пока вы играете (приложение `.tpk`): каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

**Изменено**
- README: на каком телевизоре проверено (Samsung QE65S99HATXXU, Tizen 10), минимальная версия Tizen (7.0) и куда сообщать о проблемах.

## [1.0.0] - 2026-12-25

First standalone release.

### Added
- Who Am I? for Samsung TVs (Tizen): 2–12 players, the card is shown on the phone held to the forehead.
- Three modes: Round the circle, Free for all (optionally endless), Quick round (solo or 2–3 teams).
- Claims confirmed by the other players' phones, hints for a point, scoring by the order of guessing.
- English and Russian, each with its own cards (612 and 715, ten sets); English on the first start, the choice is remembered.
- Christmas game from 1 December to 15 January (own cards, snow), with a setting to turn it on or off.
- Phones join by QR code; the `.tpk` carries its own game server, so no internet or other computer is needed.
- Optional Party Hub pack with famous people from Wikidata.
- Resume after a TV restart; late joiners and phone reloads are handled.
