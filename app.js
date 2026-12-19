(function () {
  "use strict";

  window.EPSF = window.EPSF || {};
  var E = window.EPSF;

  E.config = Object.assign({
    pagesUrl: "book",

    audioManifestUrl: "book/audio-manifest.json",
    audioBaseUrl: "book/audio",

    title: "",
    pdfUrl: "",

    coverSaverUrl: "",
    coverSaverFit: "cover",
    coverSaverBackgroundColor: "#FFFFFF",

    pageFlipEsmUrls: [
      "https://esm.sh/page-flip@2.0.7",
      "https://cdn.jsdelivr.net/npm/page-flip@2.0.7/+esm",
      "https://esm.run/page-flip@2.0.7"
    ],

    pageFlipScriptUrls: [
      "https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.js"
    ]
  }, window.EPSF_CONFIG || {});

  E.state = {
    RM: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    STACK_MAX: 96,
    JUMP_ANIMATE_THRESHOLD: 10,

    pagesUrl: E.config.pagesUrl,
    title: E.config.title || "",

    total: 1,
    inner: [],
    pageMeta: [],
    N: 0,
    lastSpreadIdx: 0,
    maxSpread: 0,

    aspect: 0.72,
    sourceW: 0,
    sourceH: 0,

    pageW: 0,
    pageH: 0,

    renderW: 0,
    renderH: 0,
    renderScale: 1,

    backgroundNormalizedSrc: "",
    backCoverSrc: "",

    pageFlip: null,
    currentIdx: 0,
    sfState: "read",
    isInitializing: false,
    suppressLoader: false,

    viewMode: "book",
    coverAnimating: false,
    coverAnimToken: 0,
    dragTurn: 0,

    heldDir: 0,
    heldLoopRunning: false,
    holdTimeout: null,

    sparkTimer: null,
    sparkTick: 0,

    stackRSheets: [],
    stackLSheets: [],
    stackRVisible: [],
    stackLVisible: [],
    stackRHover: null,
    stackLHover: null,

    jumpToken: 0,
    isJumping: false,
    idleTimer: null,

    isPortrait: false,
    isMobile: false,

    zoom: {
      open: false,
      scale: 1,
      tx: 0,
      ty: 0,
      fitScale: 1,
      minScale: 0.2,
      maxScale: 8,
      dragging: false,
      lastX: 0,
      lastY: 0,
      lastDist: 0,
      lastMidX: 0,
      lastMidY: 0,
      downX: 0,
      downY: 0,
      moved: false,
      lastTapTime: 0,
      lastTapX: 0,
      lastTapY: 0,
      pointers: new Map()
    },

    audio: {
      manifest: null,
      enabled: true,
      player: null,
      queue: [],
      queueIndex: 0,
      pageKey: "",
      token: 0,
      playing: false
    }
  };

  E.dom = {};
  E.util = {};
  E.loaders = {};
  E.layout = {};
  E.ui = {};
  E.sharp = {};
  E.flip = {};
  E.zoom = {};
  E.reader = {};
  E.events = {};
  E.audio = {};
  E.main = {};

  var S = E.state;
  var D = E.dom;
  var U = E.util;
  var L = E.loaders;
  var Lay = E.layout;
  var UI = E.ui;
  var Sharp = E.sharp;
  var Flip = E.flip;
  var Zoom = E.zoom;
  var Reader = E.reader;
  var A = E.audio;

  function uniqueSorted(arr) {
    return arr
      .filter(function (v, i, a) {
        return a.indexOf(v) === i;
      })
      .sort(function (a, b) {
        return a - b;
      });
  }

  E.cacheDom = function () {
    D.reader = document.getElementById("reader");
    D.stage = document.getElementById("r-stage");
    D.bookWrap = document.getElementById("book-wrap");
    D.mount = document.getElementById("flipbook-mount");
    D.sharpLayer = document.getElementById("sharp-layer");

    D.stackL = document.getElementById("stack-l");
    D.stackR = document.getElementById("stack-r");

    D.sparks = document.getElementById("sparks");
    D.flash = document.getElementById("rapid-flash");
    D.sheetTip = document.getElementById("sheet-tip");

    D.hint = document.getElementById("hint");
    D.hintTxt = document.getElementById("hint-txt");

    D.endCard = document.getElementById("end-card");
    D.endAgain = document.getElementById("end-again");

    D.loader = document.getElementById("loader");
    D.loaderTxt = document.getElementById("loader-txt");

    D.rTitle = document.getElementById("r-title");
    D.rDl = document.getElementById("r-dl");
    D.rAudio = document.getElementById("r-audio");

    D.edgeL = document.getElementById("edge-l");
    D.edgeR = document.getElementById("edge-r");

    D.dPrev = document.getElementById("d-prev");
    D.dNext = document.getElementById("d-next");
    D.dPages = document.getElementById("d-pages");
    D.dTrack = document.getElementById("d-track");
    D.dFill = document.getElementById("d-fill");

    D.spineShadow = document.getElementById("spine-shadow");

    D.rZoom = document.getElementById("r-zoom");
    D.rFs = document.getElementById("r-fs");

    D.zoomOverlay = document.getElementById("zoom-overlay");
    D.zoomStage = document.getElementById("zoom-stage");
    D.zoomPages = document.getElementById("zoom-pages");
    D.zoomLabel = document.getElementById("zoom-label");
    D.zoomPercent = document.getElementById("zoom-percent");
    D.zoomInBtn = document.getElementById("zoom-in");
    D.zoomOutBtn = document.getElementById("zoom-out");
    D.zoomResetBtn = document.getElementById("zoom-reset");
    D.zoomCloseBtn = document.getElementById("zoom-close");
  };

  /* ================= UTIL ================= */

  U.clampNum = function (v, min, max) {
    return Math.max(min, Math.min(max, v));
  };

  U.clampUnit = function (v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  };

  U.escapeXml = function (s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  };

  U.pageUrl = function (n) {
    return S.pagesUrl + "/" + n + ".jpg";
  };

  U.loadImage = function (src) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () {
        resolve(im);
      };
      im.onerror = function () {
        reject(new Error("Failed to load image: " + src));
      };
      im.src = src;
    });
  };

  U.probeTotal = function () {
    var n = 1;

    function step(i) {
      return new Promise(function (resolve) {
        var im = new Image();
        im.onload = function () {
          n = i;
          resolve(step(i + 1));
        };
        im.onerror = function () {
          resolve(null);
        };
        im.src = U.pageUrl(i);
      });
    }

    return step(2).then(function () {
      return n;
    });
  };

  U.makeBlankDataUrl = function (w, h, color) {
    w = Math.max(1, Math.round(w || 1200));
    h = Math.max(1, Math.round(h || 1600));
    color = color || "#FFFFFF";

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
        '<rect width="' + w + '" height="' + h + '" fill="' + color + '"/>' +
      '</svg>';

    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  };

  U.backgroundPageSrc = function () {
    if (S.backgroundNormalizedSrc) {
      return S.backgroundNormalizedSrc;
    }

    var w = 1200;
    var h = Math.max(1, Math.round(w / (S.aspect || 0.72)));

    return U.makeBlankDataUrl(w, h, E.config.coverSaverBackgroundColor || "#FFFFFF");
  };

  U.prepareBackground = function () {
    S.backgroundNormalizedSrc = "";

    var url = E.config && E.config.coverSaverUrl
      ? E.config.coverSaverUrl
      : "";

    if (!url) {
      return Promise.resolve("");
    }

    return U.loadImage(url).then(function (im) {
      if (!im.naturalWidth || !im.naturalHeight) {
        S.backgroundNormalizedSrc = "";
        return "";
      }

      var targetW = 1200;
      var targetH = Math.max(1, Math.round(targetW / (S.aspect || 0.72)));

      var canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;

      var ctx = canvas.getContext("2d");

      if (!ctx) {
        S.backgroundNormalizedSrc = url;
        return url;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      ctx.fillStyle = E.config.coverSaverBackgroundColor || "#FFFFFF";
      ctx.fillRect(0, 0, targetW, targetH);

      var sw = im.naturalWidth;
      var sh = im.naturalHeight;

      var fit = String(E.config.coverSaverFit || "cover").toLowerCase();
      var scale;

      if (fit === "contain") {
        scale = Math.min(targetW / sw, targetH / sh);
      } else {
        scale = Math.max(targetW / sw, targetH / sh);
      }

      var dw = sw * scale;
      var dh = sh * scale;
      var dx = (targetW - dw) / 2;
      var dy = (targetH - dh) / 2;

      ctx.drawImage(im, dx, dy, dw, dh);

      try {
        S.backgroundNormalizedSrc = canvas.toDataURL("image/jpeg", 0.92);
        return S.backgroundNormalizedSrc;
      } catch (e) {
        S.backgroundNormalizedSrc = url;
        return url;
      }
    }).catch(function () {
      S.backgroundNormalizedSrc = "";
      return "";
    });
  };

  U.makeBackCoverDataUrl = function (w, h) {
    w = Math.max(1, Math.round(w || 1200));
    h = Math.max(1, Math.round(h || 1600));

    var cx = w / 2;
    var cy = h / 2;
    var title = U.escapeXml(S.title || "The End");

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
        '<defs>' +
          '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="#001233"/>' +
            '<stop offset="0.6" stop-color="#022a73"/>' +
            '<stop offset="1" stop-color="#0241c4"/>' +
          '</linearGradient>' +
          '<radialGradient id="glow" cx="0.5" cy="0.15" r="0.8">' +
            '<stop offset="0" stop-color="#6E9BFF" stop-opacity="0.22"/>' +
            '<stop offset="1" stop-color="#6E9BFF" stop-opacity="0"/>' +
          '</radialGradient>' +
        '</defs>' +
        '<rect width="' + w + '" height="' + h + '" fill="url(#bg)"/>' +
        '<rect width="' + w + '" height="' + h + '" fill="url(#glow)"/>' +
        '<text x="' + cx + '" y="' + (cy - 18) + '" text-anchor="middle" font-family="Montserrat, Arial, sans-serif" font-size="' + Math.round(Math.min(w, h) * 0.055) + '" letter-spacing="4" fill="#FFFFFF" fill-opacity="0.86">' + title + '</text>' +
        '<rect x="' + (cx - 90) + '" y="' + (cy + 12) + '" width="180" height="3" rx="1.5" fill="#6E9BFF"/>' +
        '<text x="' + cx + '" y="' + (cy + 62) + '" text-anchor="middle" font-family="Montserrat, Arial, sans-serif" font-size="' + Math.round(Math.min(w, h) * 0.032) + '" letter-spacing="4" fill="#FFFFFF" fill-opacity="0.68">THANK YOU FOR READING</text>' +
      '</svg>';

    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  };

  U.makeColophonDataUrl = function (w, h) {
    w = Math.max(1, Math.round(w || 1200));
    h = Math.max(1, Math.round(h || 1600));

    var cx = w / 2;
    var cy = h / 2;
    var title = U.escapeXml(S.title || "");

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
        '<rect width="' + w + '" height="' + h + '" fill="#F5F7FF"/>' +
        (title
          ? '<text x="' + cx + '" y="' + cy + '" text-anchor="middle" font-family="Montserrat, Arial, sans-serif" font-size="' + Math.round(Math.min(w, h) * 0.028) + '" letter-spacing="4" fill="#0241c4" fill-opacity="0.35">' + title + '</text>'
          : '') +
      '</svg>';

    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  };

  /* ================= LOADERS ================= */

  L.tryEach = function (urls, fn) {
    return urls.reduce(function (chain, url) {
      return chain.catch(function () {
        return fn(url);
      });
    }, Promise.reject(new Error("no urls configured")));
  };

  L.hasPageFlip = function () {
    return (
      typeof window.St !== "undefined" &&
      window.St &&
      typeof window.St.PageFlip === "function"
    );
  };

  L.dynamicImport = function (url) {
    try {
      return Function("u", "return import(u)")(url);
    } catch (e) {
      return Promise.reject(e);
    }
  };

  L.pickPageFlipConstructor = function (mod) {
    return (
      mod &&
      (
        mod.PageFlip ||
        (mod.default && (mod.default.PageFlip || mod.default)) ||
        (mod.st && mod.st.PageFlip)
      )
    );
  };

  L.setGlobalPageFlip = function (Ctor) {
    if (typeof Ctor !== "function") {
      throw new Error("PageFlip constructor not found");
    }

    window.St = window.St || {};
    window.St.PageFlip = Ctor;
  };

  L.loadPageFlipEsm = function (src) {
    if (!src) return Promise.reject(new Error("empty ESM url"));

    return L.dynamicImport(src).then(function (mod) {
      var Ctor = L.pickPageFlipConstructor(mod);

      if (!Ctor) {
        throw new Error("No PageFlip export found in: " + src);
      }

      L.setGlobalPageFlip(Ctor);
    });
  };

  L.loadPageFlipScript = function (src) {
    if (!src) return Promise.reject(new Error("empty script url"));

    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.async = true;

      s.onload = function () {
        if (L.hasPageFlip()) {
          resolve();
        } else {
          reject(new Error("Script loaded but St.PageFlip is missing: " + src));
        }
      };

      s.onerror = function () {
        reject(new Error("Script failed to load: " + src));
      };

      document.head.appendChild(s);
    });
  };

  L.pageFlipLoadPromise = null;
  L.pageFlipLastError = null;

  L.ensurePageFlip = function () {
    if (L.hasPageFlip()) return Promise.resolve();
    if (L.pageFlipLoadPromise) return L.pageFlipLoadPromise;

    L.pageFlipLoadPromise =
      L.tryEach(E.config.pageFlipEsmUrls || [], L.loadPageFlipEsm)
        .catch(function (esmError) {
          L.pageFlipLastError = esmError;
          return L.tryEach(E.config.pageFlipScriptUrls || [], L.loadPageFlipScript);
        })
        .then(function () {
          if (!L.hasPageFlip()) {
            throw new Error("Page flip library did not register St.PageFlip");
          }

          L.pageFlipLoadPromise = null;
          L.pageFlipLastError = null;
        })
        .catch(function (err) {
          L.pageFlipLoadPromise = null;
          L.pageFlipLastError = err;
          throw err;
        });

    return L.pageFlipLoadPromise;
  };

  /* ================= LAYOUT ================= */

  function hasBackgroundFiller() {
    return (
      !S.isMobile &&
      Array.isArray(S.pageMeta) &&
      S.pageMeta.length > 0 &&
      S.pageMeta[0] &&
      S.pageMeta[0].kind === "background"
    );
  }

  Lay.isCoverView = function () {
    if (S.isMobile) return false;
    if (S.viewMode === "front") return true;
    if (hasBackgroundFiller() && S.currentIdx === 0) return true;
    return false;
  };

  Lay.isFirstInteriorView = function () {
    if (S.isMobile) return false;
    if (S.viewMode !== "book") return false;

    if (hasBackgroundFiller()) {
      return S.currentIdx === 2;
    }

    return S.currentIdx === 0;
  };

  Lay.clampInner = function (idx) {
    if (S.N <= 0) return 0;

    var max = S.isPortrait ? (S.N - 1) : S.lastSpreadIdx;
    idx = Math.max(0, Math.min(max, idx));

    if (!S.isPortrait) {
      idx -= (idx % 2);
    }

    return idx;
  };

  Lay.originalPageForIndex = function (i) {
    if (i < 0 || i >= S.pageMeta.length) return null;

    var m = S.pageMeta[i];

    if (m && m.originalPage > 0) {
      return m.originalPage;
    }

    var prev = i > 0 ? S.pageMeta[i - 1] : null;
    var next = i < S.pageMeta.length - 1 ? S.pageMeta[i + 1] : null;

    if (next && next.originalPage > 0) {
      return next.originalPage;
    }

    if (prev && prev.originalPage > 0) {
      return prev.originalPage;
    }

    return null;
  };

  Lay.originalPagesForCurrentSpread = function () {
    var indices = [];

    if (S.isPortrait) {
      indices.push(S.currentIdx);
    } else {
      indices.push(S.currentIdx);
      indices.push(S.currentIdx + 1);
    }

    var out = [];

    indices.forEach(function (i) {
      var orig = Lay.originalPageForIndex(i);
      if (orig > 0) out.push(orig);
    });

    return uniqueSorted(out);
  };

  Lay.currentOriginalPage = function () {
    var origs = Lay.originalPagesForCurrentSpread();
    return origs.length ? origs[0] : 1;
  };

  Lay.indexForOriginalPage = function (pageNum) {
    pageNum = parseInt(pageNum, 10);
    if (!pageNum || pageNum < 1) pageNum = 1;

    var totalLogical = S.total + 1;

    if (S.isPortrait) {
      if (pageNum <= 1) return 0;
      if (pageNum >= totalLogical) return Math.max(0, S.N - 1);

      var mIdx = pageNum - 1;
      return Math.max(0, Math.min(S.N - 1, mIdx));
    }

    if (pageNum <= 1) return 0;
    if (pageNum >= totalLogical) return S.lastSpreadIdx;

    var idx = pageNum;

    if (idx % 2 === 1) {
      idx -= 1;
    }

    return Lay.clampInner(idx);
  };

  function computeRenderSize(pageW, pageH) {
    S.renderW = pageW;
    S.renderH = pageH;
    S.renderScale = 1;
  }

  Lay.computeLayout = function () {
    var narrow = window.innerWidth < 900;

    S.isPortrait = narrow;
    S.isMobile = narrow;

    var padX = narrow ? 20 : 140;
    var padY = narrow ? 88 : 132;

    var availW = Math.max(180, (D.stage ? D.stage.clientWidth : window.innerWidth) - padX);
    var availH = Math.max(180, (D.stage ? D.stage.clientHeight : window.innerHeight) - padY);

    var aspect = S.aspect || 0.72;

    if (S.isPortrait) {
      var w = availW;
      var h = w / aspect;

      if (h > availH) {
        h = availH;
        w = h * aspect;
      }

      S.pageW = Math.floor(w);
      S.pageH = Math.floor(h);

      if (D.bookWrap) {
        D.bookWrap.style.width = S.pageW + "px";
        D.bookWrap.style.height = S.pageH + "px";
      }
    } else {
      var ratio = aspect * 2;

      var w2 = availW;
      var h2 = w2 / ratio;

      if (h2 > availH) {
        h2 = availH;
        w2 = h2 * ratio;
      }

      S.pageW = Math.floor(w2 / 2);
      S.pageH = Math.floor(h2);

      if (D.bookWrap) {
        D.bookWrap.style.width = (S.pageW * 2) + "px";
        D.bookWrap.style.height = S.pageH + "px";
      }
    }

    computeRenderSize(S.pageW, S.pageH);

    if (D.spineShadow) {
      D.spineShadow.style.display = S.isMobile ? "none" : "";
    }
  };

  Lay.rebuildInner = function () {
    S.inner = [];
    S.pageMeta = [];

    var bcW = 1200;
    var bcH = Math.max(1, Math.round(bcW / (S.aspect || 0.72)));

    S.backCoverSrc = U.makeBackCoverDataUrl(bcW, bcH);
    var colophonSrc = U.makeColophonDataUrl(bcW, bcH);
    var backgroundSrc = S.isMobile ? "" : U.backgroundPageSrc();

    function pushPage(src, originalPage, kind) {
      S.inner.push(src);
      S.pageMeta.push({
        src: src,
        originalPage: originalPage,
        kind: kind || "page"
      });
    }

    if (S.isMobile) {
      pushPage(U.pageUrl(1), 1, "cover");

      for (var i = 2; i <= S.total; i++) {
        pushPage(U.pageUrl(i), i, "page");
      }
    } else {
      pushPage(backgroundSrc, 0, "background");
      pushPage(U.pageUrl(1), 1, "cover");

      for (var j = 2; j <= S.total; j++) {
        pushPage(U.pageUrl(j), j, "page");
      }
    }

    if (S.inner.length % 2 === 0) {
      pushPage(colophonSrc, null, "colophon");
    }

    pushPage(S.backCoverSrc, S.total + 1, "back");

    S.N = S.inner.length;
    S.lastSpreadIdx = Math.max(0, S.N - 2);
    S.maxSpread = Math.max(0, Math.ceil(S.N / 2));
  };

  Lay.spreadLabelForStart = function (startIdx) {
    var left = Lay.originalPageForIndex(startIdx);
    var right = Lay.originalPageForIndex(startIdx + 1);

    var origs = [];

    if (left > 0) origs.push(left);
    if (right > 0 && right !== left) origs.push(right);

    origs = uniqueSorted(origs);

    var totalLogical = S.total + 1;

    if (!origs.length) {
      return "Cover";
    }

    if (origs.indexOf(totalLogical) >= 0) {
      return "Back Cover";
    }

    if (origs.length === 1) {
      if (origs[0] === 1) return "Cover";
      return "Page " + origs[0];
    }

    return "Pages " + origs[0] + "–" + origs[1];
  };

  Lay.buildStacks = function () {
    if (!D.stackR || !D.stackL) return;

    D.stackR.innerHTML = "";
    D.stackL.innerHTML = "";

    S.stackRSheets = [];
    S.stackLSheets = [];
    S.stackRVisible = [];
    S.stackLVisible = [];

    for (var s = 1; s <= S.maxSpread; s++) {
      var startIdx = (s - 1) * 2;

      if (startIdx >= S.N) break;

      var sheetClass = "sheet" + (s % 2 === 0 ? " sheet-gray" : "");
      var label = Lay.spreadLabelForStart(startIdx);

      var rSheet = document.createElement("div");
      rSheet.className = sheetClass;
      rSheet.dataset.spread = String(s);
      rSheet.dataset.label = label;
      D.stackR.appendChild(rSheet);
      S.stackRSheets.push(rSheet);

      var lSheet = document.createElement("div");
      lSheet.className = sheetClass;
      lSheet.dataset.spread = String(s);
      lSheet.dataset.label = label;
      D.stackL.appendChild(lSheet);
      S.stackLSheets.push(lSheet);
    }

    S.stackRHover = document.createElement("div");
    S.stackRHover.className = "stack-hover";
    D.stackR.appendChild(S.stackRHover);

    S.stackLHover = document.createElement("div");
    S.stackLHover.className = "stack-hover";
    D.stackL.appendChild(S.stackLHover);

    Lay.updateStacks();
  };

  Lay.spreadFromIndex = function (idx) {
    if (S.maxSpread <= 0) return 0;

    if (S.isPortrait) {
      return Math.max(1, Math.min(S.maxSpread, Math.ceil((idx + 1) / 2)));
    }

    return Math.max(1, Math.min(S.maxSpread, idx / 2 + 1));
  };

  Lay.indexFromSpread = function (s) {
    var idx = (s - 1) * 2;
    return Lay.clampInner(idx);
  };

  Lay.updateStacks = function () {
    if (!D.stackR || !D.stackL) return;

    var coverView = Lay.isCoverView();
    var firstInteriorView = Lay.isFirstInteriorView();

    var open =
      !S.isPortrait &&
      S.N > 0 &&
      S.currentIdx >= 0 &&
      S.currentIdx <= S.lastSpreadIdx &&
      !coverView;

    var currentSpread = open ? Lay.spreadFromIndex(S.currentIdx) : 0;

    var unread = open ? Math.max(0, S.maxSpread - currentSpread) : 0;
    var read = open ? Math.max(0, currentSpread - 1) : 0;

    if (firstInteriorView) {
      read = 0;
    }

    var wR = (open && unread > 0) ? Math.min(S.STACK_MAX, Math.max(14, unread * 2)) : 0;
    var wL = (open && read > 0) ? Math.min(S.STACK_MAX, Math.max(14, read * 2)) : 0;

    D.stackR.style.width = wR + "px";
    D.stackL.style.width = wL + "px";

    D.stackR.style.opacity = (open && unread > 0) ? "1" : "0";
    D.stackL.style.opacity = (open && read > 0) ? "1" : "0";

    D.stackR.style.pointerEvents = (open && unread > 0) ? "auto" : "none";
    D.stackL.style.pointerEvents = (open && read > 0) ? "auto" : "none";

    S.stackRVisible = [];
    S.stackLVisible = [];

    S.stackRSheets.forEach(function (sheet) {
      var s = parseInt(sheet.dataset.spread, 10);

      if (open && s > currentSpread) {
        sheet.style.display = "";
        S.stackRVisible.push(sheet);
      } else {
        sheet.style.display = "none";
      }
    });

    S.stackLSheets.forEach(function (sheet) {
      var s = parseInt(sheet.dataset.spread, 10);

      if (open && s < currentSpread && !firstInteriorView) {
        sheet.style.display = "";
        S.stackLVisible.push(sheet);
      } else {
        sheet.style.display = "none";
      }
    });

    if (S.stackRHover) S.stackRHover.style.opacity = "0";
    if (S.stackLHover) S.stackLHover.style.opacity = "0";

    if (UI.hideTip) {
      UI.hideTip();
    }
  };

  /* ================= SHARP LAYER ================= */

  var sharpLeftImg = null;
  var sharpRightImg = null;

  function stabilizeFlipbookGeometry() {
    if (!D.mount) return;

    var flipEl = D.mount.querySelector("#flipbook");
    if (!flipEl) return;

    flipEl.style.position = "relative";
    flipEl.style.left = "0px";
    flipEl.style.top = "0px";
    flipEl.style.width = "100%";
    flipEl.style.height = "100%";
    flipEl.style.transform = "none";
    flipEl.style.transformOrigin = "";
    flipEl.style.willChange = "auto";
  }

  function enhanceCanvasQuality() {
    if (!D.mount) return;

    var canvases = D.mount.querySelectorAll("#flipbook canvas");

    Array.prototype.forEach.call(canvases, function (canvas) {
      try {
        var ctx = canvas.getContext("2d");

        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
        }
      } catch (e) {}

      canvas.style.imageRendering = "auto";
    });

    var imgs = D.mount.querySelectorAll("#flipbook img");

    Array.prototype.forEach.call(imgs, function (img) {
      img.style.imageRendering = "auto";
      img.decoding = "async";
    });
  }

  function ensureSharpImages() {
    if (!D.sharpLayer) return;

    if (!sharpLeftImg) {
      sharpLeftImg = document.createElement("img");
      sharpLeftImg.className = "sharp-page sharp-page--l";
      sharpLeftImg.alt = "";
      sharpLeftImg.draggable = false;
      sharpLeftImg.loading = "eager";
      sharpLeftImg.decoding = "async";
      D.sharpLayer.appendChild(sharpLeftImg);
    }

    if (!sharpRightImg) {
      sharpRightImg = document.createElement("img");
      sharpRightImg.className = "sharp-page sharp-page--r";
      sharpRightImg.alt = "";
      sharpRightImg.draggable = false;
      sharpRightImg.loading = "eager";
      sharpRightImg.decoding = "async";
      D.sharpLayer.appendChild(sharpRightImg);
    }
  }

  function canShowSharp() {
    return !!(
      D.reader &&
      !D.reader.hidden &&
      D.bookWrap &&
      D.sharpLayer &&
      S.N > 0 &&
      S.pageW > 0 &&
      S.pageH > 0 &&
      !S.coverAnimating &&
      !S.isJumping &&
      S.sfState === "read" &&
      (!S.viewMode || S.viewMode === "book")
    );
  }

  function getSharpSources() {
    if (!S.pageMeta || !S.pageMeta.length) return ["", ""];

    if (S.isPortrait) {
      var m = S.pageMeta[S.currentIdx];
      return [m && m.src ? m.src : "", ""];
    }

    var left = S.pageMeta[S.currentIdx];
    var right = S.pageMeta[S.currentIdx + 1];

    return [
      left && left.src ? left.src : "",
      right && right.src ? right.src : ""
    ];
  }

  function setSharpImage(img, src) {
    if (!img) return;

    img._sharpReq = (img._sharpReq || 0) + 1;
    var req = img._sharpReq;

    if (!src) {
      img.classList.remove("loaded");
      img.removeAttribute("src");
      img.dataset.loadedSrc = "";
      return;
    }

    if (img.dataset.loadedSrc === src && img.complete) {
      img.classList.add("loaded");
      return;
    }

    img.classList.remove("loaded");

    var probe = new Image();
    probe.decoding = "async";

    probe.onload = function () {
      if (img._sharpReq !== req) return;

      img.src = src;
      img.dataset.loadedSrc = src;
      img.classList.add("loaded");
    };

    probe.onerror = function () {
      if (img._sharpReq !== req) return;

      img.src = src;
      img.dataset.loadedSrc = src;
      img.classList.remove("loaded");
    };

    probe.src = src;
  }

  Sharp.layout = function () {
    if (!D.sharpLayer || !sharpLeftImg || !sharpRightImg) return;

    if (S.isPortrait) {
      sharpLeftImg.style.display = "block";
      sharpLeftImg.style.left = "0px";
      sharpLeftImg.style.top = "0px";
      sharpLeftImg.style.width = "100%";
      sharpLeftImg.style.height = S.pageH + "px";

      sharpRightImg.style.display = "none";
      sharpRightImg.style.width = "0px";
      sharpRightImg.style.height = "0px";
      return;
    }

    sharpLeftImg.style.display = "block";
    sharpLeftImg.style.left = "0px";
    sharpLeftImg.style.top = "0px";
    sharpLeftImg.style.width = S.pageW + "px";
    sharpLeftImg.style.height = S.pageH + "px";

    sharpRightImg.style.display = "block";
    sharpRightImg.style.left = S.pageW + "px";
    sharpRightImg.style.top = "0px";
    sharpRightImg.style.width = S.pageW + "px";
    sharpRightImg.style.height = S.pageH + "px";
  };

  Sharp.hide = function () {
    if (D.bookWrap) {
      D.bookWrap.classList.remove("sharp-on");
    }
  };

  Sharp.show = function () {
    if (!canShowSharp()) {
      Sharp.hide();
      return;
    }

    Sharp.layout();

    if (D.bookWrap) {
      D.bookWrap.classList.add("sharp-on");
    }
  };

  Sharp.sync = function () {
    if (!D.sharpLayer) return;

    if (!canShowSharp()) {
      Sharp.hide();
      return;
    }

    ensureSharpImages();

    var sources = getSharpSources();

    setSharpImage(sharpLeftImg, sources[0]);
    setSharpImage(sharpRightImg, sources[1]);

    Sharp.layout();
    Sharp.show();
  };

  Sharp.clear = function () {
    Sharp.hide();

    if (sharpLeftImg) {
      sharpLeftImg._sharpReq = (sharpLeftImg._sharpReq || 0) + 1;
      sharpLeftImg.classList.remove("loaded");
      sharpLeftImg.removeAttribute("src");
      sharpLeftImg.dataset.loadedSrc = "";
    }

    if (sharpRightImg) {
      sharpRightImg._sharpReq = (sharpRightImg._sharpReq || 0) + 1;
      sharpRightImg.classList.remove("loaded");
      sharpRightImg.removeAttribute("src");
      sharpRightImg.dataset.loadedSrc = "";
    }
  };

  /* ================= FLIP ================= */

  Flip.requestFlip = function (dir) {
    if (S.coverAnimating || S.isJumping) return;
    if (!S.pageFlip || S.N <= 0) return;

    UI.hideHint();

    var atEnd = S.isPortrait
      ? (S.currentIdx >= S.N - 1)
      : (S.currentIdx >= S.lastSpreadIdx);

    if (dir > 0) {
      if (atEnd) return;
      S.pageFlip.flipNext("bottom");
    } else {
      if (S.currentIdx <= 0) return;
      S.pageFlip.flipPrev("bottom");
    }
  };

  Flip.finishJump = function (token, idx) {
    if (token !== S.jumpToken) return;

    S.isJumping = false;
    UI.hideSparks();

    if (idx !== undefined) S.currentIdx = Lay.clampInner(idx);

    UI.updateUIAll();
    A.sync(false);
  };

  Flip.jumpToInner = function (target, sparks) {
    if (S.N <= 0) return;

    if (S.isPortrait) {
      target = Math.max(0, Math.min(S.N - 1, target));
    } else {
      target = Lay.clampInner(target);
    }

    if (!S.pageFlip) return;
    if (target === S.currentIdx) return;

    Flip.stopHeld();
    UI.hideHint();

    var token = ++S.jumpToken;
    S.isJumping = true;

    if (sparks) UI.showSparks(target > S.currentIdx ? 1 : -1);

    var dist = Math.abs(target - S.currentIdx);

    if (S.RM || dist > S.JUMP_ANIMATE_THRESHOLD) {
      try {
        S.pageFlip.turnToPage(target);
      } catch (e) {}

      S.currentIdx = target;

      setTimeout(function () {
        Flip.finishJump(token, target);
      }, 30);

      return;
    }

    try {
      S.pageFlip.flip(target, "bottom");
    } catch (e) {
      try {
        S.pageFlip.turnToPage(target);
      } catch (_) {}

      Flip.finishJump(token, target);
      return;
    }

    setTimeout(function () {
      Flip.finishJump(token);
    }, Math.min(1600, 700 + dist * 120));
  };

  Flip.jumpToSpread = function (targetSpread, sparks) {
    if (S.maxSpread < 1) return;

    targetSpread = Math.max(1, Math.min(S.maxSpread, targetSpread));

    Flip.jumpToInner(Lay.indexFromSpread(targetSpread), sparks);
  };

  Flip.startHeld = function (dir) {
    if (S.isJumping || S.coverAnimating) return;
    if (!S.pageFlip) return;
    if (S.heldDir === dir && S.heldLoopRunning) return;

    S.heldDir = dir;

    if (!S.heldLoopRunning) {
      S.heldLoopRunning = true;
      UI.showSparks(dir);
      Flip.heldLoop();
    }
  };

  Flip.stopHeld = function () {
    S.heldDir = 0;
    S.heldLoopRunning = false;
    UI.hideSparks();
  };

  Flip.heldLoop = function () {
    if (!S.heldLoopRunning || S.heldDir === 0 || S.isJumping) return;

    if (S.coverAnimating) {
      setTimeout(Flip.heldLoop, 60);
      return;
    }

    if (!S.pageFlip || S.sfState !== "read") {
      setTimeout(Flip.heldLoop, 60);
      return;
    }

    var atEnd = S.isPortrait
      ? (S.currentIdx >= S.N - 1)
      : (S.currentIdx >= S.lastSpreadIdx);

    if (S.heldDir > 0) {
      if (atEnd) {
        Flip.stopHeld();
        return;
      }

      Flip.requestFlip(1);
    } else {
      if (S.currentIdx <= 0) {
        Flip.stopHeld();
        return;
      }

      Flip.requestFlip(-1);
    }

    setTimeout(Flip.heldLoop, 90);
  };

  /* ================= UI ================= */

  UI.getCurrentIndex = function () {
    if (!S.pageFlip) return S.currentIdx;

    try {
      var i = S.pageFlip.getCurrentPageIndex();
      return typeof i === "number" ? i : S.currentIdx;
    } catch (e) {
      return S.currentIdx;
    }
  };

  UI.updateUIAll = function () {
    Lay.updateStacks();
    UI.updateDock();
    UI.updateHint();
    UI.updateEnd();
  };

  UI.updateDock = function () {
    var totalLogical = S.total + 1;

    if (S.isMobile) {
      if (S.N <= 0) {
        D.dPages.textContent = "Cover";
        D.dFill.style.width = "0%";
        D.dPrev.disabled = true;
        D.dNext.disabled = true;
        D.edgeL.classList.add("off");
        D.edgeR.classList.add("off");
        return;
      }

      var orig = Lay.originalPageForIndex(S.currentIdx) || totalLogical;
      if (orig > totalLogical) orig = totalLogical;

      if (orig === 1) {
        D.dPages.textContent = "Cover";
      } else if (orig === totalLogical) {
        D.dPages.textContent = "Back Cover";
      } else {
        D.dPages.textContent = "Page " + orig + " / " + totalLogical;
      }

      D.dFill.style.width = Math.round((orig / Math.max(totalLogical, 1)) * 100) + "%";

      D.dPrev.disabled = S.currentIdx <= 0;
      D.dNext.disabled = S.currentIdx >= S.N - 1;

      D.edgeL.classList.toggle("off", S.currentIdx <= 0);
      D.edgeR.classList.toggle("off", S.currentIdx >= S.N - 1);

      return;
    }

    if (S.N <= 0) {
      D.dPages.textContent = "Cover";
      D.dFill.style.width = "0%";

      D.dPrev.disabled = true;
      D.dNext.disabled = true;

      D.edgeL.classList.add("off");
      D.edgeR.classList.add("off");

      return;
    }

    var origs = Lay.originalPagesForCurrentSpread();
    var minOrig = origs.length ? Math.min.apply(null, origs) : 1;
    var maxOrig = origs.length ? Math.max.apply(null, origs) : 1;

    if (S.currentIdx === 0 || (origs.length === 1 && origs[0] === 1)) {
      D.dPages.textContent = "Cover";
    } else if (origs.indexOf(totalLogical) >= 0) {
      D.dPages.textContent = "Back Cover";
    } else if (origs.length <= 1) {
      D.dPages.textContent = "Page " + minOrig + " / " + totalLogical;
    } else {
      D.dPages.textContent = "Pages " + minOrig + "–" + maxOrig + " / " + totalLogical;
    }

    D.dFill.style.width = Math.round(Math.min(100, (maxOrig / Math.max(totalLogical, 1)) * 100)) + "%";

    var atEnd = S.currentIdx >= S.lastSpreadIdx;

    D.dPrev.disabled = S.currentIdx <= 0;
    D.dNext.disabled = atEnd;

    D.edgeL.classList.toggle("off", S.currentIdx <= 0);
    D.edgeR.classList.toggle("off", atEnd);
  };

  UI.updateHint = function () {
    if (S.coverAnimating) {
      UI.hideHint();
      return;
    }

    if (S.N <= 0) {
      UI.hideHint();
      return;
    }

    if (S.currentIdx === 0) {
      UI.showHint(S.isMobile ? "Tap or swipe to turn" : "Flip the cover to open");
    } else {
      UI.hideHint();
    }
  };

  UI.updateEnd = function () {
    if (S.N <= 0) {
      UI.hideEnd();
      return;
    }

    var atEnd = S.isPortrait
      ? (S.currentIdx >= S.N - 1)
      : (S.currentIdx >= S.lastSpreadIdx);

    if (atEnd) UI.showEnd();
    else UI.hideEnd();
  };

  UI.showHint = function (txt) {
    if (!D.hint || !D.hintTxt) return;
    D.hintTxt.textContent = txt;
    D.hint.classList.add("show");
  };

  UI.hideHint = function () {
    if (!D.hint) return;
    D.hint.classList.remove("show");
  };

  UI.showEnd = function () {
    if (!D.endCard) return;
    D.endCard.classList.add("show");
  };

  UI.hideEnd = function () {
    if (!D.endCard) return;
    D.endCard.classList.remove("show");
  };

  UI.showTip = function (text) {
    if (!D.sheetTip) return;
    D.sheetTip.textContent = text;
    D.sheetTip.classList.add("show");
  };

  UI.hideTip = function () {
    if (!D.sheetTip) return;
    D.sheetTip.classList.remove("show");
  };

  UI.moveTip = function (e) {
    if (!D.sheetTip) return;

    var x = e.clientX + 16;
    var y = e.clientY + 16;
    var w = D.sheetTip.offsetWidth || 140;
    var h = D.sheetTip.offsetHeight || 34;

    if (x + w > window.innerWidth - 10) x = e.clientX - w - 16;
    if (y + h > window.innerHeight - 10) y = e.clientY - h - 16;

    D.sheetTip.style.left = x + "px";
    D.sheetTip.style.top = y + "px";
  };

  UI.showSparks = function (dir) {
    if (!D.flash || !D.sparks) return;

    D.flash.classList.remove("side-l", "side-r", "side-b");
    D.flash.classList.add(dir < 0 ? "side-l" : (dir > 0 ? "side-r" : "side-b"));
    D.flash.classList.add("active");

    if (S.sparkTimer) return;

    S.sparkTick = 0;
    S.sparkTimer = setInterval(function () {
      UI.spawnSpark();
      UI.spawnSpark();
      S.sparkTick++;
    }, 70);

    UI.spawnSpark();
    UI.spawnSpark();
  };

  UI.hideSparks = function () {
    if (D.flash) {
      D.flash.classList.remove("active");
    }

    if (S.sparkTimer) {
      clearInterval(S.sparkTimer);
      S.sparkTimer = null;
    }
  };

  UI.spawnSpark = function () {
    if (!D.sparks) return;

    var side = Math.random() > 0.5 ? 1 : -1;
    var xPct = side > 0 ? (93 + Math.random() * 7) : (Math.random() * 7);
    var drift = side * (24 + Math.random() * 40);
    var rot = -55 + Math.random() * 110;

    var line = document.createElement("div");
    line.className = "spark";
    line.style.height = (14 + Math.random() * 48) + "px";
    line.style.left = xPct + "%";
    line.style.top = (4 + Math.random() * 88) + "%";
    line.style.setProperty("--rot", rot + "deg");
    line.style.setProperty("--drift", drift + "px");

    D.sparks.appendChild(line);

    setTimeout(function () {
      if (line.parentNode) line.parentNode.removeChild(line);
    }, 520);

    if (Math.random() > 0.42) {
      var dot = document.createElement("div");
      dot.className = "spark-dot";
      dot.style.left = xPct + "%";
      dot.style.top = (8 + Math.random() * 84) + "%";
      dot.style.setProperty("--drift", drift + "px");
      dot.style.setProperty("--fall", (-8 + Math.random() * 20) + "px");

      D.sparks.appendChild(dot);

      setTimeout(function () {
        if (dot.parentNode) dot.parentNode.removeChild(dot);
      }, 470);
    }
  };

  UI.wake = function () {
    if (!D.reader) return;

    D.reader.classList.remove("idle");
    clearTimeout(S.idleTimer);

    S.idleTimer = setTimeout(function () {
      if (!S.isJumping && !S.coverAnimating) {
        D.reader.classList.add("idle");
      }
    }, 2800);
  };

  UI.failLoad = function (msg) {
    if (!D.loader || !D.loaderTxt) return;

    D.loader.classList.remove("gone");
    D.loader.classList.add("err");
    D.loaderTxt.textContent = msg;
  };

  /* ================= ZOOM ================= */

  Zoom.isOpen = function () {
    return S.zoom.open;
  };

  Zoom.getSources = function () {
    if (!S.inner.length) return [];

    var indices = [];

    if (S.isPortrait) {
      indices.push(S.currentIdx);
    } else {
      indices.push(S.currentIdx);
      indices.push(S.currentIdx + 1);
    }

    var arr = [];

    indices.forEach(function (i) {
      if (i < 0 || i >= S.inner.length) return;

      var meta = S.pageMeta[i];

      if (meta && meta.kind === "background") return;

      if (S.inner[i]) arr.push(S.inner[i]);
    });

    if (!arr.length && S.total >= 1) {
      arr.push(U.pageUrl(1));
    }

    return arr;
  };

  Zoom.getLabel = function () {
    if (!S.inner.length) return "Zoom";

    var totalLogical = S.total + 1;
    var origs = Lay.originalPagesForCurrentSpread();

    if (!origs.length) return "Cover";

    if (origs.indexOf(totalLogical) >= 0) {
      return "Back Cover";
    }

    if (origs.length === 1) {
      if (origs[0] === 1) return "Cover";
      return "Page " + origs[0];
    }

    return "Pages " + origs[0] + "–" + origs[1];
  };

  Zoom.applyTransform = function () {
    if (!D.zoomPages) return;

    D.zoomPages.style.transform =
      "translate(" + S.zoom.tx + "px," + S.zoom.ty + "px) scale(" + S.zoom.scale + ")";

    if (D.zoomPercent) {
      D.zoomPercent.textContent = Math.round(S.zoom.scale * 100) + "%";
    }
  };

  Zoom.fit = function () {
    if (!D.zoomStage || !D.zoomPages) return;

    var imgs = D.zoomPages.querySelectorAll("img");
    if (!imgs.length) return;

    var rect = D.zoomStage.getBoundingClientRect();
    var gap = 12;
    var totalW = 0;
    var maxH = 0;

    imgs.forEach(function (img, i) {
      totalW += (img.naturalWidth || img.width || 1);
      maxH = Math.max(maxH, img.naturalHeight || img.height || 1);

      if (i < imgs.length - 1) totalW += gap;
    });

    var fit = Math.min(
      (rect.width - 32) / Math.max(totalW, 1),
      (rect.height - 32) / Math.max(maxH, 1)
    );

    fit = U.clampNum(fit, 0.05, 1);

    S.zoom.fitScale = fit;
    S.zoom.minScale = fit * 0.75;
    S.zoom.maxScale = Math.max(8, fit * 10);
    S.zoom.scale = fit;
    S.zoom.tx = 0;
    S.zoom.ty = 0;

    Zoom.applyTransform();
  };

  Zoom.open = function () {
    if (!D.zoomOverlay || !D.zoomPages || !D.zoomStage) return;

    var srcs = Zoom.getSources();
    if (!srcs.length) return;

    D.zoomPages.innerHTML = "";
    D.zoomLabel.textContent = Zoom.getLabel();

    var loaded = 0;

    srcs.forEach(function (src) {
      var img = document.createElement("img");
      img.src = src;
      img.alt = "";
      img.draggable = false;

      img.onload = function () {
        loaded++;
        if (loaded === srcs.length) Zoom.fit();
      };

      img.onerror = function () {
        loaded++;
        if (loaded === srcs.length) Zoom.fit();
      };

      D.zoomPages.appendChild(img);
    });

    D.zoomOverlay.hidden = false;

    requestAnimationFrame(function () {
      D.zoomOverlay.classList.add("open");
    });

    S.zoom.open = true;
    S.zoom.scale = 1;
    S.zoom.tx = 0;
    S.zoom.ty = 0;

    Zoom.applyTransform();
  };

  Zoom.close = function () {
    if (!D.zoomOverlay) return;

    S.zoom.open = false;
    D.zoomOverlay.classList.remove("open");

    setTimeout(function () {
      D.zoomOverlay.hidden = true;

      if (D.zoomPages) {
        D.zoomPages.innerHTML = "";
      }
    }, 180);
  };

  Zoom.by = function (factor, clientX, clientY) {
    if (!D.zoomStage) return;

    var rect = D.zoomStage.getBoundingClientRect();

    var px = (clientX == null ? rect.width / 2 : clientX - rect.left) - rect.width / 2;
    var py = (clientY == null ? rect.height / 2 : clientY - rect.top) - rect.height / 2;

    var oldScale = S.zoom.scale;
    var nextScale = U.clampNum(oldScale * factor, S.zoom.minScale, S.zoom.maxScale);

    if (nextScale === oldScale) return;

    var ratio = nextScale / oldScale;

    S.zoom.tx = px - (px - S.zoom.tx) * ratio;
    S.zoom.ty = py - (py - S.zoom.ty) * ratio;
    S.zoom.scale = nextScale;

    Zoom.applyTransform();
  };

  Zoom.getTwoPointerInfo = function () {
    var pts = Array.from(S.zoom.pointers.values());

    if (pts.length < 2) return null;

    return {
      dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
      midX: (pts[0].x + pts[1].x) / 2,
      midY: (pts[0].y + pts[1].y) / 2
    };
  };

  Zoom.bind = function () {
    if (D.zoomStage) {
      D.zoomStage.addEventListener("pointerdown", function (e) {
        e.preventDefault();

        try {
          D.zoomStage.setPointerCapture(e.pointerId);
        } catch (err) {}

        S.zoom.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (S.zoom.pointers.size === 1) {
          S.zoom.dragging = true;
          S.zoom.moved = false;
          S.zoom.downX = e.clientX;
          S.zoom.downY = e.clientY;
          S.zoom.lastX = e.clientX;
          S.zoom.lastY = e.clientY;
          D.zoomStage.classList.add("dragging");
        } else if (S.zoom.pointers.size === 2) {
          S.zoom.dragging = false;

          var info = Zoom.getTwoPointerInfo();

          if (info) {
            S.zoom.lastDist = info.dist;
            S.zoom.lastMidX = info.midX;
            S.zoom.lastMidY = info.midY;
          }
        }
      });

      D.zoomStage.addEventListener("pointermove", function (e) {
        if (!S.zoom.pointers.has(e.pointerId)) return;

        S.zoom.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (S.zoom.pointers.size === 1 && S.zoom.dragging) {
          var dx = e.clientX - S.zoom.lastX;
          var dy = e.clientY - S.zoom.lastY;

          if (
            Math.abs(e.clientX - S.zoom.downX) > 6 ||
            Math.abs(e.clientY - S.zoom.downY) > 6
          ) {
            S.zoom.moved = true;
          }

          S.zoom.lastX = e.clientX;
          S.zoom.lastY = e.clientY;

          S.zoom.tx += dx;
          S.zoom.ty += dy;

          Zoom.applyTransform();
        } else if (S.zoom.pointers.size === 2) {
          S.zoom.moved = true;

          var info = Zoom.getTwoPointerInfo();
          if (!info) return;

          var midDX = info.midX - S.zoom.lastMidX;
          var midDY = info.midY - S.zoom.lastMidY;

          S.zoom.tx += midDX;
          S.zoom.ty += midDY;

          if (S.zoom.lastDist > 0) {
            var factor = info.dist / S.zoom.lastDist;
            Zoom.by(factor, info.midX, info.midY);
          }

          S.zoom.lastDist = info.dist;
          S.zoom.lastMidX = info.midX;
          S.zoom.lastMidY = info.midY;

          Zoom.applyTransform();
        }
      });

      function endZoomPointer(e) {
        S.zoom.pointers.delete(e.pointerId);

        try {
          D.zoomStage.releasePointerCapture(e.pointerId);
        } catch (err) {}

        if (S.zoom.pointers.size === 1) {
          var p = Array.from(S.zoom.pointers.values())[0];

          S.zoom.dragging = true;
          S.zoom.lastX = p.x;
          S.zoom.lastY = p.y;
          S.zoom.lastDist = 0;
        } else if (S.zoom.pointers.size === 0) {
          S.zoom.dragging = false;
          S.zoom.lastDist = 0;
          D.zoomStage.classList.remove("dragging");

          var now = Date.now();

          if (
            !S.zoom.moved &&
            now - S.zoom.lastTapTime < 300 &&
            Math.abs(e.clientX - S.zoom.lastTapX) < 24 &&
            Math.abs(e.clientY - S.zoom.lastTapY) < 24
          ) {
            if (S.zoom.scale > S.zoom.fitScale * 1.08) {
              S.zoom.scale = S.zoom.fitScale;
              S.zoom.tx = 0;
              S.zoom.ty = 0;
              Zoom.applyTransform();
            } else {
              Zoom.by(2.2, e.clientX, e.clientY);
            }

            S.zoom.lastTapTime = 0;
          } else {
            S.zoom.lastTapTime = now;
            S.zoom.lastTapX = e.clientX;
            S.zoom.lastTapY = e.clientY;
          }
        } else {
          S.zoom.lastDist = 0;
        }
      }

      D.zoomStage.addEventListener("pointerup", endZoomPointer);
      D.zoomStage.addEventListener("pointercancel", endZoomPointer);

      D.zoomStage.addEventListener("wheel", function (e) {
        e.preventDefault();

        var factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
        Zoom.by(factor, e.clientX, e.clientY);
      }, { passive: false });

      D.zoomStage.addEventListener("dblclick", function (e) {
        if (S.zoom.scale > S.zoom.fitScale * 1.08) {
          S.zoom.scale = S.zoom.fitScale;
          S.zoom.tx = 0;
          S.zoom.ty = 0;
          Zoom.applyTransform();
        } else {
          Zoom.by(2.2, e.clientX, e.clientY);
        }
      });
    }

    if (D.rZoom) {
      D.rZoom.addEventListener("click", Zoom.open);
    }

    if (D.zoomInBtn) {
      D.zoomInBtn.addEventListener("click", function () {
        Zoom.by(1.25);
      });
    }

    if (D.zoomOutBtn) {
      D.zoomOutBtn.addEventListener("click", function () {
        Zoom.by(1 / 1.25);
      });
    }

    if (D.zoomResetBtn) {
      D.zoomResetBtn.addEventListener("click", Zoom.fit);
    }

    if (D.zoomCloseBtn) {
      D.zoomCloseBtn.addEventListener("click", Zoom.close);
    }
  };

  /* ================= AUDIO / VOICEOVER ================= */

  A.state = S.audio;

  A.normalizeManifest = function (raw) {
    var out = {
      baseUrl: E.config.audioBaseUrl || "book/audio",
      pages: {}
    };

    if (!raw || typeof raw !== "object") return out;

    if (raw.baseUrl) {
      out.baseUrl = String(raw.baseUrl).replace(/\/+$/, "");
    }

    var pages = raw.pages || raw;

    function addFiles(page, files) {
      var key = String(page);

      if (!key || key === "undefined" || key === "null") return;

      if (!out.pages[key]) out.pages[key] = [];

      if (typeof files === "string") files = [files];

      if (!Array.isArray(files)) return;

      files.forEach(function (f) {
        if (!f) return;

        var src = typeof f === "string"
          ? f
          : (f.src || f.file || f.url || "");

        src = String(src).trim();

        if (src) out.pages[key].push(src);
      });
    }

    if (Array.isArray(pages)) {
      pages.forEach(function (item) {
        if (!item) return;

        var page = item.page != null ? item.page : item.id;
        var files = item.files || item.audio || item.src || item.urls;

        if (page != null) addFiles(page, files);
      });
    } else if (pages && typeof pages === "object") {
      Object.keys(pages).forEach(function (k) {
        if (k === "baseUrl" || k === "note" || k.charAt(0) === "_") return;
        addFiles(k, pages[k]);
      });
    }

    return out;
  };

  A.loadManifest = function () {
    var url = E.config.audioManifestUrl;

    if (!url) {
      A.state.manifest = A.normalizeManifest(null);
      return Promise.resolve();
    }

    return fetch(url, { cache: "no-store" })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .catch(function () {
        return null;
      })
      .then(function (raw) {
        A.state.manifest = A.normalizeManifest(raw);
      });
  };

  A.fileListForPage = function (page) {
    if (!A.state.manifest || !A.state.manifest.pages) return [];

    var arr = A.state.manifest.pages[String(page)];
    return Array.isArray(arr) ? arr : [];
  };

  A.encodePath = function (file) {
    if (!file) return "";

    file = String(file).trim();

    if (
      /^https?:\/\//i.test(file) ||
      /^data:/i.test(file) ||
      file.charAt(0) === "/"
    ) {
      return file;
    }

    return file
      .split("/")
      .map(function (part) {
        return encodeURIComponent(part);
      })
      .join("/");
  };

  A.urlFor = function (file) {
    if (!file) return "";

    file = String(file).trim();

    if (
      /^https?:\/\//i.test(file) ||
      /^data:/i.test(file) ||
      file.charAt(0) === "/"
    ) {
      return file;
    }

    var base = A.state.manifest && A.state.manifest.baseUrl
      ? A.state.manifest.baseUrl
      : (E.config.audioBaseUrl || "book/audio");

    base = String(base).replace(/\/+$/, "");

    return base + "/" + A.encodePath(file);
  };

  A.currentSpreadKey = function () {
    if (!S.N) return "";

    var origs = Lay.originalPagesForCurrentSpread();

    if (origs.length) return origs.join(",");

    var p = Lay.currentOriginalPage();
    return p ? String(p) : "";
  };

  A.queueForCurrentView = function () {
    var origs = Lay.originalPagesForCurrentSpread();

    if (!origs.length) {
      var p = Lay.currentOriginalPage();
      origs = p ? [p] : [];
    }

    var q = [];

    origs.forEach(function (page) {
      A.fileListForPage(page).forEach(function (file) {
        var url = A.urlFor(file);
        if (url) q.push(url);
      });
    });

    return q;
  };

  A.updateButton = function () {
    if (!D.rAudio) return;

    D.rAudio.classList.toggle("off", !A.state.enabled);
    D.rAudio.classList.toggle("playing", !!A.state.playing);

    D.rAudio.title = A.state.enabled ? "Voiceover on" : "Voiceover muted";
    D.rAudio.setAttribute(
      "aria-label",
      A.state.enabled ? "Mute voiceover" : "Unmute voiceover"
    );
  };

  A.ensurePlayer = function () {
    if (A.state.player) return A.state.player;

    var p = new Audio();
    p.preload = "auto";

    p.addEventListener("ended", function () {
      if (p._token !== A.state.token) return;
      A.playNext();
    });

    p.addEventListener("error", function () {
      if (p._token !== A.state.token) return;
      A.playNext();
    });

    p.addEventListener("play", function () {
      if (p._token !== A.state.token) return;
      A.state.playing = true;
      A.updateButton();
    });

    p.addEventListener("pause", function () {
      if (p._token !== A.state.token) return;
      A.state.playing = false;
      A.updateButton();
    });

    A.state.player = p;
    return p;
  };

  A.stop = function () {
    A.state.token++;
    A.state.queue = [];
    A.state.queueIndex = 0;
    A.state.pageKey = "";
    A.state.playing = false;

    if (A.state.player) {
      try {
        A.state.player.pause();
        A.state.player._token = A.state.token;
        A.state.player.removeAttribute("src");
        A.state.player.load();
      } catch (e) {}
    }

    A.updateButton();
  };

  A.playCurrent = function () {
    if (!A.state.enabled) {
      A.stop();
      return;
    }

    if (A.state.queueIndex >= A.state.queue.length) {
      A.stop();
      return;
    }

    var p = A.ensurePlayer();
    var url = A.state.queue[A.state.queueIndex];

    p._token = A.state.token;
    p.src = url;

    var pr = p.play();

    if (pr && typeof pr.catch === "function") {
      pr.catch(function (err) {
        if (err && err.name === "AbortError") return;

        A.state.playing = false;
        A.updateButton();
      });
    }
  };

  A.playNext = function () {
    if (A.state.queueIndex >= A.state.queue.length - 1) {
      A.stop();
      return;
    }

    A.state.queueIndex++;
    A.playCurrent();
  };

  A.sync = function (force) {
    if (!A.state.manifest) return;

    if (!A.state.enabled) {
      if (A.state.queue.length || A.state.playing) A.stop();
      return;
    }

    if (S.isInitializing || S.isJumping || S.coverAnimating) return;
    if (!S.N || S.pageW <= 0 || S.pageH <= 0) return;

    var key = A.currentSpreadKey();

    if (!key) return;

    if (!force && A.state.pageKey === key) return;

    var q = A.queueForCurrentView();

    A.state.pageKey = key;

    if (!q.length) {
      A.stop();
      A.state.pageKey = key;
      return;
    }

    A.state.token++;
    A.state.queue = q;
    A.state.queueIndex = 0;

    A.playCurrent();
    A.updateButton();
  };

  A.toggle = function () {
    A.state.enabled = !A.state.enabled;

    if (!A.state.enabled) {
      A.stop();
    } else {
      A.sync(true);
    }

    A.updateButton();
  };

  /* ================= EVENTS ================= */

  function visibleSheetsFor(container) {
    return container === D.stackR ? S.stackRVisible : S.stackLVisible;
  }

  function hoverMarkerFor(container) {
    return container === D.stackR ? S.stackRHover : S.stackLHover;
  }

  function stackIndexFromEvent(container, e) {
    var arr = visibleSheetsFor(container);

    if (!arr.length) return -1;

    var rect = container.getBoundingClientRect();
    if (rect.width <= 0) return -1;

    var frac = (e.clientX - rect.left) / rect.width;

    if (frac < 0) frac = 0;
    if (frac >= 1) frac = 0.999999;

    var idx = Math.floor(frac * arr.length);

    if (idx < 0) idx = 0;
    if (idx >= arr.length) idx = arr.length - 1;

    return idx;
  }

  function setStackHoverMarker(container, idx) {
    var marker = hoverMarkerFor(container);
    var arr = visibleSheetsFor(container);

    if (!marker || idx < 0 || !arr.length) {
      if (marker) marker.style.opacity = "0";
      return;
    }

    var rect = container.getBoundingClientRect();
    var segW = rect.width / arr.length;
    var markW = Math.max(3, segW);
    var left = idx * segW + segW / 2 - markW / 2;

    if (left < 0) left = 0;
    if (left + markW > rect.width) left = Math.max(0, rect.width - markW);

    marker.style.width = markW + "px";
    marker.style.left = left + "px";
    marker.style.opacity = "1";
  }

  function stackInteractionBlocked(container) {
    if (S.isPortrait) return true;

    if (Lay.isCoverView()) return true;

    if (container === D.stackL && Lay.isFirstInteriorView()) {
      return true;
    }

    return false;
  }

  function bindStack(container) {
    if (!container) return;

    container.addEventListener("pointermove", function (e) {
      if (stackInteractionBlocked(container)) {
        UI.hideTip();

        var m = hoverMarkerFor(container);
        if (m) m.style.opacity = "0";

        return;
      }

      var idx = stackIndexFromEvent(container, e);

      if (idx < 0) {
        UI.hideTip();

        var m1 = hoverMarkerFor(container);
        if (m1) m1.style.opacity = "0";

        return;
      }

      var arr = visibleSheetsFor(container);
      var sheet = arr[idx];

      UI.showTip(sheet && sheet.dataset.label ? sheet.dataset.label : "");
      UI.moveTip(e);
      setStackHoverMarker(container, idx);
    });

    container.addEventListener("pointerleave", function () {
      UI.hideTip();

      var marker = hoverMarkerFor(container);
      if (marker) marker.style.opacity = "0";
    });

    container.addEventListener("click", function (e) {
      if (stackInteractionBlocked(container)) return;

      if (S.isJumping || S.coverAnimating) return;

      var idx = stackIndexFromEvent(container, e);
      if (idx < 0) return;

      var arr = visibleSheetsFor(container);
      var sheet = arr[idx];

      if (!sheet) return;

      var target = parseInt(sheet.dataset.spread, 10);

      if (!isNaN(target)) {
        Sharp.hide();
        Flip.jumpToSpread(target, true);
      }
    });
  }

  E.events.bindAll = function () {
    E.events.bindReaderControls();
    E.events.bindAudio();
    E.events.bindDock();
    E.events.bindEdges();
    E.events.bindStageClick();
    E.events.bindStacks();
    E.events.bindSharpInteraction();
    E.events.bindKeyboard();
    E.events.bindResize();
    E.events.bindIdle();

    Zoom.bind();
  };

  E.events.bindAudio = function () {
    if (D.rAudio) {
      D.rAudio.addEventListener("click", A.toggle);
    }

    if (D.reader) {
      D.reader.addEventListener("pointerdown", function () {
        if (!A.state.enabled) return;
        if (!A.state.queue.length) return;
        if (A.state.queueIndex >= A.state.queue.length) return;

        if (A.state.player && A.state.player.paused && !A.state.playing) {
          A.playCurrent();
        }
      }, { passive: true });
    }

    A.updateButton();
  };

  E.events.bindReaderControls = function () {
    if (D.endAgain) {
      D.endAgain.addEventListener("click", function () {
        if (S.coverAnimating) return;

        UI.hideEnd();
        Sharp.hide();
        Flip.jumpToInner(0, false);
      });
    }

    if (D.rFs) {
      D.rFs.addEventListener("click", function () {
        if (!document.fullscreenElement) {
          (D.reader.requestFullscreen
            ? D.reader.requestFullscreen()
            : Promise.resolve()
          ).catch(function () {});
        } else {
          document.exitFullscreen().catch(function () {});
        }
      });
    }
  };

  E.events.bindDock = function () {
    D.dNext.addEventListener("click", function () {
      Sharp.hide();
      Flip.stopHeld();
      Flip.requestFlip(1);
    });

    D.dPrev.addEventListener("click", function () {
      Sharp.hide();
      Flip.stopHeld();
      Flip.requestFlip(-1);
    });

    D.dTrack.addEventListener("click", function (e) {
      if (S.isJumping || S.coverAnimating) return;

      var rect = D.dTrack.getBoundingClientRect();
      var frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

      var totalLogical = S.total + 1;
      var targetOrig = Math.max(
        1,
        Math.min(totalLogical, Math.round(frac * (totalLogical - 1)) + 1)
      );

      Sharp.hide();
      Flip.jumpToInner(Lay.indexForOriginalPage(targetOrig), true);
    });

    D.dPages.addEventListener("click", function () {
      if (S.isJumping || S.coverAnimating) return;

      var input = document.createElement("input");
      input.type = "number";
      input.className = "page-input";

      var totalLogical = S.total + 1;

      input.min = "1";
      input.max = String(totalLogical);
      input.value = String(Lay.currentOriginalPage());

      D.dPages.style.display = "none";
      D.dPages.parentNode.insertBefore(input, D.dPages);

      input.focus();
      input.select();

      var finished = false;

      function cleanup(jump) {
        if (finished) return;

        finished = true;

        var val = parseInt(input.value, 10);

        if (input.parentNode) input.parentNode.removeChild(input);

        D.dPages.style.display = "";

        if (jump && !isNaN(val)) {
          Sharp.hide();
          Flip.jumpToInner(Lay.indexForOriginalPage(val), true);
        }

        UI.updateUIAll();
      }

      input.addEventListener("keydown", function (e) {
        e.stopPropagation();

        if (e.key === "Enter") {
          e.preventDefault();
          cleanup(true);
        } else if (e.key === "Escape") {
          cleanup(false);
        }
      });

      input.addEventListener("blur", function () {
        cleanup(true);
      });
    });
  };

  E.events.bindEdges = function () {
    D.edgeR.addEventListener("click", function () {
      Sharp.hide();
      Flip.stopHeld();
      Flip.requestFlip(1);
    });

    D.edgeL.addEventListener("click", function () {
      Sharp.hide();
      Flip.stopHeld();
      Flip.requestFlip(-1);
    });
  };

  E.events.bindStageClick = function () {
    D.stage.addEventListener("click", function (e) {
      if (S.coverAnimating || S.isJumping) return;
      if (e.target !== D.stage && e.target !== D.bookWrap) return;

      var rect = D.bookWrap.getBoundingClientRect();
      var midX = rect.left + rect.width / 2;

      Sharp.hide();
      Flip.requestFlip(e.clientX < midX ? -1 : 1);
    });
  };

  E.events.bindStacks = function () {
    bindStack(D.stackR);
    bindStack(D.stackL);
  };

  E.events.bindSharpInteraction = function () {
    if (!D.reader) return;

    D.reader.addEventListener("pointerdown", function (e) {
      if (!e.target.closest("#r-stage")) return;

      Sharp.hide();
    }, { passive: true });
  };

  E.events.bindKeyboard = function () {
    document.addEventListener("keydown", function (e) {
      if (D.zoomOverlay && !D.zoomOverlay.hidden) {
        if (e.key === "Escape") {
          Zoom.close();
          e.preventDefault();
          return;
        }

        if (e.key === "+" || e.key === "=") {
          Zoom.by(1.25);
          e.preventDefault();
          return;
        }

        if (e.key === "-" || e.key === "_") {
          Zoom.by(1 / 1.25);
          e.preventDefault();
          return;
        }

        if (e.key === "0") {
          Zoom.fit();
          e.preventDefault();
          return;
        }

        return;
      }

      if (D.reader.hidden) return;
      if (e.target && (e.target.tagName === "INPUT" || e.target.isContentEditable)) return;

      if (e.key === "z" || e.key === "Z") {
        Zoom.open();
        return;
      }

      if (e.key === "m" || e.key === "M") {
        A.toggle();
        return;
      }

      var dir = 0;

      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") dir = 1;
      else if (e.key === "ArrowLeft" || e.key === "PageUp") dir = -1;
      else return;

      e.preventDefault();

      if (S.isJumping) return;

      Sharp.hide();

      if (e.repeat) {
        Flip.startHeld(dir);
      } else {
        Flip.stopHeld();
        Flip.requestFlip(dir);

        clearTimeout(S.holdTimeout);
        S.holdTimeout = setTimeout(function () {
          Flip.startHeld(dir);
        }, 320);
      }
    });

    document.addEventListener("keyup", function (e) {
      if (
        e.key === "ArrowRight" ||
        e.key === "ArrowLeft" ||
        e.key === "PageUp" ||
        e.key === "PageDown" ||
        e.key === " "
      ) {
        clearTimeout(S.holdTimeout);
        Flip.stopHeld();
      }
    });
  };

  E.events.bindResize = function () {
    var resizeTimer = null;

    function handleResize() {
      if (D.reader.hidden || S.isInitializing || S.coverAnimating) return;

      var oldMobile = S.isMobile;
      var oldW = S.pageW;
      var oldH = S.pageH;
      var oldPortrait = S.isPortrait;
      var currentOrig = Lay.currentOriginalPage();

      Lay.computeLayout();
      Sharp.layout();

      if (oldMobile !== S.isMobile && S.N > 0) {
        Lay.rebuildInner();
        Lay.buildStacks();

        var targetIdx = Lay.indexForOriginalPage(currentOrig);
        Reader.createFlipbook(targetIdx, true);

        return;
      }

      if (
        oldPortrait !== S.isPortrait ||
        Math.abs(oldW - S.pageW) >= 2 ||
        Math.abs(oldH - S.pageH) >= 2
      ) {
        var start = UI.getCurrentIndex();

        if (S.N > 0) {
          Reader.createFlipbook(start, true);
        }
      } else {
        UI.updateUIAll();
        Sharp.sync();
        A.sync(false);
      }

      if (Zoom.isOpen()) {
        Zoom.fit();
      }
    }

    window.addEventListener("resize", function () {
      if (D.reader.hidden) return;

      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(handleResize, 180);
    });

    document.addEventListener("fullscreenchange", function () {
      if (!D.reader.hidden) setTimeout(handleResize, 80);
    });
  };

  E.events.bindIdle = function () {
    ["mousemove", "touchstart", "keydown"].forEach(function (ev) {
      D.reader.addEventListener(ev, UI.wake, { passive: true });
    });
  };

  /* ================= READER ================= */

  Reader.destroyFlipbook = function () {
    Sharp.clear();
    A.stop();

    if (S.pageFlip) {
      try {
        S.pageFlip.destroy();
      } catch (e) {}

      S.pageFlip = null;
    }

    if (D.mount) D.mount.innerHTML = "";

    S.isInitializing = false;
  };

  Reader.createFlipbook = function (startIndex, hideLoader) {
    Reader.destroyFlipbook();

    if (!L.hasPageFlip()) {
      var detail = L.pageFlipLastError && L.pageFlipLastError.message
        ? L.pageFlipLastError.message
        : "St.PageFlip is not available.";

      UI.failLoad("Page flip library is not ready. " + detail);
      return;
    }

    if (!S.inner.length) {
      UI.failLoad("No pages to display.");
      return;
    }

    S.isInitializing = true;
    S.suppressLoader = !!hideLoader;
    S.sfState = "read";

    var flipEl = document.createElement("div");
    flipEl.id = "flipbook";

    flipEl.style.position = "relative";
    flipEl.style.width = "100%";
    flipEl.style.height = "100%";
    flipEl.style.transform = "none";

    D.mount.appendChild(flipEl);

    try {
      S.pageFlip = new St.PageFlip(flipEl, {
        width: S.pageW,
        height: S.pageH,
        size: "fixed",
        showCover: false,
        usePortrait: S.isPortrait,
        flippingTime: S.RM ? 1 : 660,
        maxShadowOpacity: 0.78,
        mobileScrollSupport: false,
        startPage: Lay.clampInner(startIndex),
        startZIndex: 0,
        autoSize: false,
        clickEventForward: true,
        disableFlipByClick: false
      });
    } catch (e) {
      S.isInitializing = false;
      UI.failLoad("Could not start page flip: " + (e && e.message ? e.message : e));
      return;
    }

    S.pageFlip.on("init", function () {
      S.isInitializing = false;
      S.currentIdx = Lay.clampInner(startIndex);

      stabilizeFlipbookGeometry();
      enhanceCanvasQuality();

      if (!S.suppressLoader) D.loader.classList.add("gone");

      D.bookWrap.classList.add("visible");
      D.reader.classList.add("is-open");

      UI.updateUIAll();
      Sharp.sync();
      A.sync(true);
    });

    S.pageFlip.on("flip", function (e) {
      var idx = (e && typeof e.data === "number") ? e.data : UI.getCurrentIndex();

      S.currentIdx = Lay.clampInner(idx);

      Sharp.hide();

      stabilizeFlipbookGeometry();
      enhanceCanvasQuality();

      UI.updateUIAll();
      A.sync(false);

      setTimeout(function () {
        if (S.sfState === "read") {
          Sharp.sync();
        }
      }, 80);
    });

    S.pageFlip.on("changeState", function (e) {
      S.sfState = (e && e.data) ? e.data : "read";

      stabilizeFlipbookGeometry();
      enhanceCanvasQuality();

      if (S.sfState === "read") {
        UI.updateUIAll();
        Sharp.sync();
        A.sync(false);

        if (S.heldLoopRunning) {
          setTimeout(Flip.heldLoop, 30);
        }
      } else {
        Sharp.hide();
      }
    });

    S.pageFlip.loadFromImages(S.inner);
  };

  Reader.openAuto = function () {
    Flip.stopHeld();
    UI.hideSparks();

    Sharp.clear();
    A.stop();

    S.pageMeta = [];

    S.sourceW = 0;
    S.sourceH = 0;
    S.renderW = 0;
    S.renderH = 0;
    S.renderScale = 1;
    S.backgroundNormalizedSrc = "";

    if (Zoom.isOpen()) {
      Zoom.close();
    }

    Reader.destroyFlipbook();

    S.pagesUrl = String(E.config.pagesUrl || "book").replace(/\/+$/, "");
    S.title = E.config.title || "";

    D.rTitle.textContent = S.title || "Loading…";

    if (D.rDl) {
      if (E.config.pdfUrl) {
        D.rDl.href = E.config.pdfUrl;
        D.rDl.hidden = false;
      } else {
        D.rDl.hidden = true;
      }
    }

    S.total = 1;
    S.inner = [];
    S.pageMeta = [];
    S.N = 0;
    S.maxSpread = 0;
    S.lastSpreadIdx = 0;
    S.currentIdx = 0;

    S.jumpToken++;
    S.isJumping = false;
    S.sfState = "read";

    S.coverAnimToken++;
    S.coverAnimating = false;
    S.dragTurn = 0;
    S.viewMode = "book";

    D.loader.classList.remove("err", "gone");
    D.loaderTxt.textContent = "Preparing book";

    D.reader.hidden = false;
    D.reader.classList.remove("is-open", "idle");

    document.body.style.overflow = "hidden";

    UI.hideHint();
    UI.hideEnd();
    UI.hideTip();

    D.bookWrap.classList.remove(
      "visible",
      "sharp-on"
    );

    var manifestTitle = "";

    U.loadImage(U.pageUrl(1)).then(function (im) {
      if (!im.naturalWidth || !im.naturalHeight) {
        throw new Error("bad first page");
      }

      S.sourceW = im.naturalWidth;
      S.sourceH = im.naturalHeight;
      S.aspect = im.naturalWidth / im.naturalHeight;

      var mUrl = S.pagesUrl + "/manifest.json";

      return fetch(mUrl, { cache: "no-store" })
        .then(function (r) {
          if (!r.ok) throw new Error("manifest " + r.status);
          return r.json();
        })
        .then(function (m) {
          manifestTitle = (m && m.title) ? String(m.title) : "";

          var mp = parseInt(m && m.pages, 10);
          if (mp > 0) return mp;

          return U.probeTotal();
        })
        .catch(function () {
          return U.probeTotal();
        });
    }).then(function (t) {
      S.total = Math.max(1, t);

      if (!S.title && manifestTitle) {
        S.title = manifestTitle;
        D.rTitle.textContent = manifestTitle;
        document.title = manifestTitle;
      }

      return U.prepareBackground();
    }).then(function () {
      return L.ensurePageFlip().then(function () {
        Lay.computeLayout();
        Lay.rebuildInner();
        Lay.buildStacks();

        Sharp.layout();

        Reader.createFlipbook(0, false);
      });
    }).catch(function (e) {
      var msg = (e && e.message) ? e.message : String(e);

      if (/PageFlip|page-flip|St\.PageFlip|import|ESM|Script/i.test(msg)) {
        UI.failLoad(
          "Page flip library could not be loaded. Allow CDN access to page-flip. Details: " +
          msg
        );
      } else {
        UI.failLoad(
          "Couldn't load this book. The page images may still be generating — try again in a minute. (" +
          msg +
          ")"
        );
      }
    });
  };

  /* ================= MAIN ================= */

  E.main.boot = function () {
    E.cacheDom();
    E.events.bindAll();

    A.loadManifest()
      .catch(function () {})
      .then(function () {
        Reader.openAuto();
      });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", E.main.boot);
  } else {
    E.main.boot();
  }
})();
