# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [1.2.0] - 2027-01-02

### Fixed
- **The pause really pauses now.** Back during a game used to open «Paused» but the clock kept running behind it: the answer time ran out, the answers were revealed and scored, in «Fastest finger» the player answering got −50 for running out of time, and the phones kept counting down and then refused answers with «Time is up». Now the TV's clock stops (the answer time, the reading time, the stake time, the next clues of «Clue by clue», the letters of «Letters», the picture effects), the phones that are still answering are locked with «Paused» and their timer disappears, and «Continue» gives everyone exactly the time they had left. The speed bonus does not count the pause.
- The TV app sent to the background (Home or another app) pauses the game by itself.
- «Fastest finger»: the phones now show the countdown for pressing the button, and the time for pressing is the «Time to answer» setting (it was always 15 seconds).
- One remote: a reveal that ended while «Stop the game?» was open never went on by itself; now it goes on after the dialog closes. The speed bonus no longer counts the time the dialog was open.
- Questions with chosen topics: special rounds with their own content (pictures, True or false, In order…) are only played if there is enough of it on those topics, so a «Superheroes» game does not get a history «In order».

### Added
- **17 new categories**, about 30 questions each in English and in Russian: Capitals, Space, The human body, Superheroes, Cartoons, TV series, Anime, Fantasy & Harry Potter, Words & languages, Myths & legends, Art, Football, Video games, Cars, Logic & riddles, For kids and Retro (in Russian «СССР и 90-е», in English «Retro: 80s & 90s»). Each language has its own questions, written for it.
- The categories screen lists all 28 categories (29 in the festive season) as coloured tiles with the number of questions, in a scrolling grid; switch any of them on or off, or play all of them. The choice is remembered.
- **One file per category** (`questions/<id>.txt`, both languages in it, format in `questions/README.md`): a new category is a new file, no code to change.
- Questions: about 1,450 in Russian (918 before) and 815 in English (287 before), plus number questions.

### Changed
- A new look for the TV: a game-show studio behind every screen (a violet glow, an LED wall, two slow spotlights), the question on a card with its category (coloured mark and name), a countdown ring that turns red and beats in the last five seconds, answer tiles in strong red, blue, yellow and green with white letters, the right answer lit with a sweep of light and a tick, bubbles with the initials of who picked what, streak badges on the points, scoreboard bars that grow with the scores, solid True / False panels, glossy letter tiles, a star over the winner on the podium.
- Phones: the answer buttons carry the same letters as the tiles on the TV (A · B · C · D).
- The pause text: «The timer is stopped and the phones are waiting».

### По-русски

**Исправлено**
- **Пауза теперь действительно останавливает игру.** Раньше «Назад» во время игры открывало «Пауза», но часы шли дальше: время на ответ кончалось, ответы открывались и засчитывались, в «Кто быстрее» отвечающий получал −50 за истёкшее время, а телефоны продолжали отсчёт и потом не принимали ответ («Время вышло»). Теперь часы на телевизоре стоят (время ответа, чтения, ставки, следующие подсказки «По подсказкам», буквы «Букв», эффекты картинок), телефоны, которые ещё отвечают, блокируются с надписью «Пауза», а «Продолжить» возвращает каждому ровно то время, что оставалось. Бонус за скорость паузу не считает.
- Если телевизор свернул игру (кнопка Home или другое приложение), игра сама встаёт на паузу.
- «Кто быстрее»: на телефонах теперь виден отсчёт, пока можно нажать кнопку, и это время берётся из настройки «Время на ответ» (было всегда 15 секунд).
- С одним пультом: если показ ответа заканчивался, пока открыто «Прервать игру?», игра дальше сама не шла; теперь идёт, когда окно закрыто. Бонус за скорость больше не считает время в этом окне.
- Если выбраны темы, особые раунды со своими вопросами (картинки, «Правда или ложь», «По порядку»…) играются, только если таких вопросов по этим темам достаточно — в игре про супергероев не будет «По порядку» про историю.

**Новое**
- **17 новых категорий**, примерно по 30 вопросов на русском и на английском: «Столицы», «Космос», «Человек и тело», «Супергерои», «Мультфильмы», «Сериалы», «Аниме», «Фэнтези и Гарри Поттер», «Слова и языки», «Мифы и легенды», «Искусство», «Футбол», «Видеоигры», «Автомобили», «Логика и загадки», «Детская» и «СССР и 90-е» (по-английски — «Retro: 80s & 90s»). Вопросы каждого языка написаны для него, это не перевод.
- На экране категорий все 28 тем (29 в новогодний сезон) — цветные плитки с числом вопросов в прокручиваемой сетке; любую можно включить или убрать, или играть все. Выбор запоминается.
- **Один файл на категорию** (`questions/<id>.txt`, оба языка в нём, формат — в `questions/README.md`): новая категория — это новый файл, код менять не нужно.
- Вопросов стало примерно 1450 на русском (было 918) и 815 на английском (было 287), не считая вопросов с числом.

**Изменено**
- Новый вид на телевизоре: студия телеигры за каждым экраном (фиолетовое свечение, светодиодная стена, два медленных прожектора), вопрос на карточке с категорией (цветной значок и название), кольцо таймера, которое краснеет и «стучит» в последние пять секунд, плитки ответов ярких цветов — красная, синяя, жёлтая, зелёная — с белыми буквами, верный ответ подсвечивается бегущим бликом и галочкой, кружки с инициалами тех, кто что выбрал, значки серии у очков, полосы на табло растут вместе со счётом, сплошные панели «Правда» и «Ложь», глянцевые клетки «Букв», звезда над победителем на пьедестале.
- Телефоны: на кнопках ответов те же буквы, что на плитках телевизора (A · B · C · D).
- Текст паузы: «Таймер остановлен, телефоны ждут».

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

[1.2.0]: https://github.com/duntik/tizen_game_quiz/releases/tag/v1.2.0
[1.1.0]: https://github.com/duntik/tizen_game_quiz/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_quiz/releases/tag/v1.0.0
