# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.0.1] — 2027-01-01

### Fixed
- The phones' countdown no longer runs out before the TV's. Every answer (and every player dropping in or out) sent
  the text field again with the seconds left *now*, while the hub keeps counting from the first time the field was
  sent: the time gone was counted twice, so each press cut the other phones' time (after five answers a phone showed
  18 s where the TV showed 24 s), and near the end the hub turned a valid answer down as late. A field sent again under the same id now
  counts its seconds from its first send to the TV's deadline, it is not sent again when only the time changes, and
  its time is rounded down to a tenth of a second, so a phone never closes before the TV; a last-second answer counts.
- Typing is no longer interrupted when somebody else answers. The phones that are still typing get nothing new
  («answered» is shown on the TV), and with the new phone page (party 1.9.0) an update keeps the field, the text,
  the caret, the keyboard and the composition as they are, and a tap held on a button while the screen updates
  still counts.
- «Change my answer», the lobby and the host's rules keep the same screen when their text changes (a new player, a
  vote count), so a tap in the middle of it is not lost.
- A pause shows the field locked without a countdown; after the pause the field comes back with what was typed and
  the time left on the TV.

## [1.0.0] — 2027-01-01

First release.

- A think-alike word game for 2–8 players: the TV shows a prompt, everyone secretly types one word on their phone
  (the party `text` view, with the timer and «Change my answer»), the TV shows only who has answered; then the cards
  flip one by one, the equal answers fly together into groups and glow, the points pop up.
- Matching: case, ё/е, quotes and punctuation, spaces and hyphens, simple Russian and English endings, Latin
  look-alike letters in Cyrillic words; typo tolerance by length (first letter the same); a synonyms list; merges
  proposed from a phone and voted by the other players (or the host alone), look-alike words suggested by the TV,
  «Merge…» and «The same / Different» on the remote.
- Four modes: «In sync» (3 / 2 / 1 points, Perfect sync +2, streaks +1), «Pair» (2 players, a goal of matches in a
  number of rounds, compatibility %), «Chain» (the next prompt from the matched word), «Meet in the middle» (after a
  miss the closeness by letters and a word between your answers, up to 4 tries).
- 358 prompts in English and 358 in Russian, in 14 topic files (incl. the New Year set), switchable topics and
  difficulty; the line format is documented in the README.
- A player on the remote with an on-screen keyboard (letters hidden); a host on a phone; spectators with reactions
  who can join from the next round; a TV or phone restart keeps the round; the evening's score.
- Synthesised sounds, English and Russian, English on first start.

### По-русски

Первый выпуск.

- Игра «думай как все» на 2–8 игроков: телевизор показывает вопрос, каждый тайно пишет на телефоне одно слово (вид
  `text` из party, с таймером и «Изменить ответ»), телевизор показывает только, кто ответил; потом карточки
  переворачиваются по одной, одинаковые ответы слетаются в группы и светятся, всплывают очки.
- Сравнение: регистр, ё/е, кавычки и знаки, пробелы и дефисы, простые окончания (русские и английские), латинские
  двойники букв в русских словах; прощение опечаток по длине слова (первая буква та же); список синонимов; объединение
  ответов — предложение с телефона и голосование остальных (или решение ведущего), подсказка телевизора для похожих
  слов, «Объединить…» и «Одинаковые / Разные» с пульта.
- Четыре режима: «Синхрон» (3 / 2 / 1 очко, полный синхрон +2, серии +1), «Пара» (двое, цель — столько-то совпадений
  за столько-то раундов, совместимость в процентах), «Цепочка» (следующий вопрос из слова, на котором совпали),
  «С подсказкой» (после промаха — близость по буквам и слово «между» ответами, до 4 попыток).
- 358 вопросов на русском и 358 на английском в 14 файлах-темах (и новогодний набор), темы и сложность выбираются;
  формат строк описан в README.
- Игрок с пульта с экранной клавиатурой (буквы скрыты); ведущий на телефоне; зрители с реакциями, которые могут
  войти в игру со следующего раунда; перезапуск телевизора или телефона не прерывает раунд; счёт за вечер.
- Синтезированные звуки, английский и русский, при первом запуске — английский.

[1.0.0]: https://github.com/duntik/tizen_game_sync/releases/tag/v1.0.0
