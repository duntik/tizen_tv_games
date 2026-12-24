/* Our own layer over the site: splash, hint bar, toast, Back menu, «Как подключиться», network screen,
   sound gate. All of it is ours (class .jdtv), drawn above the page, and owns the remote while open. */
(function () {
  var UI = T.ui = { panel: null };
  var el = U.el;
  var splash = null, hintBar = null, toastEl = null, layer = null;

  function caps(parent, list) {
    var row = el('div', 'jdtv-keys', null, parent);
    list.forEach(function (k) {
      var h = el('span', 'jdtv-key', null, row);
      el('b', 'jdtv-cap' + (k[2] ? ' jdtv-cap--' + k[2] : ''), k[0], h);
      el('span', null, k[1], h);
    });
    return row;
  }
  UI.KEYS = [['Назад', 'меню'], ['', 'новая комната', 'red'], ['', 'подсказка', 'green'], ['', 'курсор', 'yellow'], ['', 'как подключиться', 'blue']];

  /* ---------- splash ---------- */
  UI.splash = function () {
    if (splash) { return; }
    splash = el('div', 'jdtv jdtv-splash', null, U.host());
    var b = el('div', 'jdtv-splash-in', null, splash);
    var eq = el('div', 'jdtv-eq', null, b);
    for (var i = 0; i < 5; i++) { el('i', null, null, eq); }
    el('div', 'jdtv-splash-title', 'Танцуем', b);
    UI.splashMsg = el('div', 'jdtv-splash-msg', 'Открываем комнату…', b);
    el('div', 'jdtv-splash-note', 'работает через justdancenow.com', b);
  };
  UI.splashOn = function () { return !!splash; };
  UI.hideSplash = function (why) {
    if (!splash) { return; }
    T.log('splash off: ' + why + ' after ' + (Date.now() - T.t0) + 'ms');
    var s = splash; splash = null;
    s.className += ' is-out';
    setTimeout(function () { if (s.parentNode) { s.parentNode.removeChild(s); } }, 300);
    if (T.cfg.hint !== false) { setTimeout(function () { UI.hint(true); }, 400); }
  };

  /* ---------- toast ---------- */
  var toastT = 0;
  UI.toast = function (text) {
    if (!toastEl) { toastEl = el('div', 'jdtv jdtv-toast', null, U.host()); }
    toastEl.textContent = text;
    toastEl.className = 'jdtv jdtv-toast is-on';
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.className = 'jdtv jdtv-toast'; }, 3200);
  };

  /* ---------- hint bar: how phones join + key caps, hides by itself ---------- */
  var hintT = 0;
  UI.hint = function (on) {
    if (!hintBar) {
      hintBar = el('div', 'jdtv jdtv-hint', null, U.host());
      UI.hintText = el('div', 'jdtv-hint-text', null, hintBar);
      caps(hintBar, UI.KEYS);
    }
    if (on === undefined) { on = hintBar.className.indexOf('is-on') < 0; }
    var room = T.site.lastRoom || {};
    UI.hintText.textContent = 'На телефоне: Just Dance Now → Join → сканируй код' + (room.code ? ' или введи номер ' + room.code : '');
    hintBar.className = 'jdtv jdtv-hint' + (on ? ' is-on' : '');
    clearTimeout(hintT);
    if (on) { hintT = setTimeout(function () { UI.hint(false); }, 25000); }
    T.log('hint ' + (on ? 'on' : 'off'));
  };
  UI.hintOn = function () { return !!hintBar && hintBar.className.indexOf('is-on') >= 0; };

  /* ---------- panels (menu, help, network, confirm, sound): one at a time, focus inside ---------- */
  function openPanel(name, build, opts) {
    UI.close();
    if (UI.hintOn()) { UI.hint(false); }
    if (toastEl) { clearTimeout(toastT); toastEl.className = 'jdtv jdtv-toast'; }
    layer = el('div', 'jdtv jdtv-layer' + (opts && opts.cls ? ' ' + opts.cls : ''), null, U.host());
    var box = el('div', 'jdtv-panel', null, layer);
    var P = { name: name, box: box, btns: [], i: 0, onBack: opts && opts.onBack };
    P.btn = function (label, fn, note) {
      var b = el('div', 'jdtv-btn', null, P.buttons);
      el('span', null, label, b);
      if (note) { el('small', null, note, b); }
      b.fn = fn;
      P.btns.push(b);
      return b;
    };
    build(P, box);
    UI.panel = P;
    UI.paint();
    N().draw();
    T.log('panel ' + name);
    return P;
  }
  function N() { return T.nav; }
  UI.covering = function () { return !!UI.panel || !!splash; };
  UI.close = function () {
    if (layer && layer.parentNode) { layer.parentNode.removeChild(layer); }
    layer = null; UI.panel = null;
    if (T.nav) { T.nav.draw(); }
  };
  UI.paint = function () {
    var P = UI.panel;
    if (!P) { return; }
    for (var i = 0; i < P.btns.length; i++) { P.btns[i].className = 'jdtv-btn' + (i === P.i ? ' is-focus' : ''); }
  };
  UI.focusBtn = function (label) {
    var P = UI.panel;
    for (var i = 0; P && i < P.btns.length; i++) { if (P.btns[i].textContent.indexOf(label) === 0) { P.i = i; } }
    UI.paint();
  };
  UI.key = function (k) {
    var P = UI.panel;
    if (k === K.UP || k === K.LEFT) { P.i = Math.max(0, P.i - 1); UI.paint(); }
    else if (k === K.DOWN || k === K.RIGHT) { P.i = Math.min(P.btns.length - 1, P.i + 1); UI.paint(); }
    else if (k === K.OK) { var b = P.btns[P.i]; if (b && b.fn) { b.fn(); } }
    else if (K.isBack(k)) { if (P.onBack) { P.onBack(); } else { UI.close(); } }
  };

  UI.menu = function () {
    openPanel('menu', function (P, box) {
      el('div', 'jdtv-eyebrow', 'Танцуем', box);
      el('div', 'jdtv-title', 'Меню', box);
      var room = T.site.room();
      el('div', 'jdtv-text', room.code ? 'Комната ' + room.code + ' — телефоны остаются подключёнными, пока ты в меню.' : 'Комната открыта — телефоны остаются подключёнными, пока ты в меню.', box);
      P.buttons = el('div', 'jdtv-buttons', null, box);
      P.btn('Продолжить', function () { UI.close(); });
      P.btn('Новая комната', function () { UI.confirmReload(); }, 'телефоны подключатся заново');
      P.btn('Как подключиться', function () { UI.help(); });
      P.btn('Выйти в меню', function () { UI.close(); T.toMenu(); }, 'главный экран «Танцуем»');
      P.btn('Закрыть приложение', function () { UI.close(); T.exit(); });
      caps(box, [['▲ ▼', 'выбор'], ['OK', 'нажать'], ['Назад', 'продолжить']]);
    });
  };
  UI.confirmReload = function () {
    openPanel('confirm', function (P, box) {
      el('div', 'jdtv-title', 'Новая комната?', box);
      el('div', 'jdtv-text', 'Страница откроется заново, номер комнаты может смениться. Телефонам придётся подключиться ещё раз.', box);
      P.buttons = el('div', 'jdtv-buttons jdtv-buttons--row', null, box);
      P.btn('Нет', function () { UI.close(); });
      P.btn('Да, новая', function () { UI.close(); T.reload(); });
      caps(box, [['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'отмена']]);
    });
  };
  UI.help = function () {
    openPanel('help', function (P, box) {
      var room = T.site.room();
      el('div', 'jdtv-eyebrow', 'Как подключиться', box);
      el('div', 'jdtv-title', room.code ? 'Комната ' + room.code : 'Подключаем телефоны', box);
      var steps = el('ol', 'jdtv-steps', null, box);
      el('li', null, 'Поставь на телефон приложение Just Dance Now (App Store или Google Play).', steps);
      el('li', null, 'Открой его и нажми «Join».', steps);
      el('li', null, room.code ? 'Наведи камеру на код на экране или введи номер ' + room.code + '.' : 'Наведи камеру на код на экране или введи номер комнаты — он в левом верхнем углу.', steps);
      el('li', null, 'Песню выбирают на телефоне. Держи телефон в правой руке и повторяй за танцором, как в зеркале.', steps);
      el('div', 'jdtv-small', 'Игроков сколько угодно — каждый со своим телефоном. Песни, подписка и реклама — от Ubisoft.', box);
      P.buttons = el('div', 'jdtv-buttons', null, box);
      P.btn('Понятно', function () { UI.close(); });
      caps(box, [['OK', 'закрыть'], ['Назад', 'закрыть']]);
    }, { cls: 'jdtv-layer--help' });
  };

  /* ---------- network ---------- */
  UI.net = function (state) {
    if (state === 'ok') { if (UI.panel && UI.panel.name === 'net') { UI.close(); } return; }
    openPanel('net', function (P, box) {
      if (state === 'offline') {
        el('div', 'jdtv-eyebrow jdtv-eyebrow--bad', 'Нет связи', box);
        el('div', 'jdtv-title', 'Пропал интернет', box);
        el('div', 'jdtv-text', 'Ждём, когда связь вернётся. Проверь Wi-Fi или кабель телевизора.', box);
        P.buttons = el('div', 'jdtv-buttons', null, box);
        P.btn('Повторить', function () { UI.close(); T.reload(); }, 'открыть комнату заново');
        P.btn('Выйти в меню', function () { UI.close(); T.toMenu(); });
      } else {
        el('div', 'jdtv-eyebrow', 'Связь вернулась', box);
        el('div', 'jdtv-title', 'Снова онлайн', box);
        el('div', 'jdtv-text', 'Если телефоны отключились или экран завис — открой комнату заново.', box);
        P.buttons = el('div', 'jdtv-buttons', null, box);
        P.btn('Продолжить', function () { UI.close(); });
        P.btn('Новая комната', function () { UI.close(); T.reload(); });
      }
      caps(box, [['▲ ▼', 'выбор'], ['OK', 'нажать']]);
    }, { onBack: function () { if (state === 'offline') { UI.close(); T.toMenu(); } else { UI.close(); } } });
  };

  /* ---------- sound gate ---------- */
  UI.soundGate = function () {
    if (T.cfg.debug) { T.log('sound gate requested'); }
    if (UI.panel || splash) { UI.soundPending = true; return; }
    UI.soundPending = false;
    if (!T.probe.locked()) { return; }
    openPanel('sound', function (P, box) {
      el('div', 'jdtv-title', 'Включаем звук', box);
      el('div', 'jdtv-text', 'Телевизор просит одно нажатие, чтобы сайт мог играть музыку.', box);
      P.buttons = el('div', 'jdtv-buttons', null, box);
      P.btn('Нажми OK', function () { T.probe.unlock(); UI.close(); });
    }, { cls: 'jdtv-layer--light', onBack: function () { T.probe.unlock(); UI.close(); } });
  };

  T.onStart(function () {
    var st = document.createElement('style');
    st.className = 'jdtv';
    st.textContent = T.css || '';
    U.host().appendChild(st);
    UI.splash();
  });
})();
