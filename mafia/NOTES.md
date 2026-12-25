# «Мафия» — notes

The TV is the host and narrator; every player's phone (party hub) holds a secret role and a night move.
5–16 players, phones required. `id` MafiaTVgm1, version 1.0.0.

```
game.json            id, names (ru/en), version 1.0.0, descriptions, repo
src/index.html       kit skeleton
src/themes.js        the three skins: «Город» (classic), «Деревня» (kids), «Новогодняя» — names, narration, phone prompts
src/engine.js        pure rules (global Mafia): presets, deal, night steps, night resolution, votes/ties, win check (Node-tested)
src/ui.js            app state (global Mf), settings, the night/day scene, sounds, home / how-to / roles / settings / hub
                     address / party options / custom roles
src/play.js          room, phone views, the phase machine, lobby / game / kick / final screens
src/main.js          start-up; ?hub=http://host:port overrides the hub (tests)
src/lang.js          EN/RU shim over the kit's TV.lang / TV.L
src/party.js         unmodified copy of ../party/party.js
src/game.css, icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_lang.py, test_ui.py, test_party.py, test_many.py,
                     common.py, screenshots.py (docs/)
shots/en, shots/ru   screenshots the tests take (TV 1920x1080; phones iPhone 13, prefix p / a-phone)
docs/                README screenshots + catalog preview;  catalog/  Apps2Samsung manifest + PR text
dist/MafiaTVgm1.wgt
```

No content pack: there is no live data source for Mafia, and roles/narration are small, hand-written and
versioned with the game. Nothing is fetched at runtime except the hub (`/health`, the room API).

## Release layout (BRIEF4, December 2026)
Version 1.0.0, the first standalone release; the game moves to `duntik/tizen_game_mafia` (copied there by
`tools/export_game.py mafia`). Layout: `game.json` (id, names, version, one-line descriptions, repo), `src/` (what
ships), `tests/` (`run_all.sh` runs everything in both languages and exits non-zero on a failure; `screenshots.py`
remakes `docs/`), `docs/` (README pictures and the catalog preview), `catalog/` (Apps2Samsung manifest + PR
text), `README.md` (English, then Russian), `CHANGELOG.md`, this file. `shots/` (test screenshots) and `dist/` are
build output and are not exported. `tests/test_es5.js` checks every `src/*.js` and finds acorn in `tests/node_modules`
(`npm install` in `tests/`), NODE_PATH or `/opt/node-tools`.

## Languages (BRIEF3, December 2026)
English (first-launch default) and Russian via the kit (`TV.lang`); `src/lang.js` is a thin shim (`LANG`, `L`,
`setLang`, `langButton`). All three skins are bilingual in `themes.js` (names, plural forms, narration, phone prompts,
notebook notes, win lines); English plural = `n === 1 ? one : many` (`Mafia.plural`), with mafioso/mafiosi and
kamikaze/kamikazes fixed in `R()`. Roles in English — Town: Townsperson, Mafia, Don, Detective, Doctor, Socialite,
Maniac, Bodyguard, Journalist, Kamikaze. Village: Villager, Wolf, Pack Leader, Owl, Fairy, Storyteller, Sorcerer,
Knight, Magpie, Hedgehog. Christmas: Townsperson, Grinch, Head Grinch, Santa, Snow Maiden, Ball Hostess, Snow Queen,
Nutcracker, Postman, Cracker. Players are «they» in English text. There is no speech synthesis — the narrator is
on-screen text, so no voice change was needed. Switch: `TV.langButton` in the home header and a «Language / Язык»
row at the top of Settings. Room created with `lang: LANG`. Tests in both languages (`TEST_LANG`), hub ports
8970 (en) / 8971 (ru), shots in `shots/en|ru/`, `tests/test_lang.py` for the switch and persistence.

## Research — what was read and what was taken

- **Спортивная мафия (ФИИМ rulebook, Google Doc export; imafia.org «Презентация для новичков»).** 10 players: 7 red
  (one Шериф), 3 black (one Дон). First night: the mafia meet (1 min), the Дон and Шериф get a look; from night 2 the
  black shoot together — *only if all shoot the same player*, otherwise a miss. Шериф checks «мафия / не мафия»,
  Дон checks «Шериф / нет». Day: 1 minute each in seat order, each day starts with the next seat; a player nominates
  at most one candidate a day; on day 1 a single candidate is not voted; tie → each tied speaks 30 s, revote; tie again
  among the same → vote «поднять всех?» (majority leaves all); last word 1 minute, also for the night victim. Black win
  at parity.
- **Городская мафия (lifehacker.ru «Как играть в Мафию», 2024; Халва Медиа).** Mafia count 3–6 → 1, 7–9 → 2,
  10–11 → 3, then ~n/4; extra roles: Доктор (not the same player twice in a row, self once a game), Комиссар/Шериф
  (may shoot — house rule), Любовница/Путана (blocks the visited player's action, and the visited player cannot be
  killed that night; not the same twice in a row), Маньяк (solo, kills anyone, looks civilian to the Комиссар, wins
  when last), Журналист (compares two players: same team?), Камикадзе-like «take one with you» roles; open discussion,
  roles of the eliminated usually revealed; tie → defence + revote (or nobody, house rule).
- **Mafia (party game), Wikipedia.** Balance: mafia ≈ a third (Davidoff), fewer with detectives; doing nothing by day
  favours the mafia; noise/tapping was used to mask who acts at night; Werewolf reskin (Plotkin) for a less violent
  theme; 9–10+ age band; role-blockers and limited-use abilities as balance tools.
- **Apps** («Мафия Ведущий» App Store id1139338408: voice narrator, classic/nomination voting, a mode with every player
  on their own phone; RuStore ru.mafia.host: steps through the night, auto-tallies deaths/saves/Commissar answers, voting
  timer, auto win detection). Thin reviews, so the "fun vs boring" list below is my synthesis from the rules sources.

What makes an app-hosted game fun vs boring, and what this game does about it:

| problem | here |
|---|---|
| the host is a player lost | the TV hosts; everyone plays |
| long sequential nights («просыпается… засыпает…» × 6) | all night roles act at once on phones; the TV still narrates role by role for atmosphere; the night ends as soon as everybody moved (min 10 s) |
| who taps at night gives roles away | **every** living phone has exactly two list steps each night, same title, same number of buttons; civilians answer «кого подозреваешь / кому доверяешь» (shown in the end as «чутьё города») |
| day 1 is a blind random vote | «ночь знакомства» (default): no kill, but the Дон and Комиссар already check, so day 1 has information |
| endless discussions | per-speaker timer (30/45/60/90 s), «Закончить речь» on the phone, «+30 с», «Следующий» |
| dead players bored | spectator screen with their role; the final timeline is the payoff for everybody |
| arguing about rules | every rule is a setting with a one-line explanation on screen |

## Rules as implemented

**Roles** (city / kids / festive names):

| id | Город | Деревня | Новогодняя | team | night |
|---|---|---|---|---|---|
| civ | Мирный житель | Житель деревни | Житель городка | town | dummy questions |
| maf | Мафия | Волк | Гринч | mafia | votes the kill |
| don | Дон | Вожак стаи | Главный Гринч | mafia | votes the kill (decides ties) + checks «Комиссар?» |
| com | Комиссар | Сова | Дед Мороз | town | checks «мафия?»; optionally also shoots |
| doc | Доктор | Фея | Снегурочка | town | saves one; not the same twice in a row; self once a game |
| beauty | Красотка | Сказочница | Хозяйка бала | town | invites a guest: the guest's action fails and the guest can't be hit that night; not self, not the same twice in a row |
| maniac | Маньяк | Колдун | Снежная королева | solo | kills; looks «не мафия» |
| guard | Телохранитель | Богатырь | Щелкунчик | town | protects one; an attack on them hits the guard instead (the Doctor can still save the guard) |
| journ | Журналист | Сорока | Почтальон | town | picks two; learns «одна команда / разные» |
| kami | Камикадзе | Ёжик | Хлопушка | town | voted out by day → takes one player along |

(«Любовница» is renamed «Красотка» — invites to visit, nothing more.)

**Presets.** Классика (by player count): 5–6: Мафия, Комиссар, Доктор + мирные; 7: + Дон; 8–9: + Красотка;
10: 2 мафии; 11: + Маньяк; 12: + Телохранитель; 13: 3 мафии; 14: + Журналист; 15–16: + Камикадзе.
Спортивная: floor(n/3) black (Дон when ≥ 2), one Комиссар, the rest civilians (10 → 3 black, as ФИИМ).
Свои роли: counts per role (◀ ▶ on the TV), civilians fill up; refused if no mafia, mafia ≥ half, unique roles > 1, or more
roles than players.

**Night** (all at once on phones). Two steps per living player; each a list of all *other* living players (paged
6 + «Ещё ▶» when > 7) + a last button (skip / «Никого»; the Doctor's last button is «Себя (раз за игру)» while unused).
Invalid choices come back with «Нельзя: …». Mafia steps show the family and live picks of teammates (patched in place,
no new vibration). Resolution order: Красотка's guest → mafia kill (majority; tie → Дон's pick, else earliest pick;
«единогласно» setting: any disagreement = miss) + Маньяк + Комиссар's shot → guest away / bodyguard redirect / Doctor
save → checks. Results go into the player's private notebook (bottom of «Моя роль»). Players who don't move before the
timer = skip. The TV says how many moved («6 / 8»), never who.

**Morning.** «Наступает утро» → deaths (with roles if «Роли выбывших: показывать») or «Эта ночь прошла спокойно»;
«Кто-то этой ночью был на волосок от гибели — но уцелел» when an attack was prevented (no names). Win check.
Last word for night victims if «Последнее слово: ночью и днём».

**Day.** Speeches in seat order, day k starts at the k-th living seat; speaker's phone: «Закончить речь», «Выставить на
голосование», «Моя роль». «По выставленным»: any living player nominates one candidate a day from the phone; nobody
nominated → no vote. «За любого»: everybody is a candidate. Vote on phones (+ «Никого»), non-voters abstain.
Plurality; «Никого» alone or tied at the top → nobody. Tie: «переголосование» (30 s defence each → revote among the tied;
same tie again → «Выгнать всех?» yes/no, majority of voters; a smaller tie → another round, at most 4) / «никто не
уходит» / «уходят все». The vote tally with who voted for whom is shown after the vote (public, like raised hands).
Last word for the voted out; the Камикадзе picks on his phone during it; the taken player also gets a last word.

**Win.** Town: no mafia and no maniac. Mafia: maniac dead and mafia ≥ the rest. Maniac: alive with ≤ 1 other and no
mafia. Mafia + maniac alone 1:1 → draw; nobody left → draw.

**Host (TV remote).** Everything advances by itself; the TV offers «Дальше / Следующий / +30 с / +15 с / Пауза /
Утро сейчас / Подвести итог». Back = pause menu: Продолжить, +30 секунд, Исключить игрока, Завершить партию (reveal),
Выйти в меню (game stays paused and resumable). PLAY/PAUSE remote keys toggle the pause.

## Phones and secrecy

- Role card (hub `card`) with «Запомнил(а) — скрыть» / «Скрыть роль»; the resting screen («Моя роль» [+ «Выставить»])
  is identical for every living role (tested by comparing the phone DOM).
- The TV never draws a secret: roles live in JS state and `TV.store('party')`. Test: the TV screen's HTML is unchanged
  when the living players' roles are permuted in memory (deal, night, speech). Night narration only mentions roles of the
  public composition.
- Eliminated → «Ты вне игры, твоя роль …» (can't act). Late joiners → spectators until the next game.
- Phone reload: hub keeps the view, the role and the pending night step come back. TV reload: home says «Продолжить
  партию», the room resumes, the phase continues (absolute deadlines), moves already made are kept, phones get their
  current screen again (new view ids with a per-page-load random part).

## Visual identity

Noir city: an SVG skyline built from a handful of paths (≈10 DOM nodes) with lit windows, a crescent moon (night) / a
low amber sun (day) cross-faded by opacity/transform; amber «street lamp» accent; side column of seats («жители
города» with seat numbers, crossed out when out). Kids: a forest with cottages and a green accent. Festive: snow caps on
roofs, garland, 42 CSS snowflakes (transform only, `pointer-events: none`), gold/red accents. Distinct from «Шпион»
(red-black dossier).

## Festive

Tile «Новогодняя мафия» (description «Праздничные роли — сюрприз», no examples) 1 Dec – 15 Jan by the TV clock
(test hook `window.MAFIA_TODAY`), or always / never in Настройки; «Снег» on/off. In the festive lobby the composition
line says «Роли — сюрприз».

## Not verified / known issues

- Nothing was run on a real TV or real phones; all checks are Playwright (Chromium) + the real hub on localhost.
- Fonts: the kit's font stack; the wordmark's look on the TV font is unchecked.
- Sound cues are synthesised WebAudio blips (no samples); not listened to on the TV.
- The hub's `choice` loses line breaks, so long prompts are one paragraph; header is short («Ночь 2»).
- Phones vibrate on each new screen; all living phones get the night steps and the morning at the same moment, but a
  mafioso who switches pages or picks invalid targets causes extra vibrations on that phone only.
- Gendered past tense is avoided around player names (names can't be declined); a few role-noun phrases use «(а)».
