# Changelog

All notable changes to this game are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.1.0] — 2027-01-01

Smooth on weaker TVs (the gallery lagged badly on an LG webOS TV).

- The field — targets, their hit animations, the effects of the shots and the crosshairs — is drawn on one canvas by
  one animation loop, at a lower resolution than the screen (1280 × 720, 960 × 540 or 768 × 432 by the graphics
  level), instead of a DOM layer per target and per spark (inline SVG with drop-shadow filters, wings flapping inside
  them, a CSS animation per effect: 60–90 compositor layers, 10–13 megapixels). The pictures are the same, drawn
  once into sprites (the birds with 8 frames of their wings); the hit animations and effects follow the same
  keyframes; effects come from a fixed pool; no allocation per frame.
- The booth's 50 bulbs blink from one timer twice a second instead of 50 endless CSS animations; below «high» nothing
  in the background moves; the tin gallery's rail stripes move on the canvas; the plates' bump and shake are a few
  timed steps below «high».
- Settings: «Graphics» — auto (default), high, low, minimum, remembered. Auto starts at low on an LG / Samsung TV and
  at high in a browser, and steps down by itself when frames come slowly. At minimum the field is drawn 30 times a
  second, with about half the shards and feathers.
- A frame counter for testing: press 0 three times (or Blue) on the remote.
- The TV posts a small frame-time record (fps per scene, the quality level, the browser; nothing personal) to its own
  hub: `http://<TV>:8819/perf` on LG (party/server.py, the .tpk shell and the LG service answer it; an older hub
  doesn't, and the TV stops posting).
- tests/perf.py: a frame-time harness (headless Chromium, CPU throttled, no GPU or an emulated one, four phones aiming
  at 30 Hz and shooting); the figures are in NOTES.md.

## [1.0.0] — 2027-01-01

First release.

- A fairground shooting gallery for 1–4 players: a crosshair of each player's colour on the TV, moved from the
  phone (party 1.8 `aim` view) with the touchpad (relative, with acceleration) or the gyro (turn and tilt the phone,
  calibrated on the middle of the screen); a big «Fire!» button, a tap on the pad shoots too.
- Four scenes, one per round: ducks over the reeds, clay pigeons over a prairie, bottles on saloon shelves, tin
  targets on the rails of a booth; golden targets (×5), penalty targets (the dove, the pigeon, the cat, the cardboard
  lady), targets from a seeded schedule that gets busier through the round.
- Streaks (×2 from the 3rd hit in a row up to ×5), a six-round cylinder with reload (the button, the trigger or a
  shake), accuracy, best streak and reaction time, round results, a podium, the evening's score.
- Rounds of 45 or 60 s, 2–6 rounds, ammo on or off, a shooter on the TV remote (the Magic Remote pointer or the
  arrows), touchpad only; a host on a phone, spectators with reactions; a TV or phone restart keeps the round.
- Synthesised sounds, English and Russian, English on first start.

### По-русски

Первый выпуск.

- Ярмарочный тир на 1–4 стрелков: у каждого на экране прицел своего цвета, а ведёт его телефон (вид `aim` из party
  1.8) — тачпадом (относительно, с ускорением) или гироскопом (поворотом и наклоном телефона, с калибровкой по
  середине экрана); большая кнопка «Огонь!», тап по тачпаду тоже стреляет.
- Четыре сцены, по одной на раунд: утки над камышами, тарелочки над прерией, бутылки на полках салуна, жестяные
  мишени на рельсах; золотые мишени (×5), запретные (голубь, живой голубь, кот, картонная дама), мишени по
  расписанию из зерна, к концу раунда их больше.
- Серии (×2 с третьего попадания подряд и до ×5), барабан на шесть патронов с перезарядкой (кнопкой, курком или
  встряхиванием), точность, лучшая серия и время реакции, итоги раунда, пьедестал, счёт за вечер.
- Раунды по 45 или 60 с, 2–6 раундов, патроны вкл/выкл, стрелок с пульта (указка Magic Remote или стрелки), только
  тачпад; ведущий на телефоне, зрители с реакциями; перезапуск телевизора или телефона не прерывает раунд.
- Синтезированные звуки, английский и русский, при первом запуске — английский.

[1.0.0]: https://github.com/duntik/tizen_game_tir/releases/tag/v1.0.0
