# Think Alike

A word party game for Samsung Smart TVs (Tizen) and LG TVs (webOS), for two to eight players. The TV shows a prompt —
«Something red», «A fruit», «Salt and …» — and everyone secretly types one word on their phone. Then the cards flip
one by one and the equal answers fly together and glow: whoever thinks like everyone else scores. Two players make a
great pair.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- Two to eight players, one phone each. Press **Play**, scan the QR code on the TV and type your name. Anyone else
  can watch from a phone and send reactions to the screen, and can ask to join from the next round.
- Each round: the prompt appears, the phones get a big field for one word and the timer; the TV only shows who has
  answered (✓). You see your own word and can change it until time is up. When everyone has answered, the cards
  flip, the same answers cluster together, the points pop up.
- **What counts as the same:** case, quotes and punctuation, spaces and hyphens, ё/е and simple endings never matter
  («apple» = «Apples», «Нью-Йорк» = «нью йорк», «яблоко» = «яблоки»); one typo in a word of 4–7 letters and two in a
  longer one are forgiven (first letter the same); a built-in synonyms list («mum» = «mom», «томат» = «помидор»).
  For the rest you decide: after the reveal any player can press **My word means the same as…** and the others vote
  **Count them as the same?**; the TV suggests look-alike words itself («rain» and «raindrop»). With a host, the host
  decides; on the remote, **Merge…** and the **The same / Different** buttons.
- **Modes** (Game rules):
  - **In sync** — the most popular answer gives 3 points to each player who wrote it, a tie for the top 2 each, any
    other group of matching answers 1. Everyone the same is a **Perfect sync**, +2 each. Three scoring rounds in a row
    and more: +1.
  - **Pair** — two players together: match 3 times in 6 rounds, 5 in 10 or 7 in 14. The TV shows your
    **compatibility** (the share of rounds you matched).
  - **Chain** — scored like In sync, but the next prompt is built from the word you matched on: «Snow» →
    «Snow and …» → «First thing you think of: Winter»… A round with no match breaks the chain.
  - **Meet in the middle** — no match: the TV shows how close the answers were (by their letters) and you try again
    with a word *between* your answers. Up to 4 tries, 4/3/2/1 points; with three players or more half of you must
    match.
- **Prompts:** 358 per language in 14 topics — food, home, nature, places, people, films and books, sport, colours and
  qualities, pairs («Salt and …»), childhood and school, tech, tales and superheroes, feelings, and the **New Year**
  set. Switch topics on and off (Settings → Prompt categories, or **Topics** in the lobby), choose a difficulty (easy /
  medium / hard / any). Adding your own is easy — see below.
- Game rules: mode, rounds (5–15) or the pair goal, 20–90 s or no timer, difficulty, topics, typos and synonyms on or
  off, **a player on the remote** (types on the TV's on-screen keyboard; the letters are shown as dots).
- The end: the winner, the points, the rounds each player matched, the best streak and the evening's score.
  **Play again** from the remote or the phones.

## Screenshots

| | |
|---|---|
| ![A reveal: a typo forgiven](docs/screenshots/02-play-en.png) | ![Perfect sync](docs/screenshots/07-perfect-en.png) |
| ![Answering](docs/screenshots/06-input-en.png) | ![The TV suggests a merge](docs/screenshots/08-merge-en.png) |
| ![The pair mode](docs/screenshots/10-pair-en.png) | ![A chain](docs/screenshots/12-chain-en.png) |
| ![Meet in the middle, in Russian](docs/screenshots/13-hint-ru.png) | ![The remote player's keyboard](docs/screenshots/11-keyboard-en.png) |
| ![The lobby](docs/screenshots/05-lobby-en.png) | ![Results](docs/screenshots/09-final-en.png) |
| ![Topics](docs/screenshots/15-cats-en.png) | ![A reveal, in Russian](docs/screenshots/14-reveal-ru.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="The word field on the phone"> <img src="docs/screenshots/16-phone-vote-en.png" width="270" alt="A merge vote on the phone"> <img src="docs/screenshots/17-phone-result-ru.png" width="270" alt="A round's result on the phone, in Russian">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Build `ThinkAlike.tpk` (see below), or take it from a release once there is one.
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install ThinkAlike.tpk --tv <TV IP>
   ```
3. Open **Think Alike** from the TV's app list.

`ThinkAlike.wgt` is the plain web app. It plays the same, but phones then need a Party Hub (`party/server.py`)
running on a computer in your home network.

LG webOS: `com.duntik.lg.sync.ipk` carries its own hub service on the TV; install it with webOS Dev Manager or
`ares-install`.

## Phones

Press **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be
on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. A phone that locks or reloads gets its field (or its result) back.

**The host:** any player can press «Become the host» in the lobby; the host changes the game rules and starts the
game from the phone, presses **Next** after a reveal and settles disputed matches alone. The host plays too. With no
host, **Next** is decided by a majority of the phones (or the remote) and merges by a vote of the other players
(half of them, rounded up).

**The remote:** Start, the game rules, the topics and the host are buttons in the lobby; **Start now** skips the
intro, **Reveal now** and **+15 s** while answering; after a reveal **Next**, **Merge…** and **The same /
Different** for a suggestion; Back pauses and opens the menu (+30 s, rules, remove a player, end the game);
Play/Pause pauses (the timer stops, the phones wait).

**The TV stays awake while you play:** answers and button presses on the phones keep the TV's screensaver away for
the next 10 minutes. When nobody has done anything for 10 minutes, the screensaver comes as usual.

## Languages

English and Russian, each with its own prompts and synonyms. The game starts in English; switch with the
**Language** button on the home screen or in Settings. The TV remembers the choice; the phones follow it.

## Your own prompts

Prompts live in `src/prompts/` (`ru-1.js` … `en-newyear.js`), one call per topic:

```js
Sync.addPrompts('en', 'food', 'Food and drink', [
  '1 A fruit',                  // 1 easy, 2 medium, 3 hard
  '2 Something in the fridge',
  '1 Salt and …'                // ends with … (or ...): a pair — complete it in one word
], '');                         // the last argument: 'ny' for the New Year set, else leave it out
```

A new topic needs only a new id (it appears in the topic list by itself); a new file needs a `<script>` line in
`src/index.html`. Synonyms are in `src/prompts/synonyms.js`: `Sync.addSynonyms('en', ['mum mom mother', …])`, one
group per string, a phrase written with `_` (`santa_claus`). `node tests/test_engine.js` checks the format, the
counts and duplicates.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py sync                                  # sync/dist/ThinkAlike.wgt
python3 tools/build_shell.py sync                          # build/shell/sync/ (C# project)
dotnet build build/shell/sync/TvShell.csproj -c Release    # the .tpk
python3 lg/build.py sync                                   # lg/dist/com.duntik.lg.sync.ipk
```

Tests: `sh sync/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; `npm install` in
`sync/tests` once; `SYNC_HUB=cs` runs the phone tests against the C# hub, `SYNC_HUB=lg` against the LG service hub).
Notes on the rules and the matching: `sync/NOTES.md`.

## Content and credits

- Every prompt, text and picture was made for this game (CSS and inline SVG); the sounds are synthesised.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

---

## Русский

# Ассоциации-синхрон

Словесная игра для компании на телевизорах Samsung (Tizen) и LG (webOS), от двух до восьми игроков. Телевизор
показывает вопрос — «Что бывает красным?», «Фрукт», «Кошка и …», — и каждый тайно пишет на телефоне одно слово.
Потом карточки переворачиваются по одной, а одинаковые ответы слетаются вместе и светятся: очки получает тот, кто
думает как все. Вдвоём тоже отлично — есть режим «Пара».

### Как играть

- От двух до восьми игроков, у каждого телефон. Нажмите **Играть**, отсканируйте QR-код и впишите имя. Остальные могут
  смотреть с телефона, отправлять реакции на экран и попроситься в игру со следующего раунда.
- Раунд: появляется вопрос, на телефонах — большое поле для одного слова и таймер; телевизор показывает только, кто уже
  ответил (✓). Своё слово видно на телефоне, его можно изменить, пока не вышло время. Когда ответили все, карточки
  переворачиваются, одинаковые ответы собираются вместе, всплывают очки.
- **Что считается одинаковым:** регистр, кавычки и знаки, пробелы и дефисы, ё/е и простые окончания не важны
  («яблоко» = «Яблоки», «Нью-Йорк» = «нью йорк»); прощается одна опечатка в слове из 4–7 букв и две в длинном (если
  первая буква та же); встроенный список синонимов («томат» = «помидор», «Дед Мороз» = «Санта»). Остальное решаете
  вы: после вскрытия любой игрок может нажать **Моё слово — то же, что…**, и остальные голосуют **Считать
  одинаковыми?**; похожие слова («дождь» и «дождик») телевизор предлагает сам. С ведущим решает ведущий, с пульта —
  **Объединить…** и кнопки **Одинаковые / Разные**.
- **Режимы** (правила партии):
  - **Синхрон** — самый популярный ответ: по 3 очка каждому, кто его написал; ничья за первое место — по 2; любая
    другая группа совпавших — по 1. Все написали одно и то же — **Полный синхрон**, ещё +2. Три раунда с очками подряд
    и больше — +1.
  - **Пара** — двое вместе: совпасть 3 раза за 6 раундов, 5 за 10 или 7 за 14. Телевизор считает вашу
    **совместимость** (долю раундов, где вы написали одно и то же).
  - **Цепочка** — очки как в «Синхроне», но следующий вопрос строится из слова, на котором совпали: «Снег» →
    «Снег и …» → «Зима — первая ассоциация»… Раунд без совпадений рвёт цепочку.
  - **С подсказкой** — не совпали: телевизор показывает, насколько близки были ответы (по буквам), и вы пробуете снова —
    теперь нужно слово «между» вашими ответами. До 4 попыток, очки 4/3/2/1; с тремя и больше игроками совпасть должна
    половина.
- **Вопросы:** 358 на каждом языке в 14 темах — еда, дом, природа, города и страны, люди и профессии, кино и книги,
  спорт, цвета и свойства, пары («Кошка и …»), детство и школа, техника, сказки и супергерои, чувства и **новогодний
  набор**. Темы включаются и выключаются (Настройки → Категории вопросов или **Темы** в комнате ожидания), есть
  сложность (лёгкая / средняя / сложная / любая). Свои вопросы добавить просто — см. ниже.
- Правила партии: режим, раунды (5–15) или цель пары, 20–90 с или без таймера, сложность, темы, опечатки и синонимы
  вкл/выкл, **игрок с пульта** (пишет на экранной клавиатуре телевизора, буквы скрыты точками).
- В конце — победитель, очки, в скольких раундах игрок совпал, лучшая серия и счёт за вечер. **Ещё партия** — с пульта
  или с телефонов.

### Установка

Нужен телевизор Samsung в режиме разработчика (Приложения → набрать `12345` → Developer Mode ON, указать IP
компьютера, с которого ставите, перезагрузить телевизор).

1. Соберите `ThinkAlike.tpk` (ниже) или возьмите его из выпуска, когда он появится.
2. Установите через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или командой
   `apps2samsung-cli install ThinkAlike.tpk --tv <IP телевизора>`.
3. Откройте **Ассоциации-синхрон** в списке приложений.

`ThinkAlike.wgt` — просто веб-приложение: играется так же, но телефонам нужен Party Hub (`party/server.py`) на
компьютере в домашней сети. LG webOS: `com.duntik.lg.sync.ipk` со своим хабом на телевизоре, ставится через webOS Dev
Manager или `ares-install`.

### Телефоны

Нажмите **Играть** и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть в той
же сети Wi-Fi, что и телевизор. Ничего ставить не нужно: страница для телефона приходит с самого телевизора, интернет
не нужен. Телефон, который заблокировался или перезагрузил страницу, получает своё поле (или свой результат) обратно.

**Ведущий:** любой игрок может нажать «Стать ведущим» в комнате ожидания: он меняет правила и начинает игру с
телефона, жмёт **Дальше** после вскрытия и один решает спорные совпадения. Он тоже играет. Без ведущего **Дальше**
решает большинство телефонов (или пульт), а объединение ответов — голосование остальных игроков (половина, с
округлением вверх).

**Пульт:** «Начать», правила партии, темы и ведущий — кнопки в комнате ожидания; **Начать сейчас** пропускает заставку
раунда, **Открыть ответы** и **+15 с** — пока пишут; после вскрытия **Дальше**, **Объединить…** и **Одинаковые /
Разные** для подсказки телевизора; «Назад» — пауза и меню (+30 с, правила, исключить игрока, закончить партию);
Play/Pause — пауза (таймер стоит, телефоны ждут).

**Телевизор не засыпает, пока вы играете:** ответы и кнопки на телефонах отодвигают заставку на 10 минут. Если 10 минут
ничего не происходит, заставка включается как обычно.

### Языки

Английский и русский, у каждого свои вопросы и синонимы. Первый запуск — на английском; переключается кнопкой
**Language** на главном экране или в настройках. Телевизор запоминает выбор, телефоны следуют за ним.

### Свои вопросы

Вопросы лежат в `src/prompts/` (`ru-1.js` … `en-newyear.js`), по одному вызову на тему:

```js
Sync.addPrompts('ru', 'food', 'Еда и напитки', [
  '1 Фрукт',                    // 1 лёгкий, 2 средний, 3 сложный
  '2 Вещь в холодильнике',
  '1 Кошка и …'                 // «…» (или ...) в конце — пара: закончить одним словом
], '');                         // последний аргумент: 'ny' — новогодний набор, иначе можно не писать
```

Новой теме нужен только новый id (она сама появится в списке тем); новому файлу — строка `<script>` в
`src/index.html`. Синонимы — в `src/prompts/synonyms.js`: `Sync.addSynonyms('ru', ['томат помидор', …])`, одна группа
на строку, фраза через `_` (`дед_мороз`). `node tests/test_engine.js` проверяет формат, количество и повторы.

### Сборка

Команды — в разделе «Build from source» выше. Тесты: `sh sync/tests/run_all.sh`. Заметки о правилах и сравнении
ответов — `sync/NOTES.md`.

### Авторство и лицензия

Все вопросы, тексты и картинки сделаны для этой игры (CSS и встроенный SVG), звуки синтезируются. QR-коды —
qrcode-generator (MIT, © Kazuhiko Arase) внутри `party/party.js`. Код — MIT, см. [LICENSE](../LICENSE).
