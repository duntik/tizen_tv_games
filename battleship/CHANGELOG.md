# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.2.0] — 2027-01-01

Smooth on weaker TVs (the battle lagged badly on an LG webOS TV).

- The battle screen is built once and updated in place: a shot changes the cells it touched, the plates, the fleets
  and the middle column, instead of rebuilding both seas (240 cells) at every step of a shot — no long task at the
  moment of the impact.
- Graphics levels. Below «high» nothing moves endlessly: the harbour, the light on the water, the mist of the
  placement, the fires, the ring of the last shot and the arrow are still pictures (1.1 ran ~20 endless CSS
  animations at rest, two more per burning cell — 90+ compositor layers late in a battle; now 4); at «low» one timer
  makes the fires flicker and the ring, the arrow and the placement's dots pulse four times a second (a repaint of a
  few small boxes, no animation frames). Shots keep their flight, splash, explosion and sinking, with fewer pieces at
  low and minimum; no shaking sea at minimum.
- Settings: «Graphics» — auto (default), high, low, minimum, remembered. Auto starts at low on an LG / Samsung TV and
  at high in a browser, and steps down by itself when frames come slowly.
- A frame counter for testing: press 0 three times (or Blue) on the remote.
- The TV posts a small frame-time record (fps per scene, the quality level, the browser; nothing personal) to its own
  hub: `http://<TV>:8818/perf` on LG.
- tests/perf.py: a frame-time harness (headless Chromium, CPU throttled, no GPU or an emulated one, two phones
  placing and firing); the figures are in NOTES.md.

## [1.1.0] — 2027-01-01

Real-looking ships and a livelier sea.

- Ships drawn from above instead of grey squares, a design for each size: the 4-decker a battleship (four triple
  turrets, secondary guns, two funnels, a teak deck), the 3-decker a cruiser, the 2-decker a destroyer (torpedo
  tubes), the 1-decker a patrol boat; portholes along the hull, a bow wave and foam, smoke from the funnels. They
  turn for the ships going down and rock gently on the water.
- The seas as old sea charts: a wooden frame with brass lines and bolts, parchment margins with the letters and
  numbers, a compass rose, light moving on the water.
- The shot: a muzzle flash, the shell on a true arc with a trail of smoke behind it. A miss: a column of water with
  two smaller ones, three ripples, foam, drops; the cell keeps a splash ring. A hit: a flash, the fireball, a shock
  wave, sparks, spinning debris, smoke going up; the cell keeps burning (a flickering flame, a wisp of smoke,
  scorched water). A sinking: the ship appears over its cells on fire, darkens into a burnt-out wreck, lists and
  settles; an oil slick spreads, bubbles rise; the wreck stays on the sea, awash and smoking.
- On the phones the same ships: the placement board, the ships still to place, your own fleet (big and small), with
  fire on the hit parts and the sunk ships as wrecks; hits burn and misses splash on the enemy sea too. The
  pictures reach each phone once per game (the phone keeps them), then the views only name them. This needs the
  phone page of this release; an older phone page shows the plain board as before.
- The menus, the lobby and the final screen: a detailed battleship with smoke and a bow wave, ships on the horizon,
  a lighthouse whose beam sweeps the dusk; the fleet legend and the counters of ships left as small ships; the
  winner's fleet afloat on the final screen, with its damage.
- Still nothing fetched: every picture is SVG drawn by the game itself (art.js, 20 KB). Only transform and opacity are
  animated, one moving layer per sea; no blur filters.

### По-русски

Настоящие корабли и живое море.

- Вместо серых квадратов — корабли, нарисованные сверху, у каждого размера свой: четырёхпалубный — линкор (четыре
  трёхорудийные башни, вспомогательный калибр, две трубы, тиковая палуба), трёхпалубный — крейсер, двухпалубный —
  эсминец (торпедные аппараты), однопалубный — катер; иллюминаторы по борту, бурун и пена у носа, дым из труб.
  Вертикальные корабли повёрнуты, все мягко покачиваются на воде.
- Поля — как старые морские карты: деревянная рама с латунными линиями и заклёпками, поля из пергамента с буквами и
  цифрами, роза ветров, блики, бегущие по воде.
- Выстрел: вспышка у орудия, снаряд летит по настоящей дуге, за ним дымный след. Промах — столб воды и два поменьше,
  три круга по воде, пена, брызги; в клетке остаётся след всплеска. Попадание — вспышка, огненный шар, ударная
  волна, искры, разлетающиеся обломки, поднимающийся дым; клетка продолжает гореть (пламя, струйка дыма, опалённая
  вода). Потопление — корабль появляется над своими клетками в огне, чернеет, превращаясь в обгоревший остов,
  кренится и оседает; расплывается нефтяное пятно, поднимаются пузыри; остов остаётся на поле, в воде и дыму.
- На телефонах — те же корабли: поле расстановки, корабли, которые осталось поставить, свой флот (крупно и в
  уголке), с огнём на подбитых частях и потопленными кораблями-остовами; на поле соперника попадания горят, промахи
  — всплески. Картинки приходят на телефон один раз за партию (телефон их запоминает), потом виды только ссылаются
  на них. Нужна страница телефона из этого выпуска; старая страница показывает обычное поле, как раньше.
- Меню, комната ожидания и итоги: подробный линкор с дымом и буруном, корабли на горизонте, маяк, луч которого
  проходит по сумеркам; легенда флота и счётчики оставшихся кораблей — маленькими корабликами; флот победителя на
  воде в итогах, с повреждениями.
- По-прежнему ничего не загружается: все картинки — SVG, которые рисует сама игра (art.js, 20 КБ). Анимируются
  только transform и opacity, один движущийся слой на поле; без размытий.

## [1.0.0] — 2027-01-01

First release.

- Battleship for two players: each fleet is placed in secret on its owner's phone, the TV shows both seas the way
  the enemy sees them — misses, hits, sunk ships outlined, the ships left — and never the fleets themselves.
- Placing the fleet on the phone (party 1.7 `grid` view): the classic fleet of ten ships, tap a cell to put the
  selected ship there, tap a ship to turn it, drag it with a finger, «Random», «Ready!»; ships that touch are
  refused (the rule can be switched off). «Change my fleet» until the other player is ready.
- Firing from the phone: the enemy sea, big, with letters and numbers (А–К / A–J, 1–10), aim and «Fire!»; your own
  fleet with its damage in the corner, and while the other player fires, your fleet big with their last shot.
- On the TV: the shell's flight across the screen, a splash for a miss, an explosion and fire for a hit, the ship
  going down when it is sunk, the caption «Miss / Hit / Sunk», synthesised sounds.
- Game rules: ships may not touch, hit — fire again, marks around sunk ships (all on by default), a shot timer
  (off by default; the TV fires for a player who runs out of time).
- A host on a phone (rules, start), spectators with reactions on the TV, the final screen with hits and accuracy,
  «Rematch» (the loser fires first) and the evening's score; a TV or phone restart keeps the game; the remote can do
  everything («Place for everyone», «Next», pause).
- English and Russian, English on first start; the choice is remembered.

### По-русски

Первый выпуск.

- «Морской бой» на двоих: флот каждый тайно расставляет на своём телефоне, телевизор показывает оба поля так, как
  их видит противник, — промахи, попадания, обведённые потопленные корабли, сколько кораблей осталось, — но не сами
  корабли.
- Расстановка на телефоне (вид `grid` из party 1.7): классический флот из десяти кораблей, нажать клетку — поставить
  выбранный корабль, нажать корабль — повернуть, перетащить пальцем, «Случайно», «Готов!»; касающиеся корабли не
  ставятся (правило можно выключить). «Изменить расстановку» — пока соперник не готов.
- Выстрелы с телефона: крупное поле соперника с буквами и цифрами (А–К, 1–10), прицелиться и «Огонь!»; в уголке —
  свой флот с повреждениями, а пока стреляет соперник — свой флот крупно и его последний выстрел.
- На телевизоре: полёт снаряда через экран, всплеск при промахе, взрыв и пожар при попадании, тонущий корабль,
  надпись «Мимо / Ранил / Убил», синтезированные звуки.
- Правила партии: корабли не касаются, попал — стреляй ещё, обводка потопленных (всё включено), время на выстрел
  (по умолчанию выключено; за того, кто не успел, стреляет телевизор).
- Ведущий на телефоне (правила, старт), зрители с реакциями на экране, итоги с попаданиями и точностью, «Реванш»
  (первым стреляет проигравший) и счёт за вечер; перезапуск телевизора или телефона не прерывает игру; пульт умеет
  всё («Расставить за всех», «Дальше», пауза).
- Английский и русский, при первом запуске — английский, выбор запоминается.

[1.1.0]: https://github.com/duntik/tizen_game_battleship/releases/tag/v1.1.0
[1.0.0]: https://github.com/duntik/tizen_game_battleship/releases/tag/v1.0.0
