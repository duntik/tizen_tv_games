# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.1.0] — 2026-12-26

### Added
- Everything you used to need the TV remote for during a game can now be done from the phones: with «After an answer: on OK», «Next» after the answer and the scoreboard's button; «Another round» / «Finish» on the podium (the first choice with a majority wins). A majority of the players (half, rounded up) decides, the TV shows how many have pressed, and the remote works as before.
- The TV stays awake while you play (the `.tpk` app): each answer or button press on a phone, a new player joining or a key on the remote keeps the TV's screensaver away for the next 10 minutes, and a tap on a phone also closes a screensaver that is already on. When nobody has done anything for 10 minutes, the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected when everyone has left. Just having the game open or phones connected does not keep the TV on.

### Changed
- README: the TV the game was tested on (Samsung QE65S99HATXXU, Tizen 10), the minimum Tizen version (7.0) and where to report a problem.

### По-русски

**Новое**
- Всё, для чего во время игры был нужен пульт, теперь можно сделать с телефонов: в режиме «После ответа: по OK» — «Дальше» после ответа и кнопка на табло; на пьедестале — «Ещё раунд» / «Закончить» (побеждает вариант, первым набравший большинство). Решает большинство игроков (половина, с округлением вверх), телевизор показывает, сколько уже нажали, а пульт работает как раньше.
- Телевизор не засыпает, пока вы играете (приложение `.tpk`): каждый ответ или нажатие кнопки на телефоне, новый игрок или кнопка пульта не дают включиться заставке телевизора следующие 10 минут, а нажатие на телефоне убирает заставку, если она уже появилась. Если 10 минут никто ничего не делает, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, когда все разошлись. Просто открытая игра или подключённые телефоны телевизор не держат.

**Изменено**
- README: на каком телевизоре проверено (Samsung QE65S99HATXXU, Tizen 10), минимальная версия Tizen (7.0) и куда сообщать о проблемах.

## [1.0.0] — 2026-12-25

First standalone release.

- Four kinds of question about the 193 UN member states: flag, outline, place on the map, capital (both ways).
- Daily game (ten mixed questions, the same on every TV that day) and free play by topic, region and level.
- Party mode: everyone answers on their own phone through the QR code on the TV; late joiners and phone reloads
  are handled, and an unfinished game can be resumed after the TV app restarts.
- English and Russian, English on first start; the choice is remembered.
- Statistics, records per topic and "weak spots" that come back more often in free play.
- Works without internet; with a Party Hub it can refresh names and capitals from Wikidata.

[1.1.0]: https://github.com/duntik/tizen_game_geo/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_geo/releases/tag/v1.0.0
