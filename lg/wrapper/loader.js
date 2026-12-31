/* loader.js — the first page of an LG package with phones (index.html). It shows the launch colour, starts the
 * app's JS service (the Party Hub on the TV), chooses the hub and opens the game (game/index.html):
 *   mode 'auto' (default): the TV's own hub if the service starts and has a LAN address, else the cloud hub
 *                          (LG_INFO.cloud, baked in at build time), else none (the game's remote-only modes work)
 *   mode 'tv' / 'cloud' / 'off': only that one
 * The mode: launch parameter {"hub": "auto|tv|cloud|off"} (stored) > localStorage 'lg.mode' > LG_INFO.mode.
 * A launch parameter {"cloud": "https://…"} sets (and stores) the cloud hub. ES5. */
(function (window) {
  'use strict';
  var INFO = window.LG_INFO || {}, LGB = window.LG, done = false, t0 = Date.now();
  function ls(k, v) { try { if (v === undefined) { return window.localStorage.getItem(k); } if (v === null) { window.localStorage.removeItem(k); } else { window.localStorage.setItem(k, v); } } catch (e) { return null; } return null; }
  var lp = LGB ? LGB.launchParams() : {};
  if (lp.hub) { ls('lg.mode', String(lp.hub)); }
  if (lp.cloud !== undefined) { ls('lg.cloud', lp.cloud ? String(lp.cloud).replace(/\/+$/, '') : null); }
  var mode = ls('lg.mode') || INFO.mode || 'auto';
  var cloud = ls('lg.cloud') || INFO.cloud || null;

  function go(hub, why) {
    if (done) { return; }
    done = true;
    hub = hub || { via: 'none', url: null };
    hub.why = why; hub.at = Date.now(); hub.ms = Date.now() - t0;
    ls('lg.hub', JSON.stringify(hub));
    if (window.console) { window.console.log('[lg] hub ' + JSON.stringify(hub)); }
    window.location.replace('game/index.html');
  }
  function useCloud(why) {
    if (cloud && mode !== 'tv') { go({ via: 'cloud', url: cloud }, why); } else { go(null, why); }
  }
  if (mode === 'off') { go(null, 'mode off'); return; }
  if (mode === 'cloud' || !LGB || !LGB.hasBridge() || !INFO.service) { useCloud(mode === 'cloud' ? 'mode cloud' : 'no Luna bridge / no service'); return; }
  /* a slow first start of Node: wait up to 8 s, then go on without the TV hub */
  window.setTimeout(function () { useCloud('service timeout'); }, 8000);
  LGB.call('luna://' + INFO.service + '/start', { port: INFO.port, tries: 10, upstream: cloud }, function (r) {
    if (r.returnValue && r.port && r.ip) {
      go({ via: 'tv', url: 'http://' + r.ip + ':' + r.port, port: r.port, ip: r.ip, node: r.node, pid: r.pid }, 'service ok');
    } else {
      useCloud('service: ' + (r.errorText || 'no LAN address'));
    }
  });
})(window);
