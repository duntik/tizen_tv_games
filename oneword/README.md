# One Word

A story party game for Samsung Smart TVs (Tizen) and LG TVs (webOS), for two to eight players. You write one story
together, taking turns: each turn adds one word (or two or three, or a whole sentence) from your phone, and the story
grows on the TV like on a typewriter — every word underlined in its author's colour. At the end the TV reads it aloud,
you vote for its title and the best word, and a QR code takes the story home on your phone.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- Two to eight players, one phone each. Press **Play**, scan the QR code on the TV and type your name. Anyone else can
  watch from a phone and send reactions to the screen, and can ask to write in the next story.
- The genre gives the opening line — «Once upon a time, in a kingdom far away, there lived a king who had…» — and the
  first player goes on. On your turn the phone shows the last words of the story, a big field, buttons for
  **. , ! ? — …** and **New paragraph**, and **Done**. Everyone else sees who is writing and can send reactions.
- The TV types each word out behind a red caret, with a capital after a full stop, «quotes» that open and close by
  themselves and the words of each player underlined in their colour. A turn has a timer (15 s for a word by
  default, +5 s for each more word, three times as long for a sentence); too slow — the TV adds a random word
  («suddenly», «then», «somehow»…) or «…». A player who is offline is skipped after 15 s.
- **Modes** (Game rules):
  - **Classic** — a free story, no score.
  - **Secret words** — everyone gets two secret words on their phone (only there) to slip into the story: +1 for each.
    At the end the TV asks about each one: whose was it? +1 for a right guess, +1 to the author if at most half of the
    others found it.
  - **Consequences** — each player writes a whole sentence but sees only the last word of the one before. The TV keeps
    the sheet folded (strips in the authors' colours) and unfolds it at the end.
  - **Rhymes** — a poem a line at a time, in couplets: the second line of a pair that rhymes with the first (by its
    ending) gives +1, with a ♪ on the TV.
  - **The keyword twist** (any mode but Secret words): everyone gets one keyword — «work "penguin" in before the end».
    Using it is +1; at the end the others vote whether it came in naturally (+2 more).
- **The end:** the TV reads the story aloud with the TV's own voice for the game's language (speech synthesis) while
  the words light up like karaoke; without a voice — just the highlighting. Then the secret words and keywords, the
  titles (everyone writes one, then votes for someone else's) and **the best word** (from up to six candidates).
- **Take it home:** the finished story is kept on the hub; the final screen shows its QR code and short link
  (`http://<TV>:8821/story/k4m7tx`), and every phone gets an **Open the story** button. The page works on any phone in
  the same Wi-Fi: the story as a book page, the words in their authors' colours, «Copy the text», «Share». The
  evening's stories (the last 20) are under **Stories** on the TV, each with its QR code.
- **Family mode** (on by default): rude words are turned down — the phone asks for another one. Titles too.
- Game rules: mode, words a turn (1 / up to 2 / up to 3 / a sentence), turns each (3–10), time per turn (10–60 s or
  none), what the timer adds, genres, the opening line (or a blank page), the keyword twist, family mode, reading aloud,
  **a player on the remote** (types on the TV's on-screen keyboard with punctuation and «New paragraph»).
- **Genres:** fairy tale, detective, spooky (horror-lite), science fiction, a Christmas tale, romance, absurd and for
  kids — 30 openings and 40 secret words each in each language (240 openings per language), plus 40 general secret
  words. Switch genres on and off (Settings → Genres, or **Genres** in the lobby); a story's genre is drawn from the
  ones that are on.

## Screenshots

| | |
|---|---|
| ![A turn](docs/screenshots/02-turn-en.png) | ![Reading aloud](docs/screenshots/03-read-en.png) |
| ![The lobby](docs/screenshots/05-lobby-en.png) | ![The final screen: the QR code of the story](docs/screenshots/06-final-en.png) |
| ![Whose secret word?](docs/screenshots/07-guess-en.png) | ![Consequences: the folded sheet](docs/screenshots/08-folded-en.png) |
| ![The remote player's keyboard](docs/screenshots/09-keyboard-en.png) | ![Rhymes](docs/screenshots/10-rhyme-en.png) |
| ![The best word](docs/screenshots/11-vword-en.png) | ![A turn, in Russian](docs/screenshots/12-turn-ru.png) |
| ![Genres](docs/screenshots/13-genres-en.png) | ![The evening's stories](docs/screenshots/14-stories-en.png) |

<img src="docs/screenshots/04-phone-en.png" width="270" alt="The turn on the phone: the story so far, the field, punctuation keys"> <img src="docs/screenshots/15-phone-secret-en.png" width="270" alt="Secret words on the phone"> <img src="docs/screenshots/16-phone-story-ru.png" width="270" alt="The story page on a phone, in Russian">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Build `WordByWord.tpk` (see below), or take it from a release once there is one.
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install WordByWord.tpk --tv <TV IP>
   ```
3. Open **One Word** from the TV's app list.

`WordByWord.wgt` is the plain web app. It plays the same, but phones then need a Party Hub (`party/server.py`, 1.5 or
later to keep the stories) running on a computer in your home network.

LG webOS: `com.duntik.lg.oneword.ipk` carries its own hub service on the TV; install it with webOS Dev Manager or
`ares-install`.

## Phones

Press **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be on
the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. A phone that locks or reloads gets its turn (or its vote) back.

**The host:** any player can press «Become the host» in the lobby; the host changes the game rules and starts the game
from the phone, can make the next turn the last one or end the story at once, and can skip the reading. The host
writes too.

**The remote:** Start, the game rules, the genres and the host are buttons in the lobby; **Start now** skips the
opening, **Skip the turn** (the timer's word is added), **+15 s** and **Last turn** while writing; **Next** and
**Read again** while reading, **Reveal** / **Next** in the votes; Back pauses and opens the menu (+30 s, rules, remove
a player, end the story); Play/Pause pauses (the timer stops, the phones wait).

**The TV stays awake while you play:** answers and button presses on the phones keep the TV's screensaver away for the
next 10 minutes. When nobody has done anything for 10 minutes, the screensaver comes as usual.

## Languages

English and Russian, each with its own openings, secret words and voice. The game starts in English; switch with the
**Language** button on the home screen or in Settings. The TV remembers the choice; the phones follow it.

## Your own openings

Every genre is one file in `src/genres/` (`fairy.js` … `kids.js`), with both languages:

```js
OneWord.addGenre('en', 'fairy', 'Fairy tale', {
  color: '#e0a83e', kids: true, icon: 'castle',        // colour on the TV, fine for kids, icon (castle glass ghost
                                                        // rocket tree heart spiral bear, else a book)
  starters: [
    'Once upon a time, in a kingdom far away, there lived a king who had',   // leave it open: the first player goes on
    'Long ago, when animals could still talk,'
  ],
  words: ['penguin', 'castle', 'music box']            // secret words that suit the genre (a phrase is fine)
});
```

A new genre needs only a new id (it appears in the genre list by itself, for the language you add it in); a new file
needs a `<script>` line in `src/index.html`. General secret words for every genre are in `src/genres/words.js`
(`OneWord.addWords(lang, [...])`). `node tests/test_engine.js` checks the format, the counts, duplicates, that every
opening is left open and that nothing in it trips the family filter.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py oneword                                  # oneword/dist/WordByWord.wgt
python3 tools/build_shell.py oneword                          # build/shell/oneword/ (C# project)
dotnet build build/shell/oneword/TvShell.csproj -c Release    # the .tpk
python3 lg/build.py oneword                                   # lg/dist/com.duntik.lg.oneword.ipk
```

Tests: `sh oneword/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; `npm install` in
`oneword/tests` once; `ONEWORD_HUB=cs` runs the phone tests against the C# hub, `ONEWORD_HUB=lg` against the LG service
hub). The hub side of the stories: `party/tests/story_test.py`. Notes on the rules: `oneword/NOTES.md`.

## Content and credits

- Every opening, secret word, text and picture was made for this game (CSS and inline SVG); the sounds are synthesised;
  the voice is the TV's own speech synthesis.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

---

## Русский

# Одно слово

Игра-история для компании на телевизорах Samsung (Tizen) и LG (webOS), от двух до восьми игроков. Вы пишете одну
историю на всех — по очереди: за ход одно слово (или два-три, или целое предложение) с телефона, а история растёт на
экране, как на печатной машинке, и под каждым словом — цвет его автора. В конце телевизор читает её вслух, вы
выбираете название и лучшее слово, а QR-код уносит историю домой на телефон.

### Как играть

- От двух до восьми игроков, у каждого телефон. Нажмите **Играть**, отсканируйте QR-код и впишите имя. Остальные
  могут смотреть с телефона, отправлять реакции на экран и попроситься писать в следующей истории.
- Начало даёт жанр: «Жил-был в одном королевстве старый король, и было у него…» — дальше первый игрок. В твой ход на
  телефоне — последние слова истории, большое поле, кнопки **. , ! ? — …** и **Абзац**, и **Готово**. Остальные видят,
  кто пишет, и отправляют реакции.
- Телевизор печатает каждое слово за красной кареткой: заглавная после точки, «кавычки» открываются и закрываются сами,
  слова каждого игрока подчёркнуты его цветом. На ход — таймер (по умолчанию 15 с на слово, +5 с за каждое следующее,
  втрое больше на предложение); не успел — телевизор допишет случайное слово («вдруг», «потом», «почему-то»…) или
  «…». Игрока без связи пропускают через 15 с.
- **Режимы** (правила партии):
  - **Классика** — свободная история, без очков.
  - **Тайные слова** — каждому на телефон (только туда) приходят два тайных слова: впиши их в историю, +1 за каждое.
    В конце телевизор спрашивает про каждое: чьё оно? +1 за верную догадку, +1 автору, если его раскусили не больше
    половины.
  - **Чепуха** — каждый пишет целое предложение, но видит только последнее слово предыдущего. Телевизор держит лист
    сложенным (полоски цветов авторов) и разворачивает его в конце.
  - **Рифма** — стихотворение по строке, парами: вторая строка пары в рифму к первой (по окончанию) даёт +1 и ♪ на
    экране.
  - **Ключевое слово** (в любом режиме, кроме «Тайных слов»): каждому — одно слово: «вставь слово "пингвин" до конца
    истории». За него +1; в конце остальные голосуют, естественно ли оно прозвучало (ещё +2).
- **Финал:** телевизор читает историю вслух своим голосом для языка игры (синтез речи), а слова подсвечиваются, как в
  караоке; без голоса — только подсветка. Потом — тайные и ключевые слова, названия (каждый пишет своё и голосует за
  чужое) и **лучшее слово** (из шести кандидатов).
- **Унести с собой:** готовая история хранится на хабе; на экране итогов — её QR-код и короткая ссылка
  (`http://<телевизор>:8821/story/k4m7tx`), на каждом телефоне — кнопка **Открыть историю**. Страница открывается на
  любом телефоне в той же сети Wi-Fi: история как страница книги, слова цветами авторов, «Скопировать текст»,
  «Поделиться». Истории вечера (последние 20) — в меню **Истории** на телевизоре, у каждой свой QR-код.
- **Семейный режим** (включён по умолчанию): грубые слова не принимаются — телефон просит другое. Названия тоже.
- Правила партии: режим, слов за ход (1 / до 2 / до 3 / предложение), ходов у каждого (3–10), время на ход (10–60 с или
  без таймера), что добавляет таймер, жанры, начало истории (или чистый лист), ключевое слово, семейный режим, чтение
  вслух, **игрок с пульта** (пишет на экранной клавиатуре телевизора, со знаками и «Абзацем»).
- **Жанры:** сказка, детектив, хоррор-лайт, фантастика, новогодняя сказка, романтика, абсурд и «для детей» — в каждом
  по 30 начал и 40 тайных слов на каждом языке (240 начал на язык), и ещё 40 общих тайных слов. Жанры включаются и
  выключаются (Настройки → Жанры или **Жанры** в комнате ожидания); жанр истории выбирается случайно из включённых.

### Установка

Нужен телевизор Samsung в режиме разработчика (Приложения → набрать `12345` → Developer Mode ON, указать IP
компьютера, с которого ставите, перезагрузить телевизор).

1. Соберите `WordByWord.tpk` (ниже) или возьмите его из выпуска, когда он появится.
2. Установите через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или командой
   `apps2samsung-cli install WordByWord.tpk --tv <IP телевизора>`.
3. Откройте **Одно слово** в списке приложений.

`WordByWord.wgt` — просто веб-приложение: играется так же, но телефонам нужен Party Hub (`party/server.py`, версии 1.5
или новее, чтобы хранить истории) на компьютере в домашней сети. LG webOS: `com.duntik.lg.oneword.ipk` со своим хабом
на телевизоре, ставится через webOS Dev Manager или `ares-install`.

### Телефоны

Нажмите **Играть** и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть в той же
сети Wi-Fi, что и телевизор. Ничего ставить не нужно: страница для телефона приходит с самого телевизора, интернет не
нужен. Телефон, который заблокировался или перезагрузил страницу, получает свой ход (или своё голосование) обратно.

**Ведущий:** любой игрок может нажать «Стать ведущим» в комнате ожидания: он меняет правила и начинает игру с телефона,
может сделать следующий ход последним или закончить историю сразу, может пропустить чтение. Он тоже пишет.

**Пульт:** «Начать», правила партии, жанры и ведущий — кнопки в комнате ожидания; **Начать сейчас** пропускает
вступление, **Пропустить ход** (телевизор допишет своё слово), **+15 с** и **Последний ход** — пока пишут; **Дальше** и
**Читать заново** — во время чтения, **Показать** / **Дальше** — в голосованиях; «Назад» — пауза и меню (+30 с,
правила, исключить игрока, закончить историю); Play/Pause — пауза (таймер стоит, телефоны ждут).

**Телевизор не засыпает, пока вы играете:** ответы и кнопки на телефонах отодвигают заставку на 10 минут. Если 10 минут
ничего не происходит, заставка включается как обычно.

### Языки

Английский и русский, у каждого свои начала, тайные слова и голос. Первый запуск — на английском; переключается кнопкой
**Language** на главном экране или в настройках. Телевизор запоминает выбор, телефоны следуют за ним.

### Свои начала историй

Каждый жанр — один файл в `src/genres/` (`fairy.js` … `kids.js`), на обоих языках:

```js
OneWord.addGenre('ru', 'fairy', 'Сказка', {
  color: '#e0a83e', kids: true, icon: 'castle',        // цвет на экране, годится детям, значок (castle glass ghost
                                                        // rocket tree heart spiral bear, иначе книга)
  starters: [
    'Жил-был в одном королевстве старый король, и было у него',   // не заканчивайте фразу — её продолжит первый игрок
    'Давным-давно, когда звери ещё умели говорить,'
  ],
  words: ['пингвин', 'избушка', 'Дед Мороз']           // тайные слова под жанр (можно из двух слов)
});
```

Новому жанру нужен только новый id (он сам появится в списке жанров для своего языка); новому файлу — строка
`<script>` в `src/index.html`. Общие тайные слова для всех жанров — в `src/genres/words.js`
(`OneWord.addWords(lang, [...])`). `node tests/test_engine.js` проверяет формат, количество, повторы, что каждое начало
оставлено открытым и что в нём нет ничего, что отсеет семейный фильтр.

### Сборка

Команды — в разделе «Build from source» выше. Тесты: `sh oneword/tests/run_all.sh`. Хранение историй на хабе —
`party/tests/story_test.py`. Заметки о правилах — `oneword/NOTES.md`.

### Авторство и лицензия

Все начала историй, тайные слова, тексты и картинки сделаны для этой игры (CSS и встроенный SVG), звуки синтезируются,
голос — собственный синтез речи телевизора. QR-коды — qrcode-generator (MIT, © Kazuhiko Arase) внутри `party/party.js`.
Код — MIT, см. [LICENSE](../LICENSE).
