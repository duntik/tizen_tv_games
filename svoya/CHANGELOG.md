# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-26

### Added
- Everything you used to need the TV remote for during a game can now be done from the phones: without a host phone, «Next» after a question and the round break's button are on the players' phones; «Play again» / «Menu» on the result too. A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.
- A host (judge) can be chosen from the phones: in the lobby every phone shows who hosts. «Become the host» takes the role when nobody has it, «I want to be the host» asks the current host (who hands over at once, or a majority of the others agrees), and the host can hand the role to another player or step down. If the host leaves the lobby, the next player is asked. The host judges the answers (right / wrong), opens the buzzers, shows the answer and moves on from their phone. The remote can still pick the host and judge; if the host leaves mid-game, the TV says so and the remote judges.
- The host's phone shows a «★ host» mark and the scores on the board and at the round break.
- The TV stays awake while you play (the `.tpk` app): each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

### Changed
- Phone page: a typed answer shows just the number of characters typed (no «12/60» limit counter).
- README: the TV the game was tested on (Samsung QE65S99HATXXU, Tizen 10), the minimum Tizen version (7.0) and where to report a problem.

### По-русски

**Новое**
- Всё, для чего во время игры был нужен пульт, теперь можно сделать с телефонов: без ведущего с телефоном «Дальше» после вопроса и кнопка перерыва между раундами есть на телефонах игроков; новая игра или меню на итогах — тоже. Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.
- Ведущего (судью) можно выбрать с телефонов: в лобби на каждом телефоне видно, кто ведёт. «Стать ведущим» берёт роль, если она свободна, «Хочу быть ведущим» просит нынешнего ведущего (он передаёт роль сразу, или соглашается большинство остальных), а ведущий может передать роль другому игроку или отказаться от неё. Если ведущий ушёл из лобби, роль предлагается следующему игроку. Ведущий судит ответы (верно / неверно), открывает кнопки, показывает ответ и переходит дальше со своего телефона. Пультом по-прежнему можно выбрать ведущего и судить; если ведущий ушёл посреди игры, телевизор сообщает об этом и судят пультом.
- На телефоне ведущего — значок «★ ведущий» и счёт на табло и в перерыве между раундами.
- Телевизор не засыпает, пока вы играете (приложение `.tpk`): каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

**Изменено**
- Страница на телефоне: при вводе ответа виден только счётчик набранных символов (без «12/60»).
- README: на каком телевизоре проверено (Samsung QE65S99HATXXU, Tizen 10), минимальная версия Tizen (7.0) и куда сообщать о проблемах.

## [1.0.0] - 2026-12-25

First standalone release.

### Added
- Board game for 2–8 players: phones as buzzers with false-start lockout, a host who judges with the remote or from a phone.
- Cat in the bag, auction, rounds with doubled and tripled prices, and a final with stakes and typed answers.
- Without phones: 2–8 colour teams, the host plays everything with the remote.
- 58 Russian and 46 English built-in themes; optional Wikidata themes, your own SIGame packages and ЧГК questions (home server only).
- Resume after a TV restart in the same room with the same board and scores.
- English and Russian; English by default, the choice is remembered.
- Christmas game from 1 December to 15 January with festive themes and a festive final.

[1.1.0]: https://github.com/duntik/tizen_game_quizboard/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_quizboard/releases/tag/v1.0.0
