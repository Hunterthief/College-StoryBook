(function () {
  "use strict";

  window.EPSF = window.EPSF || {};
  var E = window.EPSF;

  E.config = Object.assign({
    pagesUrl: "book",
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
