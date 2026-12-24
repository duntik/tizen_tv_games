/* Guards that must be in place before the site runs:
   - IME: a site-focused text field opens the TV's system keyboard, which then owns the remote. Site code may not
     focus text fields; only an explicit OK on a field (nav.js) does, through T.guard.focusField().
   - Links that leave the site (store pages, social networks, new windows) are blocked with a toast: on a TV they
     would strand the user in a page without our layer.
   - Same-site page loads go through the loader so the new page gets this layer too (write mode). */
(function () {
  var G = T.guard = { allow: false, blocked: 0, offsite: 0 };
  var HOST = /(^|\.)justdancenow\.com$/i;

  function isText(e) {
    if (!e || !e.tagName) { return false; }
    if (e.tagName === 'TEXTAREA') { return true; }
    if (e.isContentEditable) { return true; }
    if (e.tagName !== 'INPUT') { return false; }
    return ['text', 'search', 'email', 'password', 'tel', 'url', 'number', ''].indexOf(String(e.type || '').toLowerCase()) >= 0;
  }
  G.isText = isText;

  function patchFocus(proto) {
    if (!proto || !proto.focus) { return; }
    var raw = proto.focus;
    proto.focus = function () {
      if (!G.allow && isText(this) && !U.ours(this)) {
        G.blocked++;
        if (G.blocked <= 5) { T.log('ime: blocked site focus() on ' + this.tagName + '#' + (this.id || '') + ' name=' + (this.name || '')); }
        return;
      }
      return raw.apply(this, arguments);
    };
  }
  patchFocus(window.HTMLInputElement && HTMLInputElement.prototype);
  patchFocus(window.HTMLTextAreaElement && HTMLTextAreaElement.prototype);

  /* autofocus attributes and other focus paths do not call focus(): undo them as they happen */
  document.addEventListener('focusin', function (ev) {
    var e = ev.target;
    if (G.allow || G.editing === e || !isText(e) || U.ours(e)) { return; }
    G.blocked++;
    if (G.blocked <= 5) { T.log('ime: blurred site field ' + e.tagName + '#' + (e.id || '')); }
    try { e.blur(); } catch (x) {}
  }, true);

  /* explicit user choice: OK on a text field */
  G.focusField = function (e) {
    G.allow = true;
    try { e.focus(); } catch (x) {}
    G.allow = false;
    G.editing = e;
    T.log('ime: user opened field ' + e.tagName + '#' + (e.id || ''));
  };
  G.endField = function () {
    var e = G.editing;
    G.editing = null;
    if (e) { try { e.blur(); } catch (x) {} }
  };
  document.addEventListener('focusout', function (ev) { if (ev.target === G.editing) { G.editing = null; } }, true);

  function sameSite(u) {
    try { var a = document.createElement('a'); a.href = u; return HOST.test(a.hostname) && /^https?:$/.test(a.protocol); } catch (x) { return false; }
  }
  G.sameSite = sameSite;
  function blockOffsite(url, why) {
    G.offsite++;
    T.log('blocked ' + why + ': ' + url);
    if (T.ui && T.ui.toast) { T.ui.toast('Эта ссылка открывается на телефоне, не на телевизоре'); }
  }

  /* window.open: the site may open store pages or popups */
  var rawOpen = window.open;
  window.open = function (u) {
    if (window.__jdtvAllowOpen) { return rawOpen.apply(window, arguments); }
    blockOffsite(String(u), 'window.open');
    return null;
  };

  /* clicks on links: target=_blank or another host */
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a || U.ours(a) || ev.defaultPrevented) { return; }
    var href = a.href;
    if (/^(javascript:|#)/i.test(a.getAttribute('href') || '')) { return; }
    if (!sameSite(href) || (a.target && a.target !== '_self')) {
      ev.preventDefault();
      blockOffsite(href, 'link');
    }
  }, true);

  /* page loads (Navigation API, Chromium 102+; the TV engine has it). Off-site: block. Same-site full loads in
     write mode: hand to the loader so the next page gets the layer before its own scripts. */
  if (window.navigation && navigation.addEventListener) {
    try {
      navigation.addEventListener('navigate', function (e) {
        try {
          var url = e.destination.url;
          if (window.__jdtvPass || e.hashChange || e.downloadRequest || e.destination.sameDocument || !e.cancelable) { return; }
          if (!sameSite(url)) { e.preventDefault(); blockOffsite(url, 'navigation'); return; }
          if (T.written && T.hasParent()) {
            e.preventDefault();
            T.log('navigation to ' + url + ' -> loader');
            T.nav(url);
          }
        } catch (x) {}
      });
    } catch (x) {}
  }
})();
