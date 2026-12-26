# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-26

### Added
- Everything you used to need the TV remote for during a game can now be done from the phones: «Next» after the answer and on the scoreboard (with «Next question: on OK»), and «Another game» / «Menu» on the final screen; the first choice with a majority wins. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.
- «Fastest finger» no longer needs anyone at the remote: the player who pressed first says the answer out loud and taps it on their phone (the answers still open are shown); the remote can still pick it on the TV.
- The TV stays awake while you play (the `.tpk` app): each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

### Changed
- Phone page: a typed answer shows just the number of characters typed (no «12/60» limit counter).
- README: the TV the game was tested on (Samsung QE65S99HATXXU, Tizen 10), the minimum Tizen version (7.0) and where to report a problem.

### По-русски

**Новое**
- Всё, для чего во время игры был нужен пульт, теперь можно сделать с телефонов: «Дальше» после ответа и на табло (в режиме «Следующий вопрос: по кнопке OK»), а на финальном экране — новая игра или меню; побеждает вариант, первым набравший большинство. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.
- «Кто быстрее» больше не требует человека у пульта: кто нажал первым, говорит ответ вслух и отмечает его на своём телефоне (там видны ещё не открытые ответы); выбрать ответ пультом на телевизоре тоже можно.
- Телевизор не засыпает, пока вы играете (приложение `.tpk`): каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

**Изменено**
- Страница на телефоне: при вводе ответа виден только счётчик набранных символов (без «12/60»).
- README: на каком телевизоре проверено (Samsung QE65S99HATXXU, Tizen 10), минимальная версия Tizen (7.0) и куда сообщать о проблемах.

## [1.0.0] - 2026-12-25

First standalone release.

### Added
- Game with phones: up to 30 players or teams answer on their own phones; ten kinds of rounds mixed into a game and a Stake final.
- One remote: up to four players or teams take turns, no phones needed.
- Daily ten: the same ten questions for everyone that day, with the best result kept.
- About 900 Russian and 300 English questions written for the game, plus picture, true-or-false, order, clue, letters and other round content.
- Optional hub packs with questions and photos from Wikidata and Wikimedia Commons.
- English and Russian; English by default, the choice is remembered.
- Christmas quiz from 1 December to 15 January, with its own questions, garland and snow (can be switched off).

[1.1.0]: https://github.com/duntik/tizen_game_quiz/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_quiz/releases/tag/v1.0.0
