# How Well Do You Know Me

A cosy party game about each other for Samsung Smart TVs (Tizen) and LG TVs (webOS), for two to eight players. The TV
asks a question about one of you — «Your favourite food?», «What are you most afraid of?», «What would you take to a
desert island?» — the hero of the round answers in secret on their phone, and everyone else guesses what the hero
answered. Then the cards flip on the TV like polaroids on a table: the hero's answer first, then every guess, and the
right ones glow and scatter hearts. For couples there is a mode where you both answer and guess each other, with a
compatibility score at the end.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- Two to eight players, one phone each. Press **Play**, scan the QR code on the TV and type your name. Anyone else
  can watch from a phone, send reactions to the screen and ask to join from the next question.
- **Party** (the main mode): everyone takes a turn as the hero. The hero's phone says «You're the hero of the round»
  and asks the question about them; the others' phones ask «What will Anna answer?». Type an answer, or pick one of the
  question's options (or «✎ My own answer»). The TV shows only who is done (✓). When everyone has answered, the cards
  flip. A right guess is **2 points**. A game is 1, 2 or 3 laps (everyone is the hero once per lap).
- **What counts:** case, quotes and punctuation, endings and little words never matter («the sea» = «Sea», «pizzas» =
  «Pizza», «на море» = «море»); a typo or two is forgiven (you can switch that off); built-in synonyms («mum» = «mom»,
  «film» = «movie», «Father Christmas» = «Santa», «5» = «five»). A **close** answer («pizza» for «pineapple pizza») is
  marked ≈ on the TV and the hero decides on their phone — **≈ Accept**. The hero may accept any other guess too.
- **Modes** (Game rules):
  - **Party** — above.
  - **Couple** — exactly two. Every question you both answer about yourselves *and* guess the other's answer (step 1
    of 2, step 2 of 2). A right guess is a point; the one the question is about accepts a close guess. The same answer
    about yourselves is «same taste ♥». At the end: your **compatibility** in per cent and a verdict, from «Strangers
    on a train» to «Mind readers».
  - **Who said it?** — three players or more. Everyone answers about themselves, anonymously. The TV shows the answers
    on postcards A, B, C… without names, and everyone guesses on the phone who wrote which (not their own). Each right
    author is 2 points; then the postcards turn over their authors.
  - **Scale** — the hero puts themselves on a slider from 1 to 10 («How much do you love horror films?»: not at all →
    love them), the others guess the number: exact 3 points, one off 2, two off 1. The TV shows a wooden ruler with the
    hero's heart and everyone's pins.
- **Questions:** 478 in each language in 12 topics — for couples (only in the Couple mode unless you choose it), for
  friends, family and kids, childhood, food and tastes, travel, dreams, «What if…», films and music, work and study,
  funny ones and the **New Year** set; 76 of them are 1–10 scale questions. Everything is family-friendly; the
  **Grown-ups only** switch adds 18 deeper questions for couples and grown-up company (about dreams, fears and
  confessions — nothing rude). Choose topics (Settings → Question categories, or **Topics** in the lobby) and the
  depth: light, medium, deep or any. The TV remembers which questions it has asked and doesn't repeat them until they
  run out (Settings → Forget asked questions).
- Game rules: mode, laps / questions / rounds, 30–90 s or no timer, the depth, grown-ups only, topics, typos,
  **a player on the remote** (types on the TV's on-screen keyboard with the letters shown as dots, or picks an option,
  a number or a name).
- The end: who knows everyone best, the awards — **Knows … best** (the most right guesses about one player), **Mystery
  of the evening** (the one the others guessed least), **An open book**, **Scale sniper** — the points, how often each
  player guessed and was guessed, and the evening's score. **Play again** from the remote or the phones.
- **Privacy:** the answers live only in the memory of the TV and the hub while you play. The TV saves the evening so it
  survives a restart, but never the answers (a restart in the middle of a question asks it again); when you go to the
  menu the room is closed and the hub forgets it. The TV keeps only the ids of the questions it asked and a count of
  games — no names, no answers. Nothing is sent anywhere else.

## Screenshots

| | |
|---|---|
| ![A reveal: a match and a close answer](docs/screenshots/02-reveal-en.png) | ![The hero accepted the close answer](docs/screenshots/06-accepted-en.png) |
| ![The couple: both answer, both guess](docs/screenshots/07-pair-en.png) | ![The couple's compatibility](docs/screenshots/08-pair-final-en.png) |
| ![Who said it? The anonymous postcards](docs/screenshots/09-who-en.png) | ![The authors revealed](docs/screenshots/10-who-reveal-en.png) |
| ![The scale](docs/screenshots/11-scale-en.png) | ![Results and awards](docs/screenshots/12-final-en.png) |
| ![Answering, in Russian](docs/screenshots/13-input-ru.png) | ![A reveal, in Russian](docs/screenshots/14-reveal-ru.png) |
| ![The lobby](docs/screenshots/05-lobby-en.png) | ![The remote player's keyboard](docs/screenshots/19-remote-en.png) |
| ![Topics](docs/screenshots/18-cats-en.png) | ![Home, in Russian](docs/screenshots/04-home-ru.png) |

<img src="docs/screenshots/03-phone-accept-en.png" width="200" alt="The hero accepts a close answer"> <img src="docs/screenshots/15-phone-hero-ru.png" width="200" alt="The hero's question on the phone, in Russian"> <img src="docs/screenshots/17-phone-pair-en.png" width="200" alt="The couple's step 2"> <img src="docs/screenshots/16-phone-scale-en.png" width="200" alt="The 1–10 slider"> <img src="docs/screenshots/20-phone-options-ru.png" width="200" alt="Options on the phone, in Russian">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Build `KnowMeWell.tpk` (see below), or take it from a release once there is one.
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install KnowMeWell.tpk --tv <TV IP>
   ```
3. Open **How Well Do You Know Me** from the TV's app list.

`KnowMeWell.wgt` is the plain web app. It plays the same, but phones then need a Party Hub (`party/server.py`) running
on a computer in your home network.

LG webOS: `com.duntik.lg.knowme.ipk` carries its own hub service on the TV; install it with webOS Dev Manager or
`ares-install`.

## Phones

Press **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be on
the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. A phone that locks or reloads gets its screen back; typing is never interrupted when the others answer, and
every phone's countdown ends with the TV's.

**The host:** any player can press «Become the host» in the lobby; the host changes the game rules and starts the game
from the phone and presses **Next** after a reveal. The host plays too. With no host, **Next** is decided by a majority
of the phones (or the remote).

**The remote:** Start, the game rules, the topics and the host are buttons in the lobby; **Start now** skips the intro,
**Reveal now** and **+15 s** while answering; after a reveal **Next** and **Accept…** (for a hero without a phone);
Back pauses and opens the menu (+30 s, rules, remove a player, end the game); Play/Pause pauses (the timer stops, the
phones wait).

**The TV stays awake while you play:** answers and button presses on the phones keep the TV's screensaver away for the
next 10 minutes. When nobody has done anything for 10 minutes, the screensaver comes as usual.

## Languages

English and Russian, each with its own questions and synonyms. The game starts in English; switch with the
**Language** button on the home screen or in Settings. The TV remembers the choice; the phones follow it.

## Your own questions

Questions live in `src/questions/`, one file per topic with both languages:

```js
Knowme.addQuestions('en', 'food', 'Food and tastes', [
  '1 What is your favourite dessert? | Cake; Ice cream; Cheesecake',   // options after « | », separated by «;»
  '2 Which dish would you never eat?',                                   // 1 light, 2 medium, 3 deep
  '1~ How much do you like spicy food? | not a drop; bring the fire',    // ~ a 1–10 scale: the two ends after « | »
  '3+ What is hardest for you to say out loud?'                          // + only with «Grown-ups only»
], { icon: '☕' });                                                       // { set: 'ny' } the New Year set, 'couple' the couples'
```

Ask in the second person («you»): the TV puts the hero's name in front («Anna, what is your favourite dessert?»). At
most 6 options. A question's id is its topic and a hash of its text, so the no-repeat memory survives new lines. A new
topic needs only a new id; a new file needs a `<script>` line in `src/index.html`. Synonyms are in
`src/questions/synonyms.js`: `Knowme.addSynonyms('en', ['mum mom mother', …])`, one group per string, a phrase written
with `_` (`father_christmas`). `node tests/test_engine.js` checks the format, the counts and duplicates.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py knowme                                  # knowme/dist/KnowMeWell.wgt
python3 tools/build_shell.py knowme                          # build/shell/knowme/ (C# project, port 8823)
dotnet build build/shell/knowme/TvShell.csproj -c Release    # the .tpk
python3 lg/build.py knowme                                   # lg/dist/com.duntik.lg.knowme.ipk
```

Tests: `sh knowme/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; `npm install` in
`knowme/tests` once; `KNOWME_HUB=cs` runs the phone tests against the C# hub, `KNOWME_HUB=lg` against the LG service
hub); frame times on a throttled CPU: `python3 knowme/tests/perf.py low --gfx low`. Notes on the rules, the matching
and the privacy: `knowme/NOTES.md`.

## Content and credits

- Every question, text and picture was made for this game (CSS and inline SVG); the sounds are synthesised.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

---

## Русский

# Насколько ты меня знаешь

Уютная игра для своих на телевизорах Samsung (Tizen) и LG (webOS), от двух до восьми игроков. Телевизор задаёт вопрос
об одном из вас — «Любимое блюдо?», «Чего ты боишься больше всего?», «Что возьмёшь на необитаемый остров?», — герой
раунда тайно отвечает на телефоне, а остальные угадывают, что он ответил. Потом карточки переворачиваются на экране,
как полароиды на столе: сначала ответ героя, потом догадки, и верные светятся и рассыпают сердечки. Для пар есть
режим, где вы оба отвечаете и угадываете друг друга, а в конце — совместимость в процентах.

### Как играть

- От двух до восьми игроков, у каждого телефон. Нажмите **Играть**, отсканируйте QR-код и впишите имя. Остальные могут
  смотреть с телефона, отправлять реакции на экран и попроситься в игру со следующего вопроса.
- **Компания** (основной режим): каждый по очереди становится героем. На телефоне героя — «Ты герой раунда» и вопрос о
  нём, у остальных — «Что ответит Аня?». Ответ пишут или выбирают из вариантов вопроса (или «✎ Свой ответ»). Телевизор
  показывает только, кто готов (✓). Когда ответили все, карточки переворачиваются. Угадал — **2 очка**. Партия — 1,
  2 или 3 круга (за круг каждый один раз герой).
- **Что засчитывается:** регистр, кавычки и знаки, окончания и мелкие слова не важны («на море» = «Море», «пиццу» =
  «Пицца»); одна-две опечатки прощаются (можно выключить); встроенные синонимы («кот» = «кошка», «кино» = «фильм»,
  «Дед Мороз» = «Санта», «5» = «пять»). **Близкий** ответ («пицца» на «пицца с ананасами») помечен ≈ на экране, и
  решает герой на своём телефоне — **≈ Засчитать**. Засчитать можно и любую другую догадку.
- **Режимы** (правила партии):
  - **Компания** — выше.
  - **Пара** — ровно двое. На каждый вопрос вы оба отвечаете о себе *и* угадываете ответ другого (шаг 1 из 2, шаг 2
    из 2). Угадал — очко; близкую догадку засчитывает тот, о ком вопрос. Одинаковый ответ о себе — «вкусы совпали ♥».
    В конце — **совместимость** в процентах и вердикт, от «Незнакомцы в поезде» до «Читаете мысли».
  - **Кто это сказал?** — от трёх игроков. Все отвечают о себе анонимно. Телевизор показывает ответы на открытках A, Б,
    В… без имён, и каждый на телефоне угадывает, кто что написал (кроме своего). Каждый угаданный автор — 2 очка; потом
    открытки показывают авторов.
  - **Шкала** — герой ставит себя на шкалу от 1 до 10 («Насколько ты любишь ужастики?»: совсем нет → обожаю),
    остальные угадывают число: точно — 3 очка, на 1 мимо — 2, на 2 мимо — 1. На экране — деревянная линейка с сердцем
    героя и метками игроков.
- **Вопросы:** 478 на каждом языке в 12 темах — для пары (только в режиме «Пара», если не выбрать тему вручную), для
  друзей, для семьи и детей, о детстве, еда и вкусы, путешествия, мечты, «Если бы…», фильмы и музыка, работа и учёба,
  смешные и **новогодние**; 76 из них — шкала 1–10. Всё подходит для всей семьи; переключатель **Только для
  взрослых** добавляет 18 вопросов поглубже для пар и взрослых компаний (о мечтах, страхах, признаниях — без пошлости).
  Темы выбираются в Настройках (Категории вопросов) или кнопкой **Темы** в комнате ожидания, глубина — лёгкие,
  обычные, глубокие или любые. Телевизор помнит заданные вопросы и не повторяет их, пока не закончатся (Настройки →
  Забыть заданные вопросы).
- Правила партии: режим, круги / вопросы / раунды, 30–90 с или без таймера, глубина, только для взрослых, темы,
  опечатки, **игрок с пульта** (пишет на экранной клавиатуре телевизора, буквы скрыты точками, или выбирает вариант,
  число или имя).
- В конце — кто лучше всех знает компанию, награды — **Лучше всех знает …** (больше всего верных догадок об одном
  игроке), **Загадка вечера** (кого угадывали реже всех), **Открытая книга**, **Снайпер шкалы**, — очки, как часто
  игрок угадывал и как часто угадывали его, и счёт за вечер. **Ещё партия** — с пульта или с телефонов.
- **Приватность:** ответы живут только в памяти телевизора и хаба, пока идёт игра. Телевизор сохраняет вечер на случай
  перезапуска, но не ответы (после перезапуска посреди вопроса он задаётся заново); при выходе в меню комната
  закрывается, и хаб её забывает. Телевизор хранит только номера заданных вопросов и счёт партий — без имён и ответов.
  Никуда больше ничего не отправляется.

### Установка

Нужен телевизор Samsung в режиме разработчика (Приложения → набрать `12345` → Developer Mode ON, указать IP
компьютера, с которого ставите, перезагрузить телевизор).

1. Соберите `KnowMeWell.tpk` (ниже) или возьмите его из выпуска, когда он появится.
2. Установите через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или командой
   `apps2samsung-cli install KnowMeWell.tpk --tv <IP телевизора>`.
3. Откройте **Насколько ты меня знаешь** в списке приложений.

`KnowMeWell.wgt` — просто веб-приложение: играется так же, но телефонам нужен Party Hub (`party/server.py`) на
компьютере в домашней сети. LG webOS: `com.duntik.lg.knowme.ipk` со своим хабом на телевизоре, ставится через webOS
Dev Manager или `ares-install`.

### Телефоны

Нажмите **Играть** и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть в той
же сети Wi-Fi, что и телевизор. Ничего ставить не нужно: страница для телефона приходит с самого телевизора, интернет
не нужен. Телефон, который заблокировался или перезагрузил страницу, получает свой экран обратно; набор текста не
сбивается, когда отвечают другие, а отсчёт на каждом телефоне заканчивается вместе с телевизором.

**Ведущий:** любой игрок может нажать «Стать ведущим» в комнате ожидания: он меняет правила и начинает игру с
телефона, жмёт **Дальше** после вскрытия. Он тоже играет. Без ведущего **Дальше** решает большинство телефонов (или
пульт).

**Пульт:** «Начать», правила партии, темы и ведущий — кнопки в комнате ожидания; **Начать сейчас** пропускает
заставку, **Открыть ответы** и **+15 с** — пока отвечают; после вскрытия **Дальше** и **Засчитать…** (за героя без
телефона); «Назад» — пауза и меню (+30 с, правила, исключить игрока, закончить партию); Play/Pause — пауза (таймер
стоит, телефоны ждут).

**Телевизор не засыпает, пока вы играете:** ответы и кнопки на телефонах отодвигают заставку на 10 минут. Если 10 минут
ничего не происходит, заставка включается как обычно.

### Языки

Английский и русский, у каждого свои вопросы и синонимы. Первый запуск — на английском; переключается кнопкой
**Language** на главном экране или в настройках. Телевизор запоминает выбор, телефоны следуют за ним.

### Свои вопросы

Вопросы лежат в `src/questions/`, по файлу на тему, оба языка в одном файле:

```js
Knowme.addQuestions('ru', 'food', 'Еда и вкусы', [
  '1 Какой твой любимый десерт? | Торт; Мороженое; Чизкейк',        // варианты после « | », через «;»
  '2 Какое блюдо ты ни за что не будешь есть?',                     // 1 лёгкий, 2 обычный, 3 глубокий
  '1~ Насколько ты любишь острое? | ни капли; огонь!',               // ~ шкала 1–10: два края после « | »
  '3+ Что тебе труднее всего сказать вслух?'                        // + только с «Только для взрослых»
], { icon: '☕' });                                                  // { set: 'ny' } новогодний набор, 'couple' — для пары
```

Спрашивайте на «ты»: телевизор ставит имя героя впереди («Аня, какой твой любимый десерт?»). Вариантов — не больше 6.
Номер вопроса — тема и хеш текста, поэтому память о заданных вопросах не сбивается от новых строк. Новой теме нужен
только новый id; новому файлу — строка `<script>` в `src/index.html`. Синонимы — в `src/questions/synonyms.js`:
`Knowme.addSynonyms('ru', ['кот кошка котик', …])`, одна группа на строку, фраза через `_` (`дед_мороз`).
`node tests/test_engine.js` проверяет формат, количество и повторы.

### Сборка

Команды — в разделе «Build from source» выше. Тесты: `sh knowme/tests/run_all.sh`. Заметки о правилах, сравнении
ответов и приватности — `knowme/NOTES.md`.

### Авторство и лицензия

Все вопросы, тексты и картинки сделаны для этой игры (CSS и встроенный SVG), звуки синтезируются. QR-коды —
qrcode-generator (MIT, © Kazuhiko Arase) внутри `party/party.js`. Код — MIT, см. [LICENSE](../LICENSE).
