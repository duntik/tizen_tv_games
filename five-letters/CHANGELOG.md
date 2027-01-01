# Changelog

All notable changes to this game are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

## [1.2.0] — 2027-01-01

### Added
- **Any word length from 4 to 8 letters**, in English and Russian. Choose it on the new **More modes** screen; Free play on
  the home screen uses it too. The board's tiles shrink with the length so the board keeps its place, and the keyboard
  stays the same. New word lists for 4, 6, 7 and 8 letters (between 666 and 1138 answers and 2 000–12 600 allowed
  guesses per length and language); the five-letter lists, and so the word of the day, are unchanged.
- **More modes** screen (home screen, second row) with the rules of the focused mode on the left:
  - **Hard mode** (also in Settings): letters shown green must stay in place, letters shown yellow must be used again.
    Works in the classic game, the word of the day, the evil word and against the clock; starts with the next word.
  - **Two words / Four words**: two or four hidden words at once, every guess goes to all boards (7 or 9 tries).
    A solved board stops; each key shows one colour mark per board.
  - **Evil word**: no word is chosen at the start; after every try the game keeps the biggest group of words that
    still fit, and shows how many are left. Corner it in eight tries.
  - **Against the clock**: as many words as you can in three minutes, six tries each; the clock waits while a dialog
    is open or you are in the menu, and the run can be continued later. Best run per length.
  - **Duel** for 2–6 players, like the TV show Lingo: players take turns on one board, the first letter is shown,
    whoever finds the word scores (6 points on the first try … 1 on the sixth), 3, 5 or 7 rounds. Type on your phone
    (scan the QR code — the shell's own hub, nothing to install) or pass the remote; both work in the same game.
    Phones show the board as coloured squares while they wait.
- Statistics: an **Other modes** tab with a line per length and mode, and the clock's best runs.
- Words of other lengths have no written hints: their three hints are three letters.

### Changed
- Home screen: «Free play» and «More modes» side by side, «Statistics», «How to play» and «Settings» smaller below.
- Settings: a «Hard mode» row (nine rows now).

### По-русски

**Новое**
- **Слова от 4 до 8 букв** на русском и английском. Длина выбирается на новом экране **«Режимы»**, «Свободная игра» на
  главном экране берёт её же. Плитки поля уменьшаются с длиной слова, клавиатура остаётся прежней. Новые словари для 4,
  6, 7 и 8 букв (от 666 до 1138 ответов и 2 000–12 600 допустимых слов на длину и язык); словари из пяти букв, а значит
  и слово дня, не изменились.
- Экран **«Режимы»** (главный экран, второй ряд), слева — правила выбранного режима:
  - **Сложный режим** (и в настройках): зелёные буквы остаются на своих местах, жёлтые обязательно используются снова.
    Для классики, слова дня, хитрого слова и игры на время; включается со следующего слова.
  - **Два слова / Четыре слова**: два или четыре слова сразу, каждая попытка — на все поля (7 или 9 попыток).
    Угаданное поле замирает, на клавишах — цветная метка каждого поля.
  - **Хитрое слово**: слово не загадано заранее; после каждой попытки игра оставляет самую большую группу подходящих
    слов и показывает, сколько их осталось. Загони его в угол за восемь попыток.
  - **На время**: сколько слов успеешь за три минуты, на каждое шесть попыток; пока открыт диалог или ты в меню, часы
    стоят, забег можно продолжить позже. Рекорд для каждой длины.
  - **Дуэль** на 2–6 игроков, как в телеигре «Линго»: ходят по очереди на одном поле, первая буква открыта, угадавший
    получает очки (6 за первую попытку … 1 за шестую), 3, 5 или 7 раундов. Слово набирают на телефоне (QR-код, свой хаб
    приложения, ничего ставить не нужно) или передают пульт — можно вперемешку. Пока ждут, телефоны показывают поле
    цветными квадратами.
- Статистика: вкладка **«Другие режимы»** — строка на каждую длину и режим и рекорды игры на время.
- У слов другой длины нет написанных подсказок: три подсказки — три буквы.

**Изменено**
- Главный экран: «Свободная игра» и «Режимы» рядом, ниже — «Статистика», «Как играть» и «Настройки» поменьше.
- Настройки: строка «Сложный режим» (теперь девять строк).

## [1.1.0] — 2026-12-26

### Added
- The TV no longer shows its screensaver while you think about a word (the `.tpk` app): every key on the remote keeps it away for the next 10 minutes. After 10 minutes without a key press the TV's own screensaver comes as usual about 2 minutes later, so an OLED screen is protected if you walk away.

### Changed
- README: the TV the game was tested on (Samsung QE65S99HATXXU, Tizen 10), the minimum Tizen version (7.0) and where to report a problem.

### По-русски

**Новое**
- Пока вы думаете над словом, заставка телевизора не появляется (приложение `.tpk`): любая кнопка пульта отодвигает её на 10 минут. Если 10 минут ничего не нажимать, заставка телевизора включается как обычно, примерно через 2 минуты, — так OLED-экран защищён, если вы отошли.

**Изменено**
- README: на каком телевизоре проверено (Samsung QE65S99HATXXU, Tizen 10), минимальная версия Tizen (7.0) и куда сообщать о проблемах.

## [1.0.0] — 2026-12-25

First standalone release.

### Added
- Wordle-style game for Samsung TVs (Tizen), played with the remote: six tries, an on-screen keyboard, colour-key shortcuts.
- English and Russian, each with its own word list, keyboard, daily word and statistics; English on first launch,
  the choice is remembered.
- Word of the day (the same on every TV that day, with a day streak) and free play.
- Up to three hints per word (category, association, letter), points per game and a best score.
- Statistics, a high-contrast palette, games saved after every try.
- Christmas season mode from 1 December to 15 January, with festive words and optional snow.
