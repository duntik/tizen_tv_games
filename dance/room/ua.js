/* User-agent mode. Runs immediately, before any site script (the loader puts the bundle first in <head>).
   cfg.ua: 'auto'    — present as desktop Chrome on Windows with the TV engine's real Chromium major version
           'desktop' — present as a fixed current desktop Chrome on Windows
           'tv'      — leave the TV's own user agent alone
   Only what scripts read is changed: the HTTP User-Agent header of requests cannot be changed from a page. */
(function () {
  var mode = T.cfg.ua || 'auto';
  var real = navigator.userAgent;
  T.ua = { mode: mode, real: real, reads: 0, applied: false };
  if (mode === 'tv') { return; }
  var m = /Chrome\/(\d+)/.exec(real) || /\b(\d{2,3})\.\d+\.\d+\.\d+\/[\d.]+ TV\b/.exec(real);
  var major = mode === 'desktop' ? 131 : (m ? parseInt(m[1], 10) : 120);
  if (!(major >= 60 && major < 400)) { major = 120; }
  var ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + major +
    '.0.0.0 Safari/537.36';
  var full = major + '.0.0.0';
  var brands = [{ brand: 'Chromium', version: String(major) }, { brand: 'Google Chrome', version: String(major) },
    { brand: 'Not_A Brand', version: '24' }];
  var uad = {
    brands: brands,
    mobile: false,
    platform: 'Windows',
    getHighEntropyValues: function (hints) {
      var o = { brands: brands, mobile: false, platform: 'Windows', platformVersion: '15.0.0', architecture: 'x86',
        bitness: '64', model: '', uaFullVersion: full, wow64: false,
        fullVersionList: [{ brand: 'Chromium', version: full }, { brand: 'Google Chrome', version: full },
          { brand: 'Not_A Brand', version: '24.0.0.0' }] };
      return window.Promise ? Promise.resolve(o) : o;
    },
    toJSON: function () { return { brands: brands, mobile: false, platform: 'Windows' }; }
  };
  var vals = {
    userAgent: ua,
    appVersion: ua.replace(/^Mozilla\//, ''),
    platform: 'Win32',
    vendor: 'Google Inc.',
    maxTouchPoints: 0,
    userAgentData: uad
  };
  function def(obj, name) {
    try {
      Object.defineProperty(obj, name, {
        configurable: true,
        enumerable: true,
        get: function () { if (name === 'userAgent' || name === 'userAgentData') { T.ua.reads++; } return vals[name]; }
      });
      return true;
    } catch (x) { return false; }
  }
  var ok = true;
  for (var name in vals) {
    if (vals.hasOwnProperty(name)) {
      /* the prototype first (what most code reads), then the instance in case the engine keeps own properties */
      if (!def(Navigator.prototype, name)) { ok = false; }
      if (navigator[name] !== vals[name]) { def(navigator, name); }
    }
  }
  T.ua.applied = ok && navigator.userAgent === ua;
  T.ua.value = ua;
  T.ua.reads = 0;
})();
