# Shooting Gallery

A fairground shooting gallery for Samsung Smart TVs (Tizen) and LG TVs (webOS), for one to four players. Each player
has a crosshair of their own colour on the TV and moves it from their phone — with a finger on the phone's screen, or
by pointing the phone itself — at ducks, clay pigeons, bottles and tin targets. Two players make a good duel.

![Home screen](docs/screenshots/01-home-en.png)

## How to play

- One to four shooters, one phone each. Press **Play**, scan the QR code on the TV and type your name. In the lobby
  your crosshair is already on the screen: move it around to find it. Anyone else can watch from a phone.
- A game is a few rounds of 45 or 60 seconds, each with its own scene: ducks over the reeds at dusk, clay pigeons
  over a prairie, bottles on saloon shelves, tin targets riding the rails of a fairground booth.
- Aim on the phone with the touchpad (slide a finger, like on a laptop: slow is precise, fast goes far) or with the
  gyro (turn and tilt the phone; point it at the middle of the TV and press **Done** first, **Centre** brings the
  crosshair back). Shoot with the big **Fire!** button or a tap on the pad.
- Hits in a row make a streak: from the third hit the points double, ×3 from the sixth, up to ×5. A golden target is
  worth five times a normal one. The white dove, the real pigeon, the cat and the cardboard lady are off limits: they
  cost points and end your streak, and so does a shot that hits nothing.
- Six rounds in the cylinder: when they run out, press **Reload**, the trigger again, or shake the phone.
- After each round the TV shows the round's scores; at the end a podium, accuracy, best streak and reaction time,
  and the evening's score. **Play again** from the remote or the phones.
- Game rules (in the lobby or Settings): 2, 3, 4 or 6 rounds, 45 or 60 seconds, ammo on or off, a shooter on the TV
  remote (the Magic Remote pointer on LG, the arrows on Samsung, OK fires), touchpad only for everyone.
- Graphics (Settings): auto, high, low or minimum. Auto starts at low on a TV and gets simpler by itself if frames
  come slowly; press 0 three times on the remote for a frame counter.

## Screenshots

| | |
|---|---|
| ![Duck hunt](docs/screenshots/02-play-en.png) | ![Saloon bottles](docs/screenshots/07-bottles-en.png) |
| ![Tin gallery](docs/screenshots/08-tin-en.png) | ![Clay pigeons, in Russian](docs/screenshots/09-clay-ru.png) |
| ![The lobby](docs/screenshots/05-lobby-en.png) | ![A round's intro](docs/screenshots/06-intro-en.png) |
| ![A round's results](docs/screenshots/10-round-over-en.png) | ![The podium](docs/screenshots/11-final-en.png) |

<img src="docs/screenshots/03-phone-en.png" width="270" alt="The touchpad on the phone"> <img src="docs/screenshots/12-phone-gyro-en.png" width="270" alt="The gyro on the phone"> <img src="docs/screenshots/13-phone-calibrate-en.png" width="270" alt="Calibrating the gyro">

## Install

You need a Samsung TV with Developer Mode switched on (Apps → type `12345` → Developer Mode ON, enter the IP of the
computer you install from, restart the TV).

1. Build `ShootingGallery.tpk` (see below), or take it from a release once there is one.
2. Install it with the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) desktop app, or from the command line:
   ```
   apps2samsung-cli install ShootingGallery.tpk --tv <TV IP>
   ```
3. Open **Shooting Gallery** from the TV's app list.

`TirGallery.wgt` is the plain web app. It plays the same, but phones then need a Party Hub (`party/server.py`)
running on a computer in your home network.

LG webOS: `com.duntik.lg.tir.ipk` carries its own hub service on the TV; install it with webOS Dev Manager or
`ares-install`.

## Phones

Press **Play** on the TV and scan the QR code, or open the address under it and type the room code. Phones must be
on the same Wi-Fi as the TV. Nothing to install: the phone page comes from the TV itself, and the game works without
internet. A phone that locks or reloads gets its round back.

**The gyro and https.** Browsers give a web page the phone's motion sensors only on a secure (https) address. The
TV's own hub is plain http on the home network, so there the phones use the touchpad, and the gyro button says why.
With the cloud hub (https) the gyro works; on an iPhone press **Turn on the gyro** once to allow it. On Android
Chrome you can also allow the TV's address in `chrome://flags` → «Insecure origins treated as secure».

**The host:** any player can press «Become the host» in the lobby; the host changes the game rules and starts the
game from the phone, and shoots like everyone else.

**The remote:** Start, the game rules and the host are buttons in the lobby; **Start now** skips a round's
countdown, **Next** moves on from a round's results; Back pauses and opens the menu (rules, skip the round, remove a
player, end the game); Play/Pause pauses (the phones are locked while paused).

**The TV stays awake while you play:** aiming, shots and button presses on the phones keep the TV's screensaver away
for the next 10 minutes. When nobody has done anything for 10 minutes, the screensaver comes as usual.

## Languages

English and Russian. The game starts in English; switch with the **Language** button on the home screen or in
Settings. The TV remembers the choice; the phones follow it.

## Build from source

From the root of this repository (Python 3; the `.tpk` also needs .NET 8):

```
python3 kit/build.py tir                                  # tir/dist/TirGallery.wgt
python3 tools/build_shell.py tir                          # build/shell/tir/ (C# project)
dotnet build build/shell/tir/TvShell.csproj -c Release    # the .tpk
python3 lg/build.py tir                                   # lg/dist/com.duntik.lg.tir.ipk
```

Tests: `sh tir/tests/run_all.sh` (Node and Python Playwright with Chromium, both languages; `npm install` in
`tir/tests` once; `TIR_HUB=cs` runs the phone tests against the C# hub, `TIR_HUB=lg` against the LG service hub).
The aim view on the phone is tested in `party/tests/aim_test.py`. Notes on the rules and the aiming: `tir/NOTES.md`.

## Content and credits

- Every text, target, scene and effect was made for this game (CSS and inline SVG); the sounds are synthesised.
- QR codes: qrcode-generator (MIT, © Kazuhiko Arase), inside `party/party.js`.

## License

Code: MIT — see [LICENSE](../LICENSE). The QR code library keeps its own MIT licence, listed above.

---

## Русский

# Тир

Ярмарочный тир для телевизоров Samsung (Tizen) и LG (webOS), на одного–четырёх стрелков. У каждого на экране свой
прицел своего цвета, а ведёт его телефон — пальцем по экрану телефона или самим телефоном, как указкой. Мишени —
утки, тарелочки, бутылки и жестянки. Вдвоём получается хорошая дуэль.

### Как играть

- От одного до четырёх стрелков, у каждого телефон. Нажмите **Играть**, отсканируйте QR-код и впишите имя. В комнате
  ожидания прицел уже на экране — поводите им, чтобы найти свой. Остальные могут смотреть с телефона.
- Партия — несколько раундов по 45 или 60 секунд, у каждого своя сцена: утки над камышами на закате, тарелочки над
  прерией, бутылки на полках салуна, жестяные мишени на рельсах ярмарочного тира.
- Целиться можно тачпадом (ведите пальцем, как по тачпаду ноутбука: медленно — точно, быстро — далеко) или гироскопом
  (поворачивайте и наклоняйте телефон; сначала наведите его в середину экрана и нажмите **Готово**, кнопка **Центр**
  вернёт прицел). Стрелять — большой кнопкой **Огонь!** или тапом по тачпаду.
- Попадания подряд — серия: с третьего очки удваиваются, с шестого ×3, и так до ×5. Золотая мишень стоит впятеро
  больше. Белого голубя, живого голубя, кота и картонную даму трогать нельзя: минус очки и конец серии, как и у
  выстрела мимо всех мишеней.
- В барабане шесть патронов. Кончились — **Перезарядка**, курок ещё раз или встряхнуть телефон.
- После каждого раунда — его счёт, в конце — пьедестал, точность, лучшая серия, время реакции и счёт за вечер.
  **Ещё партия** — с пульта или с телефонов.
- Правила партии (в комнате ожидания или в настройках): 2, 3, 4 или 6 раундов, 45 или 60 секунд, патроны вкл/выкл,
  стрелок с пульта (указка Magic Remote на LG, стрелки на Samsung, OK — выстрел), только тачпад у всех.

### Установка

Нужен телевизор Samsung в режиме разработчика (Приложения → набрать `12345` → Developer Mode ON, указать IP
компьютера, с которого ставите, перезагрузить телевизор).

1. Соберите `ShootingGallery.tpk` (ниже) или возьмите его из выпуска, когда он появится.
2. Установите через приложение [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) или командой
   `apps2samsung-cli install ShootingGallery.tpk --tv <IP телевизора>`.
3. Откройте **Тир** в списке приложений.

`TirGallery.wgt` — просто веб-приложение: играется так же, но телефонам нужен Party Hub (`party/server.py`) на
компьютере в домашней сети. LG webOS: `com.duntik.lg.tir.ipk` со своим хабом на телевизоре, ставится через webOS Dev
Manager или `ares-install`.

### Телефоны

Нажмите **Играть** и отсканируйте QR-код или откройте адрес под ним и введите код комнаты. Телефоны должны быть в той
же сети Wi-Fi, что и телевизор. Ничего ставить не нужно: страница для телефона приходит с самого телевизора, интернет
не нужен. Телефон, который заблокировался или перезагрузил страницу, возвращается в свой раунд.

**Гироскоп и https.** Датчики движения браузер даёт странице только по защищённому адресу (https). Хаб телевизора в
домашней сети работает по обычному http, поэтому там телефоны целятся тачпадом, а кнопка гироскопа объясняет почему.
С облачным хабом (https) гироскоп работает; на iPhone один раз нажмите **Включить гироскоп**. В Chrome на Android
можно разрешить адрес телевизора в `chrome://flags` → «Insecure origins treated as secure».

**Ведущий:** любой игрок может нажать «Стать ведущим» в комнате ожидания: он меняет правила партии и начинает игру с
телефона, а стреляет наравне со всеми.

**Пульт:** «Начать», правила партии и ведущий — кнопки в комнате ожидания; **Старт!** пропускает отсчёт перед раундом,
**Дальше** — к следующему раунду; «Назад» — пауза и меню (правила, пропустить раунд, исключить игрока, закончить
партию); Play/Pause — пауза (телефоны на паузе заблокированы).

**Телевизор не засыпает, пока вы играете:** прицеливание, выстрелы и кнопки на телефонах отодвигают заставку на 10
минут. Если 10 минут ничего не происходит, заставка включается как обычно.

### Языки

Английский и русский. Первый запуск — на английском; переключается кнопкой **Language** на главном экране или в
настройках. Телевизор запоминает выбор, телефоны следуют за ним.

### Сборка

Команды — в разделе «Build from source» выше. Тесты: `sh tir/tests/run_all.sh`; вид прицела на телефоне проверяет
`party/tests/aim_test.py`. Заметки о правилах и прицеливании — `tir/NOTES.md`.

### Авторство и лицензия

Все тексты, мишени, сцены и эффекты сделаны для этой игры (CSS и встроенный SVG), звуки синтезируются. QR-коды —
qrcode-generator (MIT, © Kazuhiko Arase) внутри `party/party.js`. Код — MIT, см. [LICENSE](../LICENSE).
