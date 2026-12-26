# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.1.0] — 2026-12-26

### Added
- Everything you used to need the TV remote for during a game can now be done from the phones: «Next question» after the scores, «Start game» in the lobby (once three players are in) and «Play again» / «Menu» on the final page; the TV shows «From phones: 1 of 2» by the button. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.
- The TV stays awake while you play (the `.tpk` app): each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

### Changed
- Phone page: a typed answer shows just the number of characters typed (no «12/60» limit counter).
- README: the TV the game was tested on (Samsung QE65S99HATXXU, Tizen 10), the minimum Tizen version (7.0) and where to report a problem.

### По-русски

**Новое**
- Всё, для чего во время игры был нужен пульт, теперь можно сделать с телефонов: «Следующий вопрос» после счёта, «Начать игру» в лобби (когда игроков трое) и «Ещё партия» / «В меню» в конце; телевизор пишет у кнопки, сколько телефонов уже нажали. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.
- Телевизор не засыпает, пока вы играете (приложение `.tpk`): каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

**Изменено**
- Страница на телефоне: при вводе ответа виден только счётчик набранных символов (без «12/60»).
- README: на каком телевизоре проверено (Samsung QE65S99HATXXU, Tizen 10), минимальная версия Tizen (7.0) и куда сообщать о проблемах.

## [1.0.0] — 2026-12-25

First standalone release.

- Bluffing quiz for 3 to 8 players with phones: type a fake answer, vote for the truth, like the funniest fake;
  two rounds and a final question with growing points.
- Daily Paper: eight facts a day with the remote only, the same for everyone that day.
- 294 English and 316 Russian questions in eight topics, each with a source; a Christmas issue from
  1 December to 15 January.
- Questions can also come from a Party Hub content pack (`brekhnya_facts`), so they can be fixed without reinstalling.
- Phones and the TV can reload mid-game; an unfinished game is resumed when the TV app is opened again.
- English and Russian, English on first start; the choice is remembered.

[1.1.0]: https://github.com/duntik/tizen_game_baloney/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_baloney/releases/tag/v1.0.0
