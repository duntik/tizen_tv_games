# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.0.1] — 2027-01-01

### Fixed
- The phones' screens are no longer rebuilt every time anything changes in the game just because the countdown moved
  on: a screen that differs only in its time left is not sent again, so a card being read keeps its place and a tap
  on a button is not lost when somebody else votes. A new deadline (more time, the end of a pause) is still sent.

## [1.0.0] — 2026-12-30

First release.

- Bunker for 4 to 16 players: the TV hosts five rounds — bunker cards, threats, events, timed speeches, discussion,
  secret votes with ties settled by defence speeches, a revote and the lot; a vote table that leaves exactly half.
- Each phone holds a hand of cards to swipe through (the new `hand` view of the phone page): nine character cards,
  two special cards, a secret goal or the traitor's role. Hidden cards never reach the TV.
- Three modes (Survival story, Rescue, Rebirth) and add-ons you switch on in the game settings: special cards,
  events and dilemmas, the traitor, the outside group, secret goals, skipping a vote, the survivors' court, 1–4
  threats, a human host, family 12+ or adult 18+ cards.
- The finale: perks of the survivors, each threat scored by the cards and by a thumbs-up/down court on the phones,
  the outside group storms or builds a camp, best-speech vote, an epilogue after 3, 6, 9 and 12 months, badges.
- Polis: an ancient Greek city with Plato's five regimes (weighted votes, their own tie rules and goals), the cycle
  of decline, a philosopher-king, a tyrant's decrees and a secret plot; ostraka in an urn, a kleroterion, a chronicle.
- Office: layoffs instead of a catastrophe, skeletons in closets, a company panel and a quarterly report.
- Spectators: reactions that float on the TV, secret bets and a favourite each round.
- Every text written for the game; English and Russian, English on first start; the choice is remembered.

### По-русски

Первый выпуск.

- «Бункер» на 4–16 игроков: телевизор ведёт пять раундов — карты бункера, угрозы, события, речи под таймер,
  обсуждение, тайное голосование, ничья через оправдания, переголосование и жребий; таблица голосований оставляет
  ровно половину.
- На каждом телефоне — колода карт, которую можно листать (новый вид `hand` на странице телефона): девять карт
  персонажа, две особые карты, тайная цель или роль предателя. Скрытые карты никогда не попадают на телевизор.
- Три режима (История выживания, Спасение, Возрождение) и дополнения в настройках партии: особые карты, события и
  дилеммы, предатель, «Снаружи», тайные цели, пропуск голосования, суд выживших, от 1 до 4 угроз, ведущий-человек,
  карты «Семейный 12+» или «Взрослый 18+».
- Финал: полезные свойства выживших, каждая угроза — по картам и по суду (палец вверх или вниз на телефонах),
  изгнанные штурмуют бункер или строят лагерь, голосование за лучшую речь, эпилог через 3, 6, 9 и 12 месяцев, награды.
- «Полис»: древнегреческий город с пятью правлениями Платона (вес голосов, свои правила ничьей и цели), круг
  упадка, царь-философ, указы тирана и тайный заговор; черепки в урне, клеротерий, хроника.
- «Офис»: сокращения вместо катастрофы, скелеты в шкафах, панель компании и квартальный отчёт.
- Зрители: реакции, которые летят по экрану, тайные ставки и любимец раунда.
- Все тексты написаны для игры; английский и русский, при первом запуске — английский, выбор запоминается.

[1.0.0]: https://github.com/duntik/tizen_game_bunker/releases/tag/v1.0.0
