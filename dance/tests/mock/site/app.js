/* MOCK site script (test double). Plain ES5 like an old-school site. */
(function () {
  window.__mockClicks = [];
  window.__mockPad = [];
  function rec(ev) { var t = ev.currentTarget; window.__mockClicks.push(t.id); }
  var lo = document.getElementById('loading'); if (lo) { lo.parentNode.removeChild(lo); }
  if (/Tizen|SMART-TV/i.test(navigator.userAgent)) {
    document.body.innerHTML = '<div id="unsupported">Sorry, this browser is not supported (mock).</div>';
    window.__mockUnsupported = true;
    return;
  }
  var b = document.body;
  b.insertAdjacentHTML('beforeend',
    '<div class="top"><div class="room-label">Party room</div><div id="room-number">' + window.__mockRoom + '</div></div>' +
    '<canvas id="qr" class="qr-code" width="240" height="240"></canvas>' +
    '<div id="ws-status">ws: connecting</div>' +
    '<input id="name" autofocus placeholder="Your name">' +
    '<div class="btns">' +
    '<button id="btn-songs">Songs</button><button id="btn-settings">Settings</button>' +
    '<div id="btn-full" class="btn" role="button" tabindex="0">Fullscreen</div><br>' +
    '<a id="lnk-songs" class="btn" href="/songs">All songs</a>' +
    '<a id="lnk-ext" class="btn" href="https://example.org/">Partner site</a>' +
    '<a id="lnk-blank" class="btn" href="https://justdancenow.com/x" target="_blank">New tab</a>' +
    '</div>' +
    '<video id="v" muted playsinline></video>' +
    '<canvas id="pad" width="560" height="300"></canvas>' +
    '<div id="cookie-banner" role="dialog"><p>This mock uses cookies to remember you.</p>' +
    '<button id="ck-accept">Accept all</button><button id="ck-necessary">Only necessary</button></div>');
  var ids = ['btn-songs', 'btn-settings', 'btn-full', 'ck-accept', 'ck-necessary'];
  for (var i = 0; i < ids.length; i++) { document.getElementById(ids[i]).addEventListener('click', rec); }
  document.getElementById('ck-accept').addEventListener('click', function () { window.__mockCookie = 'all'; hideBanner(); });
  document.getElementById('ck-necessary').addEventListener('click', function () { window.__mockCookie = 'necessary'; hideBanner(); });
  function hideBanner() { var c = document.getElementById('cookie-banner'); c.parentNode.removeChild(c); }
  /* QR: a fake pattern */
  var q = document.getElementById('qr').getContext('2d');
  for (var y = 0; y < 24; y++) { for (var x = 0; x < 24; x++) { if ((x * 7 + y * 13 + x * y) % 3 === 0) { q.fillStyle = '#000'; q.fillRect(x * 10, y * 10, 10, 10); } } }
  /* a control that exists only as pixels in a canvas */
  var pad = document.getElementById('pad'), pc = pad.getContext('2d');
  pc.fillStyle = '#e94'; pc.fillRect(180, 90, 200, 120); pc.fillStyle = '#000'; pc.font = '30px sans-serif'; pc.fillText('PLAY', 245, 160);
  pad.addEventListener('click', function (ev) {
    var r = pad.getBoundingClientRect();
    window.__mockPad.push([Math.round(ev.clientX - r.left), Math.round(ev.clientY - r.top)]);
  });
  /* the site grabs the keyboard focus for its text field (on a TV this would open the system keyboard) */
  setTimeout(function () { document.getElementById('name').focus(); window.__mockFocusTried = true; }, 400);
  /* an app-store nag that slides over the room number after a while */
  setTimeout(function () {
    b.insertAdjacentHTML('beforeend', '<div id="nag">Get the phone app: <a href="https://apps.apple.com/app/id0">App Store</a></div>');
  }, 1500);
  /* sound: created at load, so it starts suspended under an autoplay policy */
  try { window.__mockAudio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
  /* headless Chromium here grants the popup a user activation, so the autoplay block is simulated on request */
  if (window.__mockSuspend && window.__mockAudio) { window.__mockAudio.suspend(); }
  /* WebSocket */
  var ws = new WebSocket('wss://justdancenow.com/ws');
  window.__mockWs = ws;
  ws.onopen = function () { document.getElementById('ws-status').textContent = 'ws: open'; ws.send('hello ' + window.__mockRoom); };
  ws.onmessage = function (ev) { window.__mockEcho = ev.data; document.getElementById('ws-status').textContent = 'ws: ' + ev.data; };
  ws.onclose = function () { document.getElementById('ws-status').textContent = 'ws: closed'; window.__mockWsClosed = true; };
  window.__mockReady = true;
})();
