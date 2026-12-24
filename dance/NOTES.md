# «Танцуем» — Just Dance Now на Samsung TV (Tizen)

Неофициальная оболочка для личного использования: приложение на телевизоре открывает **официальный сайт
https://justdancenow.com** и добавляет поверх него управление пультом, своё меню, подсказки и заставку.
Ничего с сайта не копируется в пакет (ни логотип, ни картинки, ни тексты), платный контент, подписка VIP и
реклама не обходятся — всё это остаётся у Ubisoft. Своё имя («Танцуем»), своя иконка (`src/icon.svg`), своё
оформление. Только Samsung Tizen: на LG у друга есть официальное приложение Just Dance Now (webOS 22+), сборку
для LG по решению владельца не делаем.

Состояние: собрано и проверено в Chromium против **локального макета** сайта (134 проверки). На настоящем
сайте и на телевизоре ещё не запускалось — план первого запуска ниже, раздел 5.

## 1. Что известно о настоящем сайте (декабрь 2026)

Песочница не достаёт до justdancenow.com (прокси 403); ниже — то, что удалось прочитать через WebFetch/поиск.

- Как играть с компьютера: открыть justdancenow.com в браузере, на экране появляются номер комнаты (Dance
  Room) и QR-код; телефон с приложением Just Dance Now сканирует код или вводит номер; песню выбирают на
  телефоне; телефон — контроллер движения в правой руке. Источник: https://justdancenow.com/howToPlay ,
  https://tecnoblog.net/responde/como-jogar-just-dance-na-tv/ (2021).
- Номер комнаты — в левом верхнем углу экрана; игроков без ограничения; нужен интернет от 1 Мбит/с.
  Источник: https://justdancenow.com/FAQ
- Официальные «главные экраны»: Mac (macOS 10.14+), Apple TV 4+, ТВ с Chromecast (Miracast не
  поддерживается), Android TV через Puffin, **LG webOS 22+** (Magic Remote — webOS 24+, 25 стран), браузеры
  Chrome / Firefox / IE10 / Safari; телефоны iOS 12+ / Android 7+. Samsung в списке нет.
  Источник: https://justdancenow.com/FAQ?lang=en&question=listOfCompatibleDevices
- Samsung выпускал Just Dance Now как приложение Smart Hub для ТВ 2015–2016 годов (новость 2016 г.);
  на Tizen 10 его нет (владелец проверил в магазине). Источник:
  https://news.samsung.com/global/samsung-elevates-smart-tv-gaming-with-global-launch-of-just-dance-now
- Подписка VIP: пропуск на 24 ч, 1/3/12 месяцев; VIP-игрок в комнате открывает все песни. (FAQ)
- То, что видит WebFetch (без JavaScript), — это маркетинговая страница с заголовком «Dance Room», ссылками
  на магазины и якорями `#play`, `#how-it-works`…; ссылки «начать комнату» в HTML нет, ассеты с
  `jdn-web-s.justdancenow.com`, мета `turbolinks-cache-control`. Значит, комната, скорее всего, собирается
  скриптами на настольном браузере — как именно, **неизвестно**: это первое, что покажет пробный запуск.

## 2. Как устроено

```
dance/
  game.json                {"id": "TancuemJDN", ...}   (ровно 10 латинских букв/цифр)
  build.py                 сборка: room/* -> src/room.gen.js, затем .wgt (функции kit/build.py, свой config)
  config.template.xml      шаблон кита + privilege power (не гасить экран); без allow-navigation
  room/                    СЛОЙ, который встраивается в страницу сайта (ES5, всё под window.__jdtv)
    core.js   связь с загрузчиком (postMessage), журнал, утилиты
    ua.js     режим user agent — выполняется ДО скриптов сайта
    guard.js  IME (сайт не может сам поставить фокус в поле), блок ссылок наружу и новых окон, переходы через загрузчик
    probe.js  обёртки WebSocket / RTCPeerConnection / play() / AudioContext / MediaSource, ошибки, отчёт для отладки
    site.js   эвристики сайта: номер комнаты + QR, плашка cookie («только необходимые»), прятать «скачай
              приложение», только если закрывает номер/QR
    nav.js    рамка фокуса по кликабельным элементам сайта (стрелки + OK) и виртуальный курсор (для canvas)
    ui.js     заставка, полоса-подсказка, тост, меню по «Назад», «Как подключиться», «Нет связи», «Включаем звук»
    main.js   кнопки пульта, сеть, запуск
    room.css  стили слоя (классы jdtv-*)
  src/                     локальная страница приложения (кит)
    index.html app.js      экраны: главный, «Как играть», «Настройки», «Журнал», «Комната», «Не открылось»
    launcher.js            загрузчик (как в Songless): дочернее окно + XHR + вставка слоя + document.write
    qrcode.js              qrcode-generator 2.0.4 (MIT, Kazuhiko Arase) — копия party/vendor/qrcode.js
    room.gen.js            СГЕНЕРИРОВАН build.py: слой строкой + адрес отладки
  tools/probe_cdp.py       пробный запуск настоящего сайта в headless Chromium на домашнем сервере (stdlib)
  tools/beacon_server.py   приёмник журнала отладочной сборки с телевизора
  tests/test_dance.py      Playwright, только клавиатура; tests/mock/ — макет сайта (HTTPS + WebSocket)
```

**Почему дочернее окно.** У удалённой страницы на Tizen нет объекта `tizen` (кнопки, выход, питание), а
`<tizen:allow-navigation>` на этом телевизоре даёт чёрный экран (опыт Songless). Поэтому локальная страница
(`index.html`) остаётся «мозгом», а сайт живёт в окне `window.open`. Режимы загрузчика:

- **write** (по умолчанию): XHR HTML сайта → вычистить `<meta CSP>` → первым в `<head>` вставить
  `__jdtvCfg` + `replaceState` на настоящий адрес + `<base>` + слой → `document.write`. Слой выполняется
  раньше любого скрипта сайта (нужно для UA и IME). Если окно сейчас на настоящей странице сайта, запись
  бросает SecurityError — окно сначала уводится на `about:blank` (урок Songless), крайний случай — новое окно.
- **direct**: настоящий переход + вставка слоя опросом каждые 60 мс. Если движок не даёт доступа к
  перешедшему окну (в настольном Chromium так и есть), через 2,5 с загрузчик сам переключается на write.
- **auto**: write; если за 25 с слой не нашёл комнату — одна попытка direct.
- Переходы внутри сайта (полная загрузка той же страницы/раздела) перехватываются Navigation API и идут
  через загрузчик — слой есть на каждой странице. Ссылки на другие сайты и `target=_blank` блокируются с
  тостом «Эта ссылка открывается на телефоне…».

**Пульт в комнате.** Стрелки/OK — по кнопкам сайта (розовая рамка появляется с первым нажатием стрелки, чтобы
не висеть над номером комнаты); если на экране нет ни одного кликабельного элемента (сайт рисует всё в canvas),
стрелка сама включает курсор. Назад — наше меню (Продолжить / Новая комната (с подтверждением) / Как
подключиться / Выйти в меню / Закрыть приложение); `history.back` не вызывается никогда. Красная — новая
комната, зелёная — подсказка, жёлтая — курсор/рамка, синяя — «Как подключиться». Exit — выход. Цифры и
медиа-клавиши уходят сайту как есть. В поле ввода сайта можно войти только явным OK; Назад закрывает поле.

**Экран не гаснет:** `tizen.power.request('SCREEN','SCREEN_NORMAL')` + `webapis.appcommon.setScreenSaver(OFF)`
(webapis.js подгружается динамически только на телевизоре) в локальной странице, пока комната открыта;
отпускается при выходе в меню/из приложения. Samsung: если в настройках ТВ выключено «Auto Protection Time»,
вызов заставки ни на что не влияет (https://developer.samsung.com/tv/develop/guides/fundamentals/setting-screensaver).

**Настройки:** сайт видит (как компьютер авто = Windows Chrome с реальной версией движка ТВ / как компьютер
Chrome 131 / как телевизор), не гасить экран, подсказка, плашка cookie (только необходимые / не трогать),
способ открытия (авто / с заставкой / обычный переход), новогодний режим + снег, журнал отладки (хранит
последние 200 строк, экран «Журнал»).

## 3. Что проверено, а что нет

Проверено в Chromium 158 headless (`python3 dance/tests/test_dance.py` → **134 проверки, все проходят**, два
прогона подряд). Макет сайта — придуманная страница (`tests/mock/`), а не копия настоящей: номер комнаты слева
вверху, QR на canvas, плашка cookie (`role=dialog`) с «Accept all»/«Only necessary», плашка «скачай приложение»
поверх номера, поле с `autofocus` + `focus()` из скрипта, ссылки на свой раздел / чужой сайт / `_blank`, кнопка
только внутри canvas, `<video>`, `AudioContext`, WebSocket (эхо), CSP-мета с nonce. Хост `justdancenow.com`
направлен на макет (`--host-resolver-rules`, самоподписанный сертификат), браузер представляется телевизором
Tizen 10, права виджета `<access origin="*">` изображает `--disable-web-security`.

Покрыто: заставка до готовности комнаты; обход фокуса на всех экранах кита; слой выполнился раньше первого
скрипта сайта; сайт увидел Windows Chrome/120 (auto), Chrome/131 (desktop), TV UA (tv → макет пишет «не
поддерживается», заставка сдаётся по таймауту); `platform`/`userAgentData`; cookie «только необходимые»;
IME-блок; WebSocket через обёртку; спрятанная плашка над номером; номер комнаты и QR найдены; рамка фокуса
обходит все кнопки сайта, OK нажимает `<button>` и `role=button`; ввод в поле только по OK; блок чужих
ссылок и `_blank`; меню по Назад и все его пункты; подсказка/помощь/цветные кнопки; курсор попадает в кнопку
внутри canvas; «Пропал интернет» → «Снова онлайн»; переход на свой раздел через загрузчик со слоем; «Новая
комната» меняет номер; «Выйти в меню» закрывает окно и возвращает главный экран; «Закрыть приложение»;
«Не открылось» при обрыве сети и «Повторить»; direct-режим с откатом на write; «Включаем звук» (подвешенный
AudioContext имитирует макет: в headless Chromium всплывающее окно получает активацию пользователя и автозапуск
не блокируется); маяки отладочной сборки (UA, WebSocket, кликабельные, video, canvas, номер, cookie, IME, звук,
текст страницы); ES5 (acorn) для слоя и кода ТВ; состав .wgt и config.xml.
`tools/probe_cdp.py` проверен против макета в локальном headless Chromium (нашёл и помог исправить падение
слоя при самой ранней вставке, до появления `<html>`).

**Не проверено:** настоящий сайт (вёрстка комнаты, canvas или DOM, видео/кодеки, реклама, требования к
браузеру, реакция сервера на HTTP User-Agent телевизора); телевизор (возврат из дочернего окна на главный
экран, питание/заставка, звук, производительность видео, поведение Navigation API, `replaceState` на чужой
адрес — у Songless работало).

Скриншоты: `dance/shots/01…17-*.png` (главный, «Как играть», настройки, заставка, «Включаем звук», комната с
подсказкой, рамка фокуса, заблокированная ссылка, меню, помощь, курсор, нет сети, снова онлайн, подтверждение
новой комнаты, журнал, «Не открылось», TV UA).

## 4. Известные риски

1. **Сайт может не пустить «неподдерживаемый» браузер.** Подмена UA меняет только то, что читают скрипты;
   заголовок HTTP `User-Agent` у XHR/загрузок поменять со страницы нельзя. Если сервер отдаёт другую страницу
   по заголовку — это видно в пробе B (plain, tizen UA) против A (plain, desktop UA). Обхода у нас тогда нет,
   кроме того, что сделает сам движок Tizen.
2. **Комната может быть canvas/WebGL-приложением** — тогда рамке не за что зацепиться; включается курсор
   (жёлтая). Если важная кнопка (например, «запустить песню» на экране) только в canvas, её позиция пойдёт в
   `site.js` как горячая клавиша.
3. **document.write** ломает некоторые сайты (у Songless — страница игры). Есть direct и auto, но на ТВ
   direct может оказаться без доступа к окну — тогда остаётся write.
4. **Видео танцора**: кодек/MSE на Tizen — в отчёте `mse isTypeSupported`/`video` будет видно.
5. **ToS Ubisoft**: оболочка открывает их сайт как есть, ничего не обходит и не распространяет, личное
   использование; но правила сайта могут запрещать автоматизированный доступ/модификацию страницы — мы только
   нажимаем «только необходимые cookie» и прячем плашку магазина, если она закрывает номер комнаты (обе вещи
   выключаются в настройках: «Плашка cookie: не трогать»; плашки — только при перекрытии).
6. Возврат из дочернего окна на главный экран на ТВ не проверялся (Songless при закрытии окна выходил из
   приложения целиком). Если после «Выйти в меню» экран чёрный — оставить в меню только «Закрыть приложение».

## 5. План первого запуска (домашний сервер, потом телевизор)

Команды — через инструмент Proxmox exec родительской сессии: `vmid: 100`, затем `docker exec a2s …`.
**Только ASCII**, `$` внутри двойных кавычек экранировать `\$`, длинное — в фоне (`docker exec -d`) и читать
отдельно. Файлы на сервер — только через GitHub (родитель сначала коммитит и пушит `dance/` в
`duntik/tizen_tv_games`, ветка `main`; если репозиторий приватный, `raw.githubusercontent.com` без токена не
отдаст файл — тогда выложить три файла в релиз/публичное место).

### 5.1 Забрать файлы
```sh
docker exec a2s sh -c "mkdir -p /a2s/jdn && cd /a2s/jdn && for f in tools/probe_cdp.py tools/beacon_server.py dist/room-bundle.js dist/TancuemJDN-debug.wgt; do curl -fsSL -m 60 -o \$(basename \$f) https://raw.githubusercontent.com/duntik/tizen_tv_games/main/dance/\$f || echo FAIL \$f; done; ls -la"
```

### 5.2 Headless Chromium с CDP на 9333
```sh
docker exec a2s sh -c "curl -s -m 5 http://127.0.0.1:9333/json/version | head -4"
```
Нет ответа — запустить так же, как в сессиях Songless (помощники `/a2s/sl/drv.py`, `/a2s/sl/h.py`), или:
```sh
docker exec -d a2s sh -c "chromium --headless=new --no-sandbox --remote-debugging-port=9333 --remote-debugging-address=127.0.0.1 --user-data-dir=/a2s/jdn/prof about:blank > /a2s/jdn/chrome.log 2>&1"
```
(имя бинарника может быть `chromium-browser`/`google-chrome` — `ls /usr/bin | grep -i chrom`).

### 5.3 Четыре пробы (каждая ~35 с, в фоне; потом читать summary)
```sh
docker exec -d a2s sh -c "cd /a2s/jdn && python3 probe_cdp.py --plain --ua desktop --wait 25 --out /a2s/jdn/A > /a2s/jdn/A.out 2>&1"
docker exec a2s sh -c "sleep 20; cat /a2s/jdn/A/summary.txt; tail -3 /a2s/jdn/A.out"
docker exec -d a2s sh -c "cd /a2s/jdn && python3 probe_cdp.py --plain --ua tizen --wait 25 --out /a2s/jdn/B > /a2s/jdn/B.out 2>&1"
docker exec a2s sh -c "sleep 20; cat /a2s/jdn/B/summary.txt"
docker exec -d a2s sh -c "cd /a2s/jdn && python3 probe_cdp.py --ua tizen --mode auto --wait 25 --keys Down,Down,Right,Enter,Back --out /a2s/jdn/C > /a2s/jdn/C.out 2>&1"
docker exec a2s sh -c "sleep 25; cat /a2s/jdn/C/summary.txt; head -90 /a2s/jdn/C/layer.log"
docker exec -d a2s sh -c "cd /a2s/jdn && python3 probe_cdp.py --ua tizen --mode tv --wait 25 --out /a2s/jdn/D > /a2s/jdn/D.out 2>&1"
docker exec a2s sh -c "sleep 20; cat /a2s/jdn/D/summary.txt"
```
Дополнительно (по необходимости):
```sh
docker exec a2s sh -c "cd /a2s/jdn/C && grep -c REQ network.log; grep '^WS' network.log; grep -v ' 200 ' network.log | grep RES | head; tail -20 console.log"
docker exec a2s sh -c "cd /a2s/jdn/C && python3 -c \"import re;h=open('page.html',encoding='utf-8').read();print(len(h));print(sorted(set(re.findall(r'<script[^>]+src=.([^ >]+)',h)))[:20])\" | head"
```
`summary.txt` уже ASCII и содержит грубую картинку экрана (яркость символами). Скриншоты PNG лежат в
`/a2s/jdn/<run>/` (посмотреть их можно, только если владелец откроет папку сам).

**Что смотреть и что делать дальше:**

| Наблюдение | Значит | Правка |
|---|---|---|
| A: `room` найден, B: нет / другой `title`/`text` | сайт различает ТВ по HTTP-заголовку | риск 1; проверить, хватает ли C (UA в скриптах) |
| B и D: «browser not supported» в `text`, C нормально | проверка UA в скриптах — подмена работает | оставить «авто» |
| `room: None`, но номер виден в `text` | эвристика номера не сработала | поправить `CODE_RE`/подсказки в `site.js` по `page.html` |
| `clickables: 0`, `canvases ≥ 1` | комната на canvas | курсор; координаты важных кнопок — в `site.js` |
| `cookie: not seen`, а в `text` есть про cookies | другой баннер | добавить его кнопку в `REJECT_IDS`/`REJECT_RE` |
| `ws: []` и много `FAIL` в network.log | блокировки/сертификаты | смотреть `network.log` |
| `mse isTypeSupported … false` для видео | кодек | на ТВ проверить реально (Tizen поддерживает больше, чем headless) |
| `sound: locked` | автозапуск звука запрещён | на ТВ должна появиться плашка «Включаем звук» |

### 5.4 Телевизор (отладочная сборка)
1. Приёмник журнала (на хосте HA OS сеть хоста, адрес 192.168.55.78; сборка `TancuemJDN-debug.wgt` уже
   нацелена на `http://192.168.55.78:8765`; другой адрес — пересобрать `python3 dance/build.py --debug http://IP:PORT`):
   ```sh
   docker exec -d a2s sh -c "cd /a2s/jdn && python3 beacon_server.py --port 8765 --log /a2s/jdn/tv.log > /a2s/jdn/beacon.out 2>&1"
   docker exec a2s sh -c "sleep 1; cat /a2s/jdn/beacon.out; curl -s -m 3 'http://127.0.0.1:8765/l?n=0&m=selftest' >/dev/null; tail -1 /a2s/jdn/tv.log"
   ```
2. Телевизор в сети и в режиме разработчика:
   ```sh
   docker exec a2s sh -c "cd /a2s/cli && timeout 25 ./apps2samsung-cli scan --plain 2>&1 | tail -6"
   ```
3. Установка:
   ```sh
   docker exec a2s sh -c "cd /a2s/cli && timeout 25 ./apps2samsung-cli install /a2s/jdn/TancuemJDN-debug.wgt --tv 192.168.55.160 --no-browser --yes --plain 2>&1 | tail -3"
   ```
4. Владелец на телевизоре: запустить «Танцуем» → главный экран → «Открыть комнату» → подождать номер →
   стрелка вниз пару раз (видна ли рамка) → Назад (меню) → «Продолжить» → на телефоне Join → код → выбрать
   песню → станцевать хоть полминуты (видео, звук, отклик) → Назад → «Выйти в меню» (вернулся ли главный
   экран, не чёрный ли) → снова «Открыть комнату» → Назад → «Закрыть приложение».
5. Читать журнал (по ходу):
   ```sh
   docker exec a2s sh -c "wc -l /a2s/jdn/tv.log; tail -80 /a2s/jdn/tv.log"
   docker exec a2s sh -c "grep -E 'fail|denied|error|rejected|blocked|splash off|ready|ua mode|room code|clickables|video|mse|ws (open|close)|power|screensaver|child closed' /a2s/jdn/tv.log | tail -60"
   ```
   Ключевые строки: `xhr 200` (сайт отдался приложению), `written` или `direct mode denied`, `layer start …
   ua=auto/true`, `splash off: room on screen` (или `timeout`), `room code=…`, `clickables N`, `video …
   rs=4 paused=false` во время танца, `power request SCREEN_NORMAL`, `screensaver off`, `child closed`.
6. После проверки поставить обычную сборку `TancuemJDN.wgt` (тот же id, без журнала) и остановить приёмник:
   ```sh
   docker exec a2s sh -c "cd /a2s/jdn && curl -fsSL -m 60 -o TancuemJDN.wgt https://raw.githubusercontent.com/duntik/tizen_tv_games/main/dance/dist/TancuemJDN.wgt && cd /a2s/cli && timeout 25 ./apps2samsung-cli install /a2s/jdn/TancuemJDN.wgt --tv 192.168.55.160 --no-browser --yes --plain 2>&1 | tail -3"
   docker exec a2s sh -c "for p in /proc/[0-9]*; do grep -q beacon_server \$p/cmdline 2>/dev/null && kill \${p#/proc/}; done; echo stopped"
   ```

## 6. Сборка и тесты
```sh
python3 dance/build.py                      # dist/TancuemJDN.wgt + dist/room-bundle.js
python3 dance/build.py --debug http://IP:PORT   # dist/TancuemJDN-debug.wgt
python3 dance/build.py --dev                # только src/room.gen.js + кит в src/ (для открытия с диска)
python3 dance/tests/test_dance.py           # ~2 мин; нужен root (макет на 127.0.0.1:443)
```
`dist/room-bundle.js` можно вставить в консоль настольного Chrome на justdancenow.com
(`window.__jdtvCfg={debug:true}` перед ним) — журнал будет в `window.__jdtv.buf`.

Лицензии: qrcode-generator 2.0.4 (MIT) — заголовок сохранён в `src/qrcode.js`. Своё всё остальное.
