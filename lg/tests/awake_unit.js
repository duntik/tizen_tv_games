/* Unit tests of the keep-awake window and the media keep-alive (lg/common/lgawake.js) with a fake clock and a fake
 * document. Run: node lg/tests/awake_unit.js   (any Node; exit code 1 on a failure) */
'use strict';
var path = require('path');
var A = require(path.join(__dirname, '..', 'common', 'lgawake.js'));
var fails = 0;
function check(c, label, extra) {
  console.log((c ? '  PASS  ' : '  FAIL  ') + label + (c ? '' : ' -- ' + JSON.stringify(extra)));
  if (!c) { fails++; }
}
var MIN = 60000, T = 1000000;
function clock() { var c = { t: T }; c.now = function () { return c.t; }; return c; }

/* ---------------------------------------------------------------- the window */
(function () {
  var c = clock(), lines = [], changes = [];
  var w = new A.Window({ now: c.now, log: function (s) { lines.push(s); }, onChange: function (on, why) { changes.push([on, why]); } });
  check(!w.active() && !w.tick() && w.status().lastHumanAgo === null, 'nobody yet: not awake');
  w.game('new screen on the phones');
  check(!w.active() && lines.length === 1 && /ignored/.test(lines[0]), 'a game event alone does not open the window (and is logged)');
  c.t += 20000; w.game('again');
  check(lines.length === 1, '...logged at most once a minute');
  w.human('phone: answer');
  check(w.active() && w.status().why === 'phone: answer' && w.status().starts === 1 && changes.length === 1 && changes[0][0] === true, 'a phone answer opens the window', w.status());
  check(/window start \(phone: answer\)/.test(lines[lines.length - 1]), 'window start logged');
  c.t += 9 * MIN;
  check(w.tick() && Math.round(w.status().leftMs / 1000) === 60, '9 min later: still awake, 1 min left', w.status());
  w.human('remote key 13');
  c.t += 9 * MIN;
  check(w.tick(), 'a remote key extends it: 18 min after the start, still awake');
  w.game('new round');
  c.t += 59 * 1000;
  check(w.tick(), '9:59 after the last human action: awake');
  c.t += 1000;
  check(!w.tick() && w.status().ends === 1 && /window end/.test(lines[lines.length - 1]) && changes[changes.length - 1][0] === false,
        'exactly 10 min after the last human action: window over (a game event in between did not extend it)', w.status());
  var n = lines.length;
  w.tick(); w.tick();
  check(lines.length === n && w.status().ends === 1, 'the end is logged once');
  check(w.status().humans === 2 && w.status().kinds.phone === 1 && w.status().kinds.remote === 1, 'humans counted by kind', w.status().kinds);
})();

(function () {
  var c = clock();
  var w = new A.Window({ now: c.now });
  w.seen(c.t - 11 * MIN, 'phone (hub)');
  check(!w.active(), 'a phone action 11 min ago (from the service) does not open the window');
  w.seen(c.t - MIN, 'phone (hub)');
  check(w.active() && w.status().lastHumanAgo === MIN && w.status().humans === 0, 'one 1 min ago does, without being counted again', w.status());
  w.seen(c.t - 5 * MIN, 'older');
  check(w.status().lastHumanAgo === MIN, 'an older timestamp never moves the window back');
  w.seen(c.t + 60000, 'future');
  check(w.status().lastHumanAgo === MIN, 'a timestamp from the future is ignored');
  c.t += 8 * MIN + 59000;
  check(w.tick(), '9:59 after the phone action: awake');
  c.t += 1000;
  check(!w.tick(), '10 min after the phone action: over');
  w.human('phone: new player');
  check(w.active() && w.status().starts === 2, 'a new player opens it again');
})();

(function () {
  var c = clock();
  var w = new A.Window({ now: c.now, windowMs: 30000 });
  w.human('x');
  c.t += 29999; check(w.tick(), 'windowMs is honoured (29.999 s of 30)');
  c.t += 1; check(!w.tick(), '...and over at 30 s');
})();

/* ---------------------------------------------------------------- the media keep-alive with a fake document */
function fakeDoc() {
  var d = { kids: [], made: 0 };
  function Video() {
    this.style = {}; this.attrs = {}; this.listeners = {}; this.paused = true; this.currentTime = 0; this.readyState = 0; this.parentNode = null;
    this.playCalls = 0; this.loads = 0; this.childNodes = []; this.firstChild = null;
  }
  Video.prototype.appendChild = function (c) { this.childNodes.push(c); this.firstChild = this.childNodes[0]; };
  Video.prototype.removeChild = function (c) { this.childNodes.splice(this.childNodes.indexOf(c), 1); this.firstChild = this.childNodes[0] || null; };
  Video.prototype.setAttribute = function (k, v) { this.attrs[k] = v; };
  Video.prototype.removeAttribute = function (k) { delete this.attrs[k]; if (k === 'src') { this.src = ''; } };
  Video.prototype.addEventListener = function (k, f) { (this.listeners[k] = this.listeners[k] || []).push(f); };
  Video.prototype.fire = function (k) { (this.listeners[k] || []).forEach(function (f) { f(); }); };
  Video.prototype.play = function () { this.playCalls++; this.paused = false; var self = this; return { then: function (ok) { ok(); self.fire('playing'); } }; };
  Video.prototype.pause = function () { this.paused = true; };
  Video.prototype.load = function () { this.loads++; };
  d.createElement = function (tag) { d.made++; var v = new Video(); v.tag = tag; return v; };
  d.body = { appendChild: function (v) { d.kids.push(v); v.parentNode = d.body; }, removeChild: function (v) { d.kids.splice(d.kids.indexOf(v), 1); v.parentNode = null; } };
  return d;
}
(function () {
  var c = clock(), d = fakeDoc(), lines = [];
  var m = new A.Media({ document: d, src: 'lg-awake.mp4', now: c.now, log: function (s) { lines.push(s); } });
  check(!m.status().on && d.kids.length === 0, 'media: off at first, no element');
  m.start('phone: answer');
  var v = d.kids[0];
  check(m.status().on && v && v.tag === 'video' && v.muted && v.loop && v.src === 'lg-awake.mp4' && v.playCalls === 1 && m.status().playing,
        'media: on = a muted looping video playing', m.status());
  check(v.style.width === '100vw' && v.style.height === '100vh' && v.style.opacity === '0.01' && v.style.pointerEvents === 'none' && v.style.position === 'fixed',
        'media: full window, opacity 0.01, no pointer events', v.style);
  m.start('again');
  check(d.kids.length === 1 && m.status().starts === 1, 'media: start twice = one element');
  v.currentTime = 1; m.check(); c.t += 5000; v.currentTime = 2; m.check();
  check(m.status().stalls === 0, 'media: progressing clip is left alone');
  c.t += 16000; m.check();
  check(m.status().stalls === 1 && v.playCalls === 2, 'media: a clip standing still for 15 s is played again', m.status());
  v.error = { code: 4, message: 'unsupported' }; v.fire('error');
  check(d.kids.length === 0 && m.status().errors === 1 && /error 4/.test(m.status().lastError), 'media: an error drops the element', m.status());
  c.t += 10000; m.check();
  check(d.kids.length === 0, 'media: no retry before 30 s');
  c.t += 21000; m.check();
  check(d.kids.length === 1 && d.made === 2, 'media: retried after 30 s');
  c.t += 60000;
  m.stop('window over');
  check(!m.status().on && d.kids.length === 0 && m.status().stops === 1 && m.status().playedMs === 112000, 'media: stop removes the element and frees the decoder', m.status());
  m.stop('twice');
  check(m.status().stops === 1, 'media: stop twice = once');
  var t = new A.Media({ document: fakeDoc(), size: 'tiny' });
  t.start('x');
  check(t.doc.kids[0].style.width === '16px', 'media: size tiny is 16 px');
  var srcs = t.doc.kids[0].childNodes.map(function (x) { return x.src + ' ' + x.type; });
  check(srcs.join(',') === 'lg-awake.mp4 video/mp4,lg-awake.webm video/webm', 'media: default clip = MP4 (H.264) first, WebM fallback', srcs);
  t.stop('x');
  check(t.doc.kids.length === 0, 'media: stop with sources');
  check(lines.some(function (s) { return /media keep-alive on/.test(s); }) && lines.some(function (s) { return /media keep-alive off/.test(s); }), 'media: on/off logged');
})();

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
