# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.2.0] — 2027-01-02

### Added
- **Six modes**, picked in free play and in the phone lobby, each with its rules on the screen:
  - **Quiz** — as before, with two new topics: *Cities and sights* (531 cities, 106 sights, mountains, volcanoes, lakes,
    deserts, waterfalls — "which country is it in?" — and 44 rivers — "which of these countries does it flow
    through?") and *Money and languages* (a country's currency and official language, and which country a currency
    belongs to). *Flags* on Hard also shows 32 territories (Scotland, England, Wales, Greenland, the Faroes, Hong Kong,
    Puerto Rico, the Vatican…).
  - **Where is it?** — a pin on the map. Move the cross with the arrows (hold to go faster), OK drops the pin; on the
    world map the first OK zooms in three times and Back zooms out; a click of the LG Magic Remote works too. Up to
    1000 points by the distance. With phones every player gets a map on the phone (drag, pinch, «+» / «−», tap to put
    the pin, «Here»), and the TV shows everybody's pins, the lines to the right place and the distances.
  - **Higher or lower** — which of two countries has more people or more land (◀ / ▶); the numbers after the answer.
  - **Clue by clue** — six clues, one every five seconds (part of the world, population and area, languages, currency,
    neighbours, the flag); ▶ asks for the next one at once. 300 points with one clue, 50 with all of them.
  - **Neighbours** — mark all the land neighbours among seven names, then «Done»: +100 for each, −50 for a mistake,
    +100 for all of them without one. The answer on the map: found in green, missed in blue, mistakes in red.
  - **Blitz** — one minute, as many answers as you can, a streak bonus. With phones each player answers their own
    questions as fast as they can (the same questions for everybody), the TV shows the live scores.
- **Russia and USA** as regions: the 85 regions of Russia with their centres and the 50 US states with their
  capitals — outlines, the map, centres / capitals both ways, "which region / state is this city in?", pins, neighbours.
- **No repeats**: the game remembers every question it has asked, per mode, region and language, and asks all the others
  before one comes back; a new cycle never starts with the questions just asked. Kept on the TV; «Reset statistics»
  forgets it too.
- **Two teams** with phones: players are split by turns, the team score is the average of its players, the podium
  names the winning team.
- **Graphics** setting (auto / high / low / minimal, kit gfx.js): on a weak TV the endless ring animation and the entrance
  animations are switched off, the cross of the pin mode moves as its own layer, the fps overlay (three presses of 0).
- The settings are remembered per mode (topic) and for the phone lobby (mode, topic, region, difficulty, teams).

### Changed
- The free play screen: a row of modes, the topics of the chosen mode, eight regions, the rules underneath.
- The lobby with phones is more compact (mode, topic, region, difficulty, pace, teams on one screen).
- How to play: one card per mode. Statistics: the best record of every mode.
- Content 1.1.0 → 1.2.0: 890 → about 3 700 different questions (see README).

### По-русски

**Новое**
- **Шесть режимов** — в свободной игре и в лобби с телефонами, правила каждого на экране:
  - **Викторина** — как раньше, плюс две темы: *Города и места* (531 город, 106 достопримечательностей, горы, вулканы,
    озёра, пустыни, водопады — «в какой стране?» — и 44 реки — «по какой из этих стран течёт?») и *Валюты и языки*
    (валюта и официальный язык страны, чья это валюта). В *Флагах* на «Сложно» — ещё 32 территории (Шотландия, Англия,
    Уэльс, Гренландия, Фареры, Гонконг, Пуэрто-Рико, Ватикан…).
  - **Где это?** — булавка на карте. Крестик двигают стрелки (если держать — быстрее), OK ставит булавку; на карте мира
    первое OK приближает в три раза, «Назад» отдаляет; работает и щелчок пульта LG Magic Remote. До 1000 очков по
    расстоянию. С телефонами у каждого карта на телефоне (двигать, раздвигать пальцами, «+» / «−», коснуться, «Здесь»),
    а телевизор показывает булавки всех, линии до верного места и расстояния.
  - **Больше или меньше** — у какой из двух стран больше жителей или площадь (◀ / ▶); цифры — после ответа.
  - **По подсказкам** — шесть подсказок, каждые пять секунд (часть света, население и площадь, языки, валюта, соседи,
    флаг); ▶ — следующая сразу. 300 очков с одной подсказкой, 50 — со всеми.
  - **Соседи** — отметь всех соседей по суше среди семи названий и «Готово»: +100 за каждого, −50 за ошибку, +100 за
    всех без ошибок. Ответ на карте: найденные зелёные, пропущенные синие, ошибки красные.
  - **Блиц** — минута, сколько успеешь, бонус за серию. С телефонами каждый отвечает на свои вопросы в своём темпе
    (вопросы у всех одни и те же), на телевизоре — счёт в реальном времени.
- **Россия и США** как регионы: 85 регионов России с центрами и 50 штатов США со столицами — силуэты, карта, центры /
  столицы в обе стороны, «в каком регионе / штате этот город?», булавки, соседи.
- **Без повторов**: игра помнит каждый заданный вопрос — отдельно для режима, региона и языка — и задаёт все остальные,
  прежде чем вопрос вернётся; новый круг не начинается с только что заданных. Хранится на телевизоре; «Сбросить
  статистику» стирает и это.
- **Две команды** с телефонами: игроки делятся по очереди, очки команды — среднее её игроков, на пьедестале —
  команда-победитель.
- Настройка **«Графика»** (авто / высокая / низкая / минимальная, kit gfx.js): на слабом телевизоре выключаются
  бесконечная анимация кольца и анимации появления, крестик режима «Где это?» движется отдельным слоем; счётчик кадров
  (три нажатия 0).
- Настройки запоминаются для каждого режима (тема) и для лобби (режим, тема, регион, сложность, команды).

**Изменено**
- Экран свободной игры: ряд режимов, темы выбранного режима, восемь регионов, правила внизу.
- Лобби с телефонами компактнее (режим, тема, регион, сложность, темп, команды на одном экране).
- «Как играть»: по карточке на режим. Статистика: лучший рекорд каждого режима.
- Содержимое 1.1.0 → 1.2.0: 890 → около 3 700 разных вопросов (см. README).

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

[1.2.0]: https://github.com/duntik/tizen_game_geo/releases/tag/v1.2.0
[1.1.0]: https://github.com/duntik/tizen_game_geo/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_geo/releases/tag/v1.0.0
