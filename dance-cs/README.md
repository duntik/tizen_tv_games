# Let's Dance — Just Dance Now on a Samsung TV

**English** · [Русский](#танцуем--just-dance-now-на-телевизоре-samsung)

An unofficial TV app that opens the official site **https://justdancenow.com** (Ubisoft's Just Dance
Now) full screen on a Samsung Tizen TV. The TV shows the dancers and the Dance Room number, and the phones are
the controllers through the Just Dance Now phone app. The app adds remote-control navigation, a menu, and a
log you can read from a phone. Nothing from the site is copied into the package. Songs, VIP passes and
ads stay as Ubisoft serves them.

- Package `org.duntik.tvdance`, version 1.0.0. The name in the TV's app list is "Let's Dance", or «Танцуем»
  when the TV menu is in Russian.
- Built for Tizen 10 (tested target: QE65S99HATXXU, .NET 8, Chromium 130 WebView).
- This app replaces the older web wrapper in `dance/` (`TancuemJDN`). Uninstall that one first.

## How to play

1. Start **Let's Dance**. The site opens behind a short start screen.
2. When the site shows its Dance Room number, the app also shows it in large print at the top of the screen.
3. On each phone, open the **Just Dance Now** app and enter that number (or scan the QR code on the TV).
4. Choose a song on the phone and dance.

## Remote

| Key | What it does |
|---|---|
| Arrows | Moves a pink frame between the site's buttons. On screens drawn in a canvas, it moves a pink cursor instead. |
| OK | Presses the button under the frame or cursor. The first press only shows the frame. |
| Back | Closes the frame or a site dialog. If there is nothing to close, it opens the app menu. |
| Back, held for 1 s | Exits the app. |

If the site asks for a key press before it plays sound, the app says "Press OK once to turn the sound on".
The song then starts muted or waits instead of failing, and the next key press turns the sound on.

## Menu (Back)

- **Continue**
- **Show the room number**
- **Back in the site** (the site's own history)
- **Reload the site**
- **Remote**: auto / focus frame / cursor / keys to the site. The last option uses the browser's own
  arrow-key navigation.
- **Language**: English / Русский. English is the default on the first start, and the app remembers your
  choice in its data folder. The site is asked for the same language (Accept-Language). The site switches
  after a reload.
- **Site sees**: Windows Chrome (default) / Samsung TV / LG TV (webOS) / Mac Chrome. This is the user agent
  the site gets. Changing it reloads the site.
- Advanced (these apply after a restart):
  - **Sound without a key press**: starts the engine with `--autoplay-policy=no-user-gesture-required`.
  - **Hardware video plane**: `WebView.VideoHoleEnabled`.
- **Browser check**: a 10-second test of sound, codecs, a real video decode, DRM, WebGL, frame rate and
  network. Its result is saved to the log.
- **Exit**

## Log page

While the app runs, open `http://<TV address>:8820/` on a phone or computer on the same Wi-Fi. The menu
shows the address at the bottom. The page has:

- `/log`: this run
- `/prev`: the previous run
- `/report`: what the page is doing now (videos, sound, WebSocket, errors, codecs, timing)
- `/diag-result`: the last browser check
- `/state` and `/settings`

`/key?name=Down` presses a remote key, which helps when testing from a computer. No other endpoint can
change anything. You can turn the page off in `settings.json`.

![Browser check](docs/browser-check.png)

## Why this version (and not the .wgt)

The old web wrapper could not navigate its own window to the site on this TV. It downloaded the site's
HTML with XHR and wrote it into a window of the app's own origin (`document.write`). That cost time at
every start. It also meant the page ran under the wrong origin: cookies, the WebSocket `Origin`, CORS and
the HTTP User-Agent didn't match what the site expects. That fits both errors the owner saw ("Your Dance
Room is having trouble connecting to the server" on the phone, "Oops! The song failed to start" on the TV).
The old wrapper also scanned the whole page every few hundred milliseconds.

This app loads `https://justdancenow.com/` directly in the TV's Chromium WebView:

- The real origin. The user agent is set in the engine, so the HTTP header and the scripts agree.
- Cookies are kept between starts, and the engine cache is set to the largest model.
- An autoplay flag for the engine, plus a fallback in the page (a muted start or waiting for a key)
  instead of a failed song.
- A small helper that only runs on key presses, plus one light scan every 2.5 s that pauses while a
  video plays.

## Build

The `.tpk` is built by the GitHub workflow `.github/workflows/dance-build.yml`. It needs nuget.org,
`Tizen.NET.Sdk` 1.2.1 and Tizen.NET 10.0.0.17508, the same as `shell/`. The workflow commits
`dance-cs/dist/dance.tpk` and `dance-cs/build.log`. To build by hand:

```sh
dotnet build dance-cs/TvDance.csproj -c Release      # -> bin/Release/tizen10.0/org.duntik.tvdance-1.0.0.tpk
```

Offline checks, which need no Tizen packages:

```sh
dotnet run --project dance-cs/test/DanceTest.csproj    # settings, texts, Back key, user agents, log server
dotnet build dance-cs/test/stubs/StubCheck.csproj      # type-checks the whole app against NUI stubs
python3 dance-cs/test/test_helper.py                   # page helper + browser check in headless Chromium
```

Installing on the TV works the same way as for the other `.tpk` games (apps2samsung). See `TEST_PLAN.md`.

## Files

```
dance-cs/
  TvDance.csproj, tizen-manifest.xml    Tizen project (package org.duntik.tvdance 1.0.0)
  src/Core/   Settings, Strings (EN/RU), Agents (user agents), BackKey, Log, LogServer, MainQueue — plain .NET
  src/Tv/     App.cs (WebView, keys, menu logic), Overlay.cs (NUI screens)
  res/tvd.js      page helper injected into the site (remote, sound fallback, room number, diagnostics)
  res/diag.html   browser check page
  shared/res/tvdance.png   icon (own design, icon.svg)
  test/       offline tests (not part of the package)
  TEST_PLAN.md    first run on the TV, step by step
```

Not checked yet: anything on the real site and on the TV. This sandbox can't reach justdancenow.com or the
TV, and it can't build a `.tpk`. The helper was checked against invented pages (`test/test_helper.py`),
and the C# against stubs. `TEST_PLAN.md` lists what to look at first.

---

# Танцуем — Just Dance Now на телевизоре Samsung

[English](#lets-dance--just-dance-now-on-a-samsung-tv) · **Русский**

Неофициальное приложение для телевизора. Оно открывает на весь экран официальный сайт
**https://justdancenow.com** (Just Dance Now от Ubisoft) на телевизоре Samsung с Tizen. На телевизоре видно
танцоров и номер комнаты (Dance Room), а телефоны с приложением Just Dance Now служат контроллерами.
Приложение добавляет управление пультом, меню и журнал, который можно открыть с телефона. С сайта в пакет
ничего не копируется. Песни, VIP-доступ и реклама остаются такими, какими их отдаёт Ubisoft.

- Пакет `org.duntik.tvdance`, версия 1.0.0. В списке приложений — «Танцуем», если меню телевизора на русском,
  и "Let's Dance", если на английском.
- Сделано для Tizen 10 (QE65S99HATXXU, .NET 8, WebView на Chromium 130).
- Заменяет прежнюю веб-оболочку из `dance/` (`TancuemJDN`). Её нужно удалить.

## Как играть

1. Запустите **Танцуем**. Пока открывается сайт, видна короткая заставка.
2. Когда сайт покажет номер комнаты, приложение крупно повторит его вверху экрана.
3. На каждом телефоне откройте приложение **Just Dance Now** и введите этот номер (или отсканируйте QR-код
   на экране).
4. Выберите песню на телефоне и танцуйте.

## Пульт

| Кнопка | Что делает |
|---|---|
| Стрелки | Двигают розовую рамку по кнопкам сайта. На экранах, нарисованных в canvas, вместо рамки двигается розовый курсор. |
| OK | Нажимает кнопку под рамкой или курсором. Первое нажатие только показывает рамку. |
| Назад | Закрывает рамку или окно сайта. Если закрывать нечего, открывает меню приложения. |
| Назад, удерживать 1 с | Выход из приложения. |

Если сайт хочет нажатия кнопки, прежде чем включить звук, приложение пишет «Нажмите OK, чтобы включить звук».
Песня тогда начинается без звука или ждёт, а не падает. Звук включается следующим нажатием.

## Меню (Назад)

- **Продолжить**
- **Показать номер комнаты**
- **Назад на сайте** (история самого сайта)
- **Перезагрузить сайт**
- **Пульт**: авто / рамка / курсор / кнопки сайту. Последний вариант — встроенная навигация браузера
  стрелками.
- **Язык**: English / Русский. При первом запуске — английский, выбор запоминается в папке данных
  приложения. Сайт просим о том же языке (Accept-Language). Язык сайта сменится после перезагрузки сайта.
- **Сайт видит**: Windows Chrome (по умолчанию) / телевизор Samsung / телевизор LG (webOS) / Mac Chrome.
  Это user agent, который получает сайт. Смена перезагружает сайт.
- Для проверки (включается после перезапуска):
  - **Звук без нажатия кнопки**: движок запускается с `--autoplay-policy=no-user-gesture-required`.
  - **Аппаратный слой видео**: `WebView.VideoHoleEnabled`.
- **Проверка браузера**: за 10 секунд проверяет звук, кодеки, настоящее видео, DRM, WebGL, частоту кадров
  и связь. Результат пишется в журнал.
- **Выйти**

## Журнал

Пока приложение работает, откройте на телефоне или компьютере в той же сети `http://<адрес телевизора>:8820/`.
Адрес написан внизу меню. На странице:

- `/log` — этот запуск
- `/prev` — прошлый запуск
- `/report` — что сейчас происходит на странице (видео, звук, WebSocket, ошибки, кодеки, время загрузки)
- `/diag-result` — последняя проверка браузера
- `/state` и `/settings`

`/key?name=Down` нажимает кнопку пульта, это удобно для проверки с компьютера. Больше ничего изменить
оттуда нельзя. Страницу можно выключить в `settings.json`.

## Почему так (а не .wgt)

Старая веб-оболочка не могла открыть сайт в своём окне на этом телевизоре. Она скачивала HTML сайта через
XHR и записывала его в окно с адресом самого приложения (`document.write`). Это стоило времени на каждом
запуске. Кроме того, страница работала не от имени justdancenow.com: cookies, `Origin` у WebSocket, CORS и
заголовок User-Agent не совпадали с тем, чего ждёт сайт. Это подходит под обе ошибки, которые видел
владелец («Your Dance Room is having trouble connecting to the server» на телефоне и «Упс! Не удалось
включить песню» на телевизоре). Ещё старая оболочка каждые несколько сотен миллисекунд обходила всю
страницу.

Это приложение открывает `https://justdancenow.com/` прямо во встроенном Chromium телевизора:

- Настоящее происхождение страницы. User agent задаётся в движке, поэтому заголовок и скрипты совпадают.
- Cookies сохраняются между запусками, кэш движка поставлен на самый большой размер.
- Флаг автозапуска звука для движка и запасной путь на странице: старт без звука или ожидание кнопки
  вместо упавшей песни.
- Маленький помощник, который работает только по нажатиям, плюс одна лёгкая проверка раз в 2,5 с; пока
  играет видео, она стоит.

## Сборка

`.tpk` собирает GitHub workflow `.github/workflows/dance-build.yml`. Нужны nuget.org, `Tizen.NET.Sdk` 1.2.1
и Tizen.NET 10.0.0.17508, как у `shell/`. Workflow коммитит `dance-cs/dist/dance.tpk` и `dance-cs/build.log`.
Вручную:

```sh
dotnet build dance-cs/TvDance.csproj -c Release
```

Проверки без пакетов Tizen:

```sh
dotnet run --project dance-cs/test/DanceTest.csproj
dotnet build dance-cs/test/stubs/StubCheck.csproj
python3 dance-cs/test/test_helper.py
```

Установка на телевизор — как у остальных `.tpk`-игр (apps2samsung), по шагам в `TEST_PLAN.md`.

Ещё не проверено ничего на настоящем сайте и на телевизоре. Из этой песочницы не достать ни до
justdancenow.com, ни до телевизора, и `.tpk` здесь не собрать. Помощник проверен на придуманных страницах
(`test/test_helper.py`), C# — на заглушках. Что смотреть в первую очередь — в `TEST_PLAN.md`.
