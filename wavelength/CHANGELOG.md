# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.1.0] — 2026-12-26

### Added
- Everything you used to need the TV remote for during a game can now be done from the phones: «Next» after the reveal and «Play again» / «Menu» on the result. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.
- The TV stays awake while you play (the `.tpk` app): each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

### Changed
- README: the TV the game was tested on (Samsung QE65S99HATXXU, Tizen 10), the minimum Tizen version (7.0) and where to report a problem.

### По-русски

**Новое**
- Всё, для чего во время игры был нужен пульт, теперь можно сделать с телефонов: «Дальше» после раскрытия, а на итогах — сыграть ещё или выйти в меню. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.
- Телевизор не засыпает, пока вы играете (приложение `.tpk`): каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

**Изменено**
- README: на каком телевизоре проверено (Samsung QE65S99HATXXU, Tizen 10), минимальная версия Tizen (7.0) и куда сообщать о проблемах.

## [1.0.0] — 2026-12-25

First standalone release.

- Guessing game on a spectrum: one clue from the psychic, the team turns the needle, bands score 4 / 3 / 2.
- Two teams (to 6, 10 or 15 points, with the left/right bet) and "All together" (5, 7 or 10 cards, with a rating).
- Plays with the remote alone, or with phones: the target on the psychic's phone, the needle and the bet on the others'.
- Everyday and kids card sets in each language, written separately for English and Russian; a Christmas set
  from 1 December to 15 January.
- Games are saved: leave to the menu or restart the TV app and continue.
- English and Russian, English on first start; the choice is remembered.

[1.1.0]: https://github.com/duntik/tizen_game_wavelength/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_wavelength/releases/tag/v1.0.0
