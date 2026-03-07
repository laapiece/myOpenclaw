/**
 * JavaScript stealth patches injected into every page before any site scripts run.
 *
 * Injected via Playwright's context.addInitScript(), which maps to Chrome's
 * Page.addScriptToEvaluateOnNewDocument CDP command. The script therefore executes
 * in the browser context before any page JavaScript, which is what makes the
 * patches effective against anti-bot fingerprinting checks.
 *
 * Patches applied:
 *  1. navigator.webdriver  — remove the primary automation flag
 *  2. window.chrome        — restore the object absent in headless/CDP sessions
 *  3. window.cdc_*         — delete Chrome DevTools Client artifacts
 *  4. navigator.plugins    — replace the empty list with realistic PDF viewer entries
 *  5. navigator.permissions — make notifications permission behave like a real browser
 *  6. WebGL parameters     — spoof UNMASKED_VENDOR / UNMASKED_RENDERER
 *  7. navigator.hardwareConcurrency / deviceMemory — realistic values
 *  8. screen.colorDepth / pixelDepth — always 24-bit
 *  9. navigator.languages  — ['en-US', 'en']
 * 10. window.outerWidth / outerHeight — fix the 0-value headless bug
 */
export const STEALTH_SCRIPT = /* js */ `
(function () {
  'use strict';

  // ── 1. navigator.webdriver ──────────────────────────────────────────────────
  // The single most-checked bot signal.  Playwright sets it to true; we make it
  // return undefined, which is what a real Chrome profile returns.
  try {
    Object.defineProperty(navigator, 'webdriver', {
      get: () => undefined,
      configurable: true,
    });
  } catch (_) {}

  // ── 2. window.chrome ────────────────────────────────────────────────────────
  // Real Chrome exposes window.chrome with loadTimes/csi/runtime. Headless and
  // CDP-connected sessions often have it undefined, which many bot-detectors check.
  try {
    if (!window.chrome) {
      const _chrome = {
        app: {
          isInstalled: false,
          InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
          RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
        },
        runtime: {
          OnInstalledReason: {},
          OnRestartRequiredReason: {},
          PlatformArch: {},
          PlatformNaclArch: {},
          PlatformOs: {},
          RequestUpdateCheckStatus: {},
          id: undefined,
          connect: function () { return { onDisconnect: { addListener: function () {} }, onMessage: { addListener: function () {} }, postMessage: function () {}, disconnect: function () {} }; },
          sendMessage: function () {},
        },
        loadTimes: function () {
          var now = Date.now() / 1000;
          return {
            commitLoadTime: now - 0.8 - Math.random() * 0.4,
            connectionInfo: 'h2',
            finishDocumentLoadTime: now - 0.3 - Math.random() * 0.2,
            finishLoadTime: now - 0.1,
            firstPaintAfterLoadTime: 0,
            firstPaintTime: now - 0.5 - Math.random() * 0.2,
            navigationType: 'Other',
            npnNegotiatedProtocol: 'h2',
            requestTime: now - 1.2 - Math.random() * 0.5,
            startLoadTime: now - 1.0 - Math.random() * 0.5,
            wasAlternateProtocolAvailable: false,
            wasFetchedViaSpdy: true,
            wasNpnNegotiated: true,
          };
        },
        csi: function () {
          return {
            onloadT: Date.now(),
            pageT: performance.now(),
            startE: performance.timing.navigationStart,
            tran: 15,
          };
        },
      };
      try {
        Object.defineProperty(window, 'chrome', {
          value: _chrome,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      } catch (_) {
        window.chrome = _chrome;
      }
    }
  } catch (_) {}

  // ── 3. Chrome DevTools Client (cdc_*) artifacts ─────────────────────────────
  // Chrome injects internal property names starting with "cdc_" when DevTools is
  // attached.  These are trivially detectable fingerprints.
  try {
    var _cdcKeys = Object.getOwnPropertyNames(window).filter(function (k) {
      return k.startsWith('cdc_');
    });
    for (var i = 0; i < _cdcKeys.length; i++) {
      try { delete window[_cdcKeys[i]]; } catch (_) {}
    }
  } catch (_) {}

  // ── 4. navigator.plugins ────────────────────────────────────────────────────
  // Headless Chrome has an empty plugin list; real Chrome always ships with the
  // PDF viewer plugin.  An empty list is a classic headless giveaway.
  try {
    function _makePlugin(name, description, filename, mimeTypes) {
      var plugin = Object.create(Plugin.prototype);
      Object.defineProperties(plugin, {
        name:        { value: name,        enumerable: true },
        description: { value: description, enumerable: true },
        filename:    { value: filename,    enumerable: true },
        length:      { value: mimeTypes.length, enumerable: true },
      });
      mimeTypes.forEach(function (mt, idx) {
        var mimeType = Object.create(MimeType.prototype);
        Object.defineProperties(mimeType, {
          type:          { value: mt.type,        enumerable: true },
          suffixes:      { value: mt.suffixes,    enumerable: true },
          description:   { value: mt.description, enumerable: true },
          enabledPlugin: { value: plugin,         enumerable: true },
        });
        Object.defineProperty(plugin, idx,     { value: mimeType, enumerable: true });
        Object.defineProperty(plugin, mt.type, { value: mimeType, enumerable: false });
      });
      return plugin;
    }

    var _pdfMime = [{ type: 'application/pdf', suffixes: 'pdf', description: '' }];
    var _plugins = [
      _makePlugin('PDF Viewer',               'Portable Document Format', 'internal-pdf-viewer', [
        { type: 'application/pdf', suffixes: 'pdf', description: '' },
        { type: 'text/pdf',        suffixes: 'pdf', description: '' },
      ]),
      _makePlugin('Chrome PDF Viewer',        'Portable Document Format', 'internal-pdf-viewer', _pdfMime),
      _makePlugin('Chromium PDF Viewer',      'Portable Document Format', 'internal-pdf-viewer', _pdfMime),
      _makePlugin('Microsoft Edge PDF Viewer','Portable Document Format', 'internal-pdf-viewer', _pdfMime),
      _makePlugin('WebKit built-in PDF',      'Portable Document Format', 'internal-pdf-viewer', _pdfMime),
    ];

    var _pluginArray = Object.create(PluginArray.prototype);
    _plugins.forEach(function (p, i) {
      Object.defineProperty(_pluginArray, i,    { value: p, enumerable: true });
      Object.defineProperty(_pluginArray, p.name, { value: p, enumerable: false });
    });
    Object.defineProperties(_pluginArray, {
      length:    { value: _plugins.length,                          enumerable: true },
      item:      { value: function (i)    { return _pluginArray[i]; }, enumerable: true },
      namedItem: { value: function (name) { return _pluginArray[name]; }, enumerable: true },
      refresh:   { value: function () {},                           enumerable: true },
    });
    Object.defineProperty(navigator, 'plugins', { get: function () { return _pluginArray; }, configurable: true });

    var _allMimes = [];
    for (var pi = 0; pi < _plugins.length; pi++) {
      for (var mi = 0; mi < _plugins[pi].length; mi++) {
        _allMimes.push(_plugins[pi][mi]);
      }
    }
    var _mimeTypeArray = Object.create(MimeTypeArray.prototype);
    _allMimes.forEach(function (mt, i) {
      Object.defineProperty(_mimeTypeArray, i,      { value: mt, enumerable: true });
      Object.defineProperty(_mimeTypeArray, mt.type, { value: mt, enumerable: false });
    });
    Object.defineProperties(_mimeTypeArray, {
      length:    { value: _allMimes.length,                            enumerable: true },
      item:      { value: function (i)    { return _mimeTypeArray[i]; }, enumerable: true },
      namedItem: { value: function (name) { return _mimeTypeArray[name]; }, enumerable: true },
    });
    Object.defineProperty(navigator, 'mimeTypes', { get: function () { return _mimeTypeArray; }, configurable: true });
  } catch (_) {}

  // ── 5. navigator.permissions ────────────────────────────────────────────────
  // In headless Chrome, querying the 'notifications' permission returns 'denied'
  // unconditionally.  Real Chrome returns the actual permission state.
  try {
    var _origQuery = navigator.permissions.query.bind(navigator.permissions);
    Object.defineProperty(navigator.permissions, 'query', {
      value: function (parameters) {
        if (parameters && parameters.name === 'notifications') {
          return Promise.resolve({ state: Notification.permission, onchange: null });
        }
        return _origQuery(parameters);
      },
      enumerable: true,
      configurable: true,
      writable: true,
    });
  } catch (_) {}

  // ── 6. WebGL vendor / renderer ──────────────────────────────────────────────
  // SwiftShader / llvmpipe strings in UNMASKED_VENDOR/RENDERER are a strong
  // headless indicator.  We spoof with typical Intel values.
  try {
    var _getParam = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function (parameter) {
      if (parameter === 37445) return 'Intel Inc.';
      if (parameter === 37446) return 'Intel Iris OpenGL Engine';
      return _getParam.call(this, parameter);
    };
  } catch (_) {}
  try {
    var _getParam2 = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (parameter) {
      if (parameter === 37445) return 'Intel Inc.';
      if (parameter === 37446) return 'Intel Iris OpenGL Engine';
      return _getParam2.call(this, parameter);
    };
  } catch (_) {}

  // ── 7. Hardware concurrency & device memory ──────────────────────────────────
  // Docker / CI containers often expose 2 CPUs and no deviceMemory; real machines
  // report 8+ cores and 4–16 GB.
  try {
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: function () { return 8; }, configurable: true });
  } catch (_) {}
  try {
    Object.defineProperty(navigator, 'deviceMemory', { get: function () { return 8; }, configurable: true });
  } catch (_) {}

  // ── 8. Screen color depth ───────────────────────────────────────────────────
  try {
    Object.defineProperty(screen, 'colorDepth', { get: function () { return 24; }, configurable: true });
    Object.defineProperty(screen, 'pixelDepth',  { get: function () { return 24; }, configurable: true });
  } catch (_) {}

  // ── 9. navigator.languages ──────────────────────────────────────────────────
  try {
    Object.defineProperty(navigator, 'languages', {
      get: function () { return ['en-US', 'en']; },
      configurable: true,
    });
  } catch (_) {}

  // ── 10. Canvas fingerprint noise ────────────────────────────────────────────
  // Sites draw an invisible canvas and hash the pixel output to fingerprint the
  // browser/GPU combination.  We intercept the two read-back APIs and add ±1
  // noise to a small deterministic-but-session-unique subset of pixels so each
  // run produces a different hash while the visible result stays identical.
  // The noise seed is generated once per page load and is stable within a session
  // (so repeated reads of the same canvas return the same noisy value).
  try {
    var _canvasNoiseSeed = Math.floor(Math.random() * 0xFFFFFF);
    function _pixelNoise(index) {
      // Cheap deterministic hash of (seed XOR index) → value in {-1, 0, 1}
      var h = (_canvasNoiseSeed ^ index) * 0x9e3779b9;
      h = ((h >>> 16) ^ h) & 0xFFFFFFFF;
      return (h % 3) - 1; // -1, 0, or +1
    }

    var _origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (x, y, w, h) {
      var imageData = _origGetImageData.call(this, x, y, w, h);
      var data = imageData.data;
      // Perturb every 16th pixel's R channel only — imperceptible, but enough to
      // change the hash.
      for (var i = 0; i < data.length; i += 64) {
        var noise = _pixelNoise(i);
        data[i] = Math.max(0, Math.min(255, data[i] + noise));
      }
      return imageData;
    };

    var _origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (type, quality) {
      var ctx = this.getContext('2d');
      if (ctx) {
        // Draw a single transparent pixel with session-unique position to perturb
        // the pixel buffer before encoding, without changing visual output.
        var px = (_canvasNoiseSeed % Math.max(1, this.width))  || 0;
        var py = ((_canvasNoiseSeed >> 8) % Math.max(1, this.height)) || 0;
        var orig = _origGetImageData.call(ctx, px, py, 1, 1);
        var r = orig.data[0];
        orig.data[0] = r === 255 ? 254 : r + 1;
        ctx.putImageData(orig, px, py);
        var result = _origToDataURL.call(this, type, quality);
        // Restore the original pixel so we don't visually corrupt the canvas.
        orig.data[0] = r;
        ctx.putImageData(orig, px, py);
        return result;
      }
      return _origToDataURL.call(this, type, quality);
    };

    var _origToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      // Delegate through our patched toDataURL so the blob also carries the noise.
      var dataUrl = HTMLCanvasElement.prototype.toDataURL.call(this, type, quality);
      var parts = dataUrl.split(',');
      var byteString = atob(parts[1]);
      var mimeString = parts[0].split(':')[1].split(';')[0];
      var ab = new ArrayBuffer(byteString.length);
      var ia = new Uint8Array(ab);
      for (var bi = 0; bi < byteString.length; bi++) {
        ia[bi] = byteString.charCodeAt(bi);
      }
      callback(new Blob([ab], { type: mimeString }));
    };
  } catch (_) {}

  // ── 11. window.outerWidth / outerHeight ─────────────────────────────────────
  // Headless Chrome reports 0 for outer dimensions; real browsers include the
  // chrome UI (roughly 88px of title bar + toolbar).
  try {
    if (window.outerWidth === 0) {
      Object.defineProperty(window, 'outerWidth', {
        get: function () { return window.innerWidth; },
        configurable: true,
      });
    }
    if (window.outerHeight === 0) {
      Object.defineProperty(window, 'outerHeight', {
        get: function () { return window.innerHeight + 88; },
        configurable: true,
      });
    }
  } catch (_) {}


})();
`;
