/* Everything that guesses at justdancenow.com's page lives here. The real room page has NOT been seen by us
   (the sandbox cannot reach it), so these are heuristics written to be harmless when they find nothing.
   The debug report (probe.js) logs what they found, so the first real run tells us what to tighten. */
(function () {
  var S = T.site = { cookieState: 'not seen', nagsHidden: 0, lastRoom: null };

  function all(sel, root) {
    var l = (root || document).querySelectorAll(sel), out = [];
    for (var i = 0; i < l.length; i++) { if (!U.ours(l[i])) { out.push(l[i]); } }
    return out;
  }

  /* ---- room number + QR ----
     FAQ: the Dance Room number is shown in the top left of the screen, together with a QR code. */
  var CODE_RE = /^\d[\d\s]{2,8}\d$/;
  S.room = function () {
    var best = null, bs = -1e9;
    var els = all('body *');
    for (var i = 0; i < els.length && i < 4000; i++) {
      var e = els[i];
      if (e.children.length > 2) { continue; }
      var t = U.txt(e);
      if (!t || t.length > 12 || !CODE_RE.test(t)) { continue; }
      var digits = t.replace(/\s/g, '');
      if (digits.length < 4 || digits.length > 8) { continue; }
      var r = U.visible(e);
      if (!r) { continue; }
      var fs = parseFloat(getComputedStyle(e).fontSize) || 0;
      var ctx = U.txt(e.parentElement && e.parentElement.parentElement || e.parentElement).toLowerCase();
      var s = fs * 2 - r.top * 0.05 - r.left * 0.05 + (/room|salle|sala|raum|комнат/.test(ctx) ? 80 : 0) + (/room|code/i.test(e.id + ' ' + e.className) ? 80 : 0);
      if (s > bs) { bs = s; best = { el: e, code: digits }; }
    }
    var qr = S.qr();
    var res = { code: best ? best.code : null, codeEl: best ? best.el : null, qr: qr };
    S.lastRoom = res;
    return res;
  };
  S.qr = function () {
    var els = all('canvas,img,svg'), best = null, bs = -1e9;
    for (var i = 0; i < els.length; i++) {
      var e = els[i], r = U.visible(e);
      if (!r || r.width < 60 || r.width > 700) { continue; }
      if (Math.abs(r.width - r.height) > r.width * 0.12) { continue; }
      var attrs = (e.id + ' ' + (typeof e.className === 'string' ? e.className : '') + ' ' + (e.getAttribute('alt') || '') + ' ' + (e.getAttribute('src') || '')).toLowerCase();
      var s = (attrs.indexOf('qr') >= 0 ? 100 : 0) + (e.tagName === 'CANVAS' ? 10 : 0) - r.top * 0.02;
      if (attrs.indexOf('qr') < 0 && e.tagName === 'IMG') { continue; }
      if (s > bs) { bs = s; best = e; }
    }
    return best;
  };
  /* the room is up when a room number or a QR is on screen */
  S.ready = function () { var r = S.room(); return !!(r.code || r.qr); };

  /* ---- cookie banner: prefer «only necessary» / reject; never auto-accept ---- */
  var REJECT_IDS = ['#onetrust-reject-all-handler', '#didomi-notice-disagree-button', '#CybotCookiebotDialogBodyButtonDecline',
    '.ot-pc-refuse-all-handler', '[data-testid=uc-deny-all-button]', '#truste-consent-required'];
  var REJECT_RE = /^(only (strictly )?necessary|necessary only|use necessary|reject( all)?|decline( all)?|refuse( all)?|deny( all)?|continue without accepting|только необходимые|отклонить( все)?|отказаться|tout refuser|refuser|alle ablehnen|ablehnen|nur notwendige)/i;
  var BANNER_RE = /cookie|cookies|файлы cookie|куки/i;
  S.dismissCookies = function () {
    if (T.cfg.cookies === 'off') { S.cookieState = 'left alone (setting)'; return false; }
    var i, b;
    for (i = 0; i < REJECT_IDS.length; i++) {
      b = document.querySelector(REJECT_IDS[i]);
      if (b && U.visible(b)) { T.nav.fire(b); S.cookieState = 'rejected via ' + REJECT_IDS[i]; T.log('cookie: ' + S.cookieState); return true; }
    }
    var btns = all('button,a,[role=button],input[type=button],input[type=submit]');
    for (i = 0; i < btns.length; i++) {
      b = btns[i];
      var t = U.txt(b) || b.value || '';
      if (!REJECT_RE.test(t) || !U.visible(b)) { continue; }
      /* only inside something that talks about cookies */
      var p = b, near = false;
      for (var up = 0; up < 6 && p; up++) { p = p.parentElement; if (p && BANNER_RE.test(U.txt(p).slice(0, 2000))) { near = true; break; } }
      if (!near) { continue; }
      T.nav.fire(b);
      S.cookieState = 'clicked "' + U.short(t, 40) + '"';
      T.log('cookie: ' + S.cookieState);
      return true;
    }
    return false;
  };

  /* ---- «download our app» nags: hidden only if they cover the room number or the QR ---- */
  var STORE = 'a[href*="apps.apple.com"],a[href*="itunes.apple.com"],a[href*="play.google.com"],a[href^="macappstore:"]';
  S.hideNags = function () {
    var room = S.lastRoom || S.room();
    var targets = [];
    if (room.codeEl) { targets.push(U.rect(room.codeEl)); }
    if (room.qr) { targets.push(U.rect(room.qr)); }
    if (!targets.length) { return 0; }
    var links = all(STORE), n = 0;
    for (var i = 0; i < links.length; i++) {
      /* climb to the positioned box that floats over the page */
      var p = links[i], box = null;
      for (var up = 0; up < 8 && p && p !== document.body; up++) {
        var pos = getComputedStyle(p).position;
        if (pos === 'fixed' || pos === 'sticky' || pos === 'absolute') { box = p; if (pos !== 'absolute') { break; } }
        p = p.parentElement;
      }
      if (!box || box.getAttribute('data-jdtv-hidden')) { continue; }
      if (room.codeEl && box.contains(room.codeEl)) { continue; }
      if (room.qr && box.contains(room.qr)) { continue; }
      var br = U.visible(box);
      for (var j = 0; br && j < targets.length; j++) {
        if (U.overlap(br, targets[j])) {
          box.setAttribute('data-jdtv-hidden', '1');
          box.style.setProperty('display', 'none', 'important');
          n++; S.nagsHidden++;
          T.log('nag hidden over the room code/QR: ' + box.tagName + '#' + (box.id || ''));
          break;
        }
      }
    }
    return n;
  };
})();
