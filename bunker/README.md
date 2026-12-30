# Bunker

The discussion game Bunker for Samsung Smart TVs (Tizen), with two more worlds: Polis (an ancient Greek city and
Plato's five regimes) and Office (company layoffs). Every player gets a secret character on their phone; the TV is
the host, reveals the bunker and the threats, keeps time and counts the votes.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- 4 to 16 players, one phone each. Choose a mode, scan the QR code on the TV and type your name. Anyone who only
  wants to watch presses «I only want to watch» on the phone.
- A catastrophe is announced. The bunker has room for exactly half of you. Each phone holds a hand of cards:
  profession (with years of experience), biology, health, hobby, phobia, character, luggage, two facts and two
  special cards. Swipe through them; nobody else sees them.
- Five rounds. Each round the TV reveals a bunker card (a room that changes food, water, power, air, medicine,
  morale or defence) and, early on, a threat you can prepare for. Between rounds there are events; some are
  dilemmas the phones vote on.
- Every player in the game reveals one card from the phone (round 1: the profession) and has 30–60 seconds to argue
  why the bunker needs them. Then a discussion and a secret vote on the phones. A tie means short defence speeches
  and a revote; a second tie is settled by lot. The vote table (shown in «How to play») makes sure exactly half are
  left after round 5 — votes go to the later rounds.
- Special cards are played from the phone when the card allows: swap a card with someone, peek at a hidden card,
  expose a card, double vote, shield, immunity, veto, recount, «I changed my mind», sacrifice, add or remove a place,
  and more.
- Exiles keep playing: they vote, argue, place secret bets and, with «Outside» on, form their own team that storms
  the bunker or builds a camp in the finale.
- The finale: every survivor's cards are revealed, their perks change the supplies, then for each threat everyone
  (exiles too) gives each survivor a thumbs up or down on the phone. The card-based score and this court decide the
  threat. Then the epilogue: what happened after 3, 6, 9 and 12 months, the verdict, the traitor, secret goals,
  bets and badges.
- Modes: **Survival story** (the threats decide), **Rescue** (just get in) and **Rebirth** (a couple who can have
  children must be inside). Add-ons, each a switch in the game settings: special cards, events, the traitor,
  outside, secret goals, skipping a vote by majority, the survivors' court, 1–4 threats, a human host, family 12+
  or adult 18+ cards.

### Polis

The city can feed only half its citizens; the rest are ostracised beyond the gates — names are scratched on pottery
shards that fall into an urn on the TV. Citizens have an occupation, biology, health, property, a soul and two facts.
A regime card sets the rules: **aristocracy** (an open wise soul's vote counts double, a philosopher breaks ties),
**timocracy** (courage counts double, ties are a duel of speeches), **oligarchy** (a vote weighs as much as the open
property; the poorer one goes in a tie), **democracy** (one citizen, one vote, ties by the kleroterion), **tyranny**
(the tyrant issues one decree a round — veto, exile without a vote, or a pardon — while the others can join a secret
plot on their phones). Corrupt souls drag the city down Plato's cycle; a philosopher-king can bring it back. The
finale ends with the chronicle of the polis after 1, 5 and 10 years and a generation later.

### Office

The company is cutting half its staff. Employees have a job title, health, a hobby, a skeleton in the closet, an
office habit, a desk drawer and two facts; the company panel tracks budget, deadlines, morale, coffee, reputation,
servers and health. The finale is a performance review and a quarterly report.

### Human host

With «Human host» on, one person chosen in the lobby runs the game from their phone instead of playing: «Next»,
pause, +30 s, opening the vote, picking the event (or writing their own, shown on the TV) and confirming or
overruling each verdict in the finale. Without a host the TV runs everything.

## Screenshots

| | |
|---|---|
| ![A turn: the revealed card and the timer](docs/screenshots/02-play-en.png) | ![The lobby](docs/screenshots/06-lobby-en.png) |
| ![Polis](docs/screenshots/05-polis-en.png) | ![Home screen in Russian](docs/screenshots/04-home-ru.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="The hand of cards on a phone">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Download `Bunker.tpk` from the latest [release](https://github.com/duntik/tizen_game_bunker/releases/latest).
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install Bunker.tpk --tv <TV IP>
   ```
3. Open **Bunker** from the TV's app list.

`Bunker.wgt` in the same release is the plain web app. It plays the same, but phones then need a Party Hub
(`party/server.py`) running on a computer in your home network.

## Phones

Choose a mode on the TV and scan the QR code, or open the address under it and type the room code. Phones must be on
the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. A phone that locks or reloads gets its hand back; someone who joins mid-game watches as a spectator:
reactions that float across the TV, secret bets and a favourite each round (scored in the finale).

**The TV's buttons on the phones:** «Next» on reveals and results, «Ready to vote» during the discussion, «Play
again» / «Menu» on the final screen — a majority of the players (half, rounded up) decides; the remote works as
before.

**The TV stays awake while you play (`.tpk`):** each answer or button press on a phone, a new player joining or a key
on the remote keeps the TV's screensaver away for the next 10 minutes. When nobody has done anything for 10 minutes,
the TV's own screensaver comes as usual.

## Languages

English and Russian. The game starts in English; switch with the **Language** button on the home screen or in
Settings. The TV remembers the choice; every card, event and phone screen changes with it.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py bunker                                  # bunker/dist/BunkerTVgm.wgt
python3 tools/build_shell.py bunker                          # build/shell/bunker/ (C# project)
dotnet build build/shell/bunker/TvShell.csproj -c Release    # the .tpk
```

GitHub Actions runs the same steps and commits `shell/dist/bunker.tpk`. Tests: `sh bunker/tests/run_all.sh` (Node
and Python Playwright with Chromium, both languages; `npm install` in `bunker/tests` once; `BUNKER_HUB=cs` runs the
phone tests against the C# hub). Rules as implemented, the scoring and the content: `bunker/NOTES.md`.

## Content and credits

- Every card, event, threat, regime and epilogue line was written for this game, in English and Russian: Bunker —
  87 professions, 45 health, 53 hobbies, 31 phobias, 31 characters, 69 luggage, 86 facts, 25 catastrophes, 34 bunker
  cards, 25 threats, 30 dilemmas, 14 events, 43 special cards; Polis — 64 occupations, 33 health, 45 property, 12
  souls, 63 facts, 12 troubles, 32 city cards, 22 threats, 25 dilemmas, 14 events, 36 special cards, 5 regimes;
  Office — 56 job titles, 30 health, 36 skeletons, 35 habits, 42 drawers, 60 facts, 12 reasons, 29 company cards,
  20 problems, 25 dilemmas, 14 events, 33 special cards. Plus 27 secret goals and 18 sabotage cards.
- The rules follow the well-known party game «Бункер» as people play it at home; the Polis mode draws on Plato's
  Republic. No text, art or names are taken from any published edition.
- All graphics are CSS and inline SVG made for the game; the sounds are synthesised.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

Needs Tizen 7.0 or newer.

Found a problem? [Open an issue](https://github.com/duntik/tizen_game_bunker/issues/new/choose) — please include your TV model and app version.

---

## Русский

# Бункер

Игра-дискуссия «Бункер» для телевизоров Samsung (Tizen) и ещё два мира: «Полис» (древнегреческий город и пять
правлений Платона) и «Офис» (сокращения в компании). У каждого игрока тайный персонаж на телефоне, а телевизор ведёт
игру: открывает бункер и угрозы, следит за временем и считает голоса.

### Как играть

- От 4 до 16 игроков, у каждого телефон. Выберите режим, отсканируйте QR-код на экране и впишите имя. Кто хочет
  только смотреть, нажимает на телефоне «Хочу только смотреть».
- Объявляется катастрофа. В бункере ровно половина мест. На телефоне — колода карт: профессия со стажем, биология,
  здоровье, хобби, фобия, характер, багаж, два факта и две особые карты. Листайте — никто, кроме вас, их не видит.
- Пять раундов. Каждый раунд телевизор открывает карту бункера (комнату, которая меняет еду, воду, энергию, воздух,
  лекарства, настроение или оборону), а в первых раундах — угрозу, к которой можно подготовиться. Между раундами —
  события; в дилеммах решают телефоны.
- Каждый в игре открывает одну карту с телефона (в первом раунде — профессию) и за 30–60 секунд доказывает, что
  бункер без него не выживет. Потом обсуждение и тайное голосование на телефонах. Ничья — короткие оправдания и
  переголосование, повторная ничья — жребий. Таблица голосований (в «Как играть») устроена так, чтобы после пятого
  раунда осталась ровно половина: голосования сдвинуты к последним раундам.
- Особые карты играются с телефона в разрешённый момент: обменяться картой, подсмотреть, разоблачить, двойной голос,
  щит, неприкосновенность, вето, пересчёт, «Я передумал», самопожертвование, лишнее место или обвал и другие.
- Изгнанные не скучают: голосуют, спорят, делают тайные ставки, а с дополнением «Снаружи» становятся своей
  командой — в финале штурмуют бункер или строят свой лагерь.
- Финал: открываются все карты выживших, их полезные свойства меняют запасы, потом для каждой угрозы все (и
  изгнанные) ставят каждому выжившему палец вверх или вниз. Счёт по картам вместе с этим судом решает, справились ли.
  Затем эпилог — что было через 3, 6, 9 и 12 месяцев, вердикт, предатель, тайные цели, ставки и награды.
- Режимы: **История выживания** (решают угрозы), **Спасение** (главное — попасть внутрь) и **Возрождение** (внутри
  должна быть пара, способная завести детей). Дополнения включаются в настройках партии: особые карты, события,
  предатель, «Снаружи», тайные цели, пропуск голосования большинством, суд выживших, от 1 до 4 угроз,
  ведущий-человек, карты «Семейный 12+» или «Взрослый 18+».

### Полис

Город может прокормить лишь половину граждан, остальных ждёт остракизм за ворота — имена царапают на черепках, и
черепки падают в урну на экране. У гражданина есть занятие, биология, здоровье, имущество, душа и два факта.
Карта правления задаёт правила: **аристократия** (голос открытой мудрой души весит вдвое, ничью решает философ),
**тимократия** (вдвое — у храбрых, ничья — поединок речей), **олигархия** (голос весит столько, сколько открытое
имущество; при ничьей уходит беднейший), **демократия** (один гражданин — один голос, ничью решает клеротерий),
**тирания** (тиран раз в раунд издаёт указ — вето, изгнание без голосования или помилование, а остальные могут
тайно вступить в заговор на телефоне). Испорченные души тянут город вниз по кругу Платона, царь-философ может
вернуть аристократию. Финал — хроника полиса: через год, пять, десять лет и через поколение.

### Офис

Компания сокращает половину штата. У сотрудника — должность, здоровье, хобби, скелет в шкафу, офисная привычка, ящик
стола и два факта; на панели компании — бюджет, сроки, настроение, кофе, репутация, серверы и здоровье. В финале —
аттестация и квартальный отчёт.

### Ведущий-человек

Если включить «Ведущий-человек», один человек, выбранный в комнате ожидания, не играет, а ведёт партию с телефона:
«Дальше», пауза, +30 секунд, открыть голосование, выбрать событие (или написать своё — оно появится на экране),
подтвердить или отменить вердикты в финале. Без ведущего всё ведёт телевизор.

### Установка

Нужен телевизор Samsung с включённым режимом разработчика (Apps → набрать `12345` → Developer Mode ON, вписать IP
компьютера, с которого ставите, перезагрузить телевизор).

1. Скачайте `Bunker.tpk` из последнего [релиза](https://github.com/duntik/tizen_game_bunker/releases/latest).
2. Установите его через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или из командной строки:
   ```
   apps2samsung-cli install Bunker.tpk --tv <IP телевизора>
   ```
3. Откройте **Бункер** в списке приложений телевизора.

`Bunker.wgt` в том же релизе — та же игра как обычное веб-приложение, но тогда телефонам нужен Party Hub
(`party/server.py`) на компьютере в домашней сети.

### Телефоны

Выберите режим и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть в той же
сети Wi-Fi, что и телевизор. Ставить ничего не нужно: страница для телефона открывается с самого телевизора, интернет
не нужен. Если телефон заснул или страницу перезагрузили, карты вернутся; кто подключился посреди партии, становится
зрителем: реакции летят по экрану, тайные ставки и любимец раунда засчитываются в финале.

**Кнопки телевизора на телефонах:** «Дальше» на раскрытиях и итогах, «Готов голосовать» во время обсуждения,
«Ещё партия» / «В меню» в конце — решает большинство игроков (половина, с округлением вверх), пульт работает как
раньше.

**Телевизор не засыпает, пока вы играете (`.tpk`):** каждый ответ или нажатие на телефоне, новый игрок или кнопка
пульта не дают включиться заставке следующие 10 минут. Если 10 минут ничего не происходит, заставка включается как
обычно.

### Языки

Английский и русский. При первом запуске — английский; кнопка **Язык** на главном экране или в настройках
переключает его, телевизор запоминает выбор. Вместе с языком меняются все карты, события и экраны телефонов.

### Сборка из исходников

Из корня репозитория — те же три команды, что выше. Тесты: `sh bunker/tests/run_all.sh` (Node и Python Playwright с
Chromium, оба языка; один раз `npm install` в `bunker/tests`; `BUNKER_HUB=cs` гоняет тесты телефонов через хаб на
C#). Правила, расчёт финала и содержимое колод — в `bunker/NOTES.md`.

### Тексты и авторство

- Все карты, события, угрозы, правления и строки эпилога написаны для этой игры на двух языках; число карт каждой
  колоды — в английском разделе выше. Правила — как в домашней игре «Бункер»; «Полис» опирается на «Государство»
  Платона. Ни тексты, ни рисунки, ни названия из изданных версий не использованы.
- Вся графика — CSS и SVG, нарисованные для игры; звуки синтезируются.
- QR-коды: qrcode-generator (MIT, © Kazuhiko Arase), внутри `party/party.js`.

### Лицензия

Код — MIT, см. [LICENSE](../LICENSE). У библиотеки QR-кодов своя лицензия MIT, она указана выше.

Нужен Tizen 7.0 или новее.

Нашли проблему? [Откройте issue](https://github.com/duntik/tizen_game_bunker/issues/new/choose) — укажите, пожалуйста, модель телевизора и версию приложения.
