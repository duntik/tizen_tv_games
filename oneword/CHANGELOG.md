# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.0.1] — 2027-01-01

### Fixed
- The phones' countdown ends with the TV's. Every change in the game (a title or a vote from another phone, a player
  dropping in or out) sent the screen again with the seconds left at that moment, which the hub counts from the
  screen's first send: the time gone was counted twice and each change cut the countdown, so the field closed early
  and the hub could turn a last-second word down as late. A screen sent again now counts its seconds from its first
  send to the TV's deadline (so +15 s and a resume still add up), it is not sent again when only the time changes,
  and its time is rounded down to a tenth of a second; a pause shows no countdown.
- With the phone page of party 1.9.0 (addendum) the field keeps what is typed, the caret and the keyboard while
  the TV updates the screen, and a tap held on a button during an update still counts.
- The lobby and the host's rules keep the same screen when their text changes (a new player), so a tap in the
  middle of it is not lost.

## [1.0.0] — 2027-01-01

First release.

- A story game for 2–8 players: turns of one word (or up to two or three, or a sentence) from the phones; the story on
  the TV as a typewritten book page, each word underlined in its author's colour, typing out behind a caret;
  punctuation keys and «New paragraph» on the phone, capitals and quotes by themselves; a turn timer with a filler word
  or «…» when it runs out.
- Four modes: «Classic», «Secret words» (two per player, guessed at the end), «Consequences» (a sentence each, only the
  last word visible, the sheet unfolds at the end), «Rhymes» (couplets, +1 for a rhyme); the keyword twist with a
  «natural?» vote.
- 8 genres in English and in Russian, 30 openings and 40 secret words each, plus 40 general secret words; genres switch
  on and off; the file format is documented in the README.
- The end: reading aloud with the TV's voice (or karaoke highlighting), titles and a title vote, the best word; the
  story kept on the hub with a QR code and a link on every phone; the evening's stories on the TV.
- Family mode (on by default), a host on a phone, spectators with reactions, a player on the remote with an on-screen
  keyboard, a TV or phone restart keeps the story, synthesised sounds, English and Russian, English on first start.

### По-русски

Первый выпуск.

- Игра-история на 2–8 игроков: ход — одно слово (или до двух-трёх, или предложение) с телефона; история на телевизоре
  как страница с печатной машинки, каждое слово подчёркнуто цветом автора и печатается за кареткой; кнопки знаков и
  «Абзац» на телефоне, заглавные и кавычки расставляются сами; таймер хода, по истечении — случайное слово или «…».
- Четыре режима: «Классика», «Тайные слова» (по два у каждого, в конце угадываем), «Чепуха» (каждый пишет
  предложение, видно только последнее слово, в конце лист разворачивается), «Рифма» (двустишия, +1 за рифму);
  «Ключевое слово» с голосованием «естественно?».
- 8 жанров на русском и английском, по 30 начал и 40 тайных слов в каждом, и ещё 40 общих тайных слов; жанры
  включаются и выключаются; формат файлов описан в README.
- Финал: чтение вслух голосом телевизора (или подсветка, как в караоке), названия и голосование, лучшее слово; история
  хранится на хабе — QR-код и ссылка на каждом телефоне; истории вечера на телевизоре.
- Семейный режим (включён по умолчанию), ведущий на телефоне, зрители с реакциями, игрок с пульта с экранной
  клавиатурой, перезапуск телевизора или телефона не прерывает историю, синтезированные звуки, русский и английский,
  при первом запуске — английский.

[1.0.0]: https://github.com/duntik/tizen_game_oneword/releases/tag/v1.0.0
