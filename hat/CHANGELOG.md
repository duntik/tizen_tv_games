# Changelog

All notable changes to this game are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

## [1.1.1] — 2027-01-01

### Fixed
- The guessing team's phones no longer show a countdown that is shorter than the TV's: when the score changed in the
  middle of a turn, the phone's screen was sent again with the seconds left then, which the hub counted from the
  start of the turn a second time. The same screen now keeps the seconds of its first send.

## [1.1.0] — 2026-12-26

### Added
- Everything you used to need the TV remote for during a game can now be done from the phones: starting a round («Let's go!»), «Save the score» after a turn and «Play again» / «Menu» at the end. Correcting the word list stays on the remote. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.
- The TV stays awake while you play (the `.tpk` app): each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

### Changed
- README: the TV the game was tested on (Samsung QE65S99HATXXU, Tizen 10), the minimum Tizen version (7.0) and where to report a problem.

### По-русски

**Новое**
- Всё, для чего во время игры был нужен пульт, теперь можно сделать с телефонов: запуск раунда («Поехали!»), сохранение счёта после хода, а в конце — новая игра или выход в меню. Исправлять список слов — по-прежнему пультом. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.
- Телевизор не засыпает, пока вы играете (приложение `.tpk`): каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

**Изменено**
- README: на каком телевизоре проверено (Samsung QE65S99HATXXU, Tizen 10), минимальная версия Tizen (7.0) и куда сообщать о проблемах.

## [1.0.0] — 2026-12-25

First standalone release.

### Added
- Team word game for Samsung TVs (Tizen): Hat Game (three rounds with the same words), Charades and Alias, 2–4 teams.
- Played with the remote alone, or with phones: scan the QR code, the secret word goes to the explainer's phone.
  The `.tpk` carries its own game server, so no other computer or internet is needed.
- English and Russian, each with its own word sets and team names; English on first launch, the choice is remembered.
- Word sets by difficulty and theme, a mix and "words of the day"; optional extra sets from Wikidata through the content pack.
- Review of every turn before the score is written, statistics, games that survive a TV restart.
- Christmas season mode from 1 December to 15 January, with festive words, team names and optional snow.
