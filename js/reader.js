// NTH SHELF V87 — V79 BASELINE / BOUNDARY-SET FALLBACK
// V73 is authoritative when it contains the tap. V87 boundary-set fallback runs only after a miss.
// V87 is based on the last known-good V79 baseline; only the fallback selection method is changed.

// reader.js — the reading experience: paging, zoom/pan, modes, themes

const PANEL_ZOOM_KEY = "longbox_panel_zoom_enabled";
const BUBBLE_ZOOM_KEY = "longbox_bubble_zoom_enabled";
const BUBBLE_ALT_ZOOM_KEY = "longbox_bubble_alt_zoom_enabled";
const HOLD_MS = 500; // long-press duration to trigger bubble zoom

// Keep an admitted on-map owner bound to its source while geometry is awaited.
// The geometry router still runs; only a result with unchanged data may recover
// the original identity. A copied proof never creates a selection on its own.
// Keep an admitted on-map owner bound to its source while geometry is awaited.
// The geometry router still runs; only a result with unchanged data may recover
// the original identity. A copied proof never creates a selection on its own.
const PanelTapSelection = (() => {
  const sessions = new WeakMap(), immutable = new WeakSet();
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function equal(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i] || own(a, i) !== own(b, i)) return false;
    return true;
  }
  function frozen(value, seen = new Set()) {
    if (!value || typeof value !== 'object') return typeof value !== 'function';
    if (immutable.has(value)) return true;
    if (!Object.isFrozen(value) || seen.has(value)) return false;
    seen.add(value);
    for (const key of Reflect.ownKeys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !own(d, 'value') || !frozen(d.value, seen)) return false;
    }
    seen.delete(value); immutable.add(value); return true;
  }
  function graph(value) {
    const rows = [], seen = new Set();
    function visit(v) {
      if (typeof v === 'function') throw Error('Selection evidence must be data');
      if (!v || typeof v !== 'object' || frozen(v) || seen.has(v)) return;
      seen.add(v);
      const keys = Reflect.ownKeys(v), values = [], enumerable = [];
      for (const key of keys) {
        const d = Object.getOwnPropertyDescriptor(v, key);
        if (!d || !own(d, 'value')) throw Error('Selection evidence cannot contain accessors');
        values.push(d.value); enumerable.push(d.enumerable);
      }
      rows.push({ value: v, prototype: Object.getPrototypeOf(v), keys, values, enumerable });
      values.forEach(visit);
    }
    visit(value); return rows;
  }
  function unchanged(rows) {
    return rows.every(q => Object.getPrototypeOf(q.value) === q.prototype &&
      equal(q.keys, Reflect.ownKeys(q.value)) && q.keys.every((key, i) => {
        const d = Object.getOwnPropertyDescriptor(q.value, key);
        return d && own(d, 'value') && d.value === q.values[i] && d.enumerable === q.enumerable[i];
      }));
  }
  function source(img) {
    const a = [img.src, img.currentSrc, img.naturalWidth, img.naturalHeight, img.width, img.height, img.complete];
    return a[6] !== false && a[2] > 0 && a[3] > 0 ? a : null;
  }
  function current(s) {
    if (!s || s.invalid) return false;
    try {
      const r = s.reader, img = r.getPanelImageContext?.()?.img, state = img && source(img);
      if (r.currentPanels !== s.owners || !equal(s.items, s.owners) ||
          r.comic !== s.comic || r.index !== s.index || r.mode !== s.mode ||
          r._panelLoadToken !== s.loadToken || r.panelOverlayToken !== s.overlayToken ||
          r.scale > 1.02 || img !== s.img || !state || !equal(state, s.source) || !unchanged(s.graph)) s.invalid = true;
    } catch (_) { s.invalid = true; }
    return !s.invalid;
  }
  function observe(r) {
    let record = sessions.get(r);
    if (!record) { record = { active: null, wrappers: new Map() }; sessions.set(r, record); }
    for (const name of ['displayPanelContours', 'findPanelAt', 'zoomToPanel']) {
      if (record.wrappers.get(name) === r[name] || typeof r[name] !== 'function') continue;
      const old = r[name], wrapped = function(...args) {
        current(record.active);
        try { return old.apply(this, args); } finally { current(record.active); }
      };
      record.wrappers.set(name, wrapped); r[name] = wrapped;
    }
    return record;
  }
  function finish(s) {
    if (!s) return;
    if (s.record.active === s) s.record.active = null;
    if (s.listening) {
      try { s.img.removeEventListener('load', s.invalidate); } catch (_) {}
      try { s.img.removeEventListener('error', s.invalidate); } catch (_) {}
    }
  }
  function cancel(r) {
    const s = sessions.get(r)?.active;
    if (s) { s.invalid = true; finish(s); }
  }
  function begin(r, panel) {
    const record = observe(r);
    cancel(r);
    let s;
    try {
      const owners = r.currentPanels;
      if (!Array.isArray(owners) || !owners.includes(panel)) return null;
      const contours = r.panelContours(panel), display = contours && r.displayPanelContours(panel, contours);
      if (!Array.isArray(display) || !display.length) return null;
      const img = r.getPanelImageContext?.()?.img, state = img && source(img);
      if (!state) return null;
      const keys = Reflect.ownKeys(panel), fields = keys.map(k => Object.getOwnPropertyDescriptor(panel, k));
      if (fields.some(d => !d || !own(d, 'value'))) return null;
      s = { reader: r, record, panel, owners, items: owners.slice(), comic: r.comic, index: r.index,
        mode: r.mode, loadToken: r._panelLoadToken, overlayToken: r.panelOverlayToken, img, source: state,
        graph: graph(owners), display, keys, fields, invalid: false };
      s.invalidate = () => { s.invalid = true; };
      if (typeof img.addEventListener === 'function' && typeof img.removeEventListener === 'function') {
        s.listening = true; img.addEventListener('load', s.invalidate); img.addEventListener('error', s.invalidate);
      }
      record.active = s;
      if (!current(s)) { finish(s); return null; }
      return s;
    } catch (_) { finish(s); return null; }
  }
  function hold(s, source) {
    if (!current(s)) return false;
    s.held = true; s.holdSource = source; return true;
  }
  function sameContours(a, b) {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!Array.isArray(a[i]) || !Array.isArray(b[i]) || a[i].length !== b[i].length) return false;
      for (let j = 0; j < a[i].length; j++) {
        const p = a[i][j], q = b[i][j];
        if (!p || !q || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x !== q.x || p.y !== q.y) return false;
      }
    }
    return true;
  }
  function resolve(s, shaped) {
    if (!s) return shaped;
    if (!current(s)) return null;
    try {
      const display = s.reader.displayPanelContours(s.panel, s.reader.panelContours(s.panel));
      if (!current(s) || !display?.length) return null;
      if (display !== s.display && (!s.held || !sameContours(display, s.display))) return s.held ? null : shaped;
      const extra = Reflect.ownKeys(shaped).filter(k => !s.keys.includes(k));
      // The generic held structural route copies contours and labels its
      // temporary result orthogonal. Those labels must not erase an already
      // proved contour identity when every geometric value is unchanged.
      const genericHold = s.held && s.holdSource === 'STRUCTURAL-GRID' && shaped._geometryOwner === 'orthogonal-authority' && shaped._geometryType === 'orthogonal';
      const identical = extra.every(k => k === '_tap' || k === '_baselinePanelCount') &&
        s.keys.every((k, i) => {
          const d = Object.getOwnPropertyDescriptor(shaped, k);
          if (!d || !own(d, 'value') || d.enumerable !== s.fields[i].enumerable) return false;
          return d.value === s.fields[i].value ||
            s.held && k === '_contours' && sameContours(d.value, s.fields[i].value) ||
            genericHold && (k === '_geometryOwner' || k === '_geometryType');
        });
      return identical ? s.panel : shaped;
    } catch (_) { return null; }
  }
  return { begin, current, resolve, finish, cancel, hold };
})();

// Every single tap, including an off-map fallback, belongs to one live input.
// This guard checks source/lifecycle state and shallow ordered map identities;
// the canonical owner's existing proof validation stays in PanelTapSelection.
const PanelTapRequest = (() => {
  const active = new WeakMap();
  const source = img => img && [img.src, img.currentSrc, img.naturalWidth,
    img.naturalHeight, img.width, img.height, img.complete];
  const own = (o, i) => Object.prototype.hasOwnProperty.call(o, i);
  function bindOwners(s, owners = s.reader.currentPanels) {
    s.owners = owners;
    s.items = Array.isArray(s.owners) ? s.owners.slice() : null;
  }
  function sameOwners(s) {
    if (s.reader.currentPanels !== s.owners) return false;
    if (!s.items) return true;
    if (s.owners.length !== s.items.length) return false;
    for (let i = 0; i < s.items.length; i++) {
      if (s.owners[i] !== s.items[i] || own(s.owners, i) !== own(s.items, i)) return false;
    }
    return true;
  }
  function finish(s) {
    if (!s) return;
    if (active.get(s.reader) === s) active.delete(s.reader);
    if (s.listening) {
      s.listening = false;
      try { s.img.removeEventListener('load', s.invalidate); } catch (_) {}
      try { s.img.removeEventListener('error', s.invalidate); } catch (_) {}
    }
  }
  function cancel(r) {
    const s = active.get(r);
    if (s) { s.invalid = true; finish(s); }
  }
  function begin(r) {
    cancel(r);
    const s = { reader: r, comic: r.comic, index: r.index, mode: r.mode,
      loadToken: r._panelLoadToken, overlayToken: r.panelOverlayToken,
      owners: r.currentPanels, detection: r._panelDetection, invalid: false };
    active.set(r, s);
    s.invalidate = () => { s.invalid = true; finish(s); };
    try {
      bindOwners(s);
      s.img = r.getPanelImageContext?.()?.img;
      s.source = source(s.img);
      if (typeof s.img?.addEventListener === 'function' && typeof s.img?.removeEventListener === 'function') {
        s.listening = true;
        s.img.addEventListener('load', s.invalidate);
        s.img.addEventListener('error', s.invalidate);
      }
    } catch (_) { s.invalidate(); }
    return s;
  }
  function current(s, awaitingDetection = false) {
    if (!s || s.invalid || active.get(s.reader) !== s) return false;
    try {
      const r = s.reader, img = r.getPanelImageContext?.()?.img, state = source(img);
      if (r.comic !== s.comic || r.index !== s.index || r.mode !== s.mode ||
          r._panelLoadToken !== s.loadToken || r.panelOverlayToken !== s.overlayToken ||
          r.scale > 1.02 || (!awaitingDetection && !sameOwners(s)) ||
          img !== s.img || state?.length !== s.source?.length ||
          state?.some((value, i) => value !== s.source[i])) s.invalidate();
    } catch (_) { s.invalidate(); }
    return !s.invalid;
  }
  function acceptDetection(s, pending, panels) {
    if (!current(s, true)) return false;
    const r = s.reader;
    if (r._panelDetection !== pending || pending.token !== r._panelLoadToken ||
        (r.currentPanels === s.owners && !sameOwners(s)) ||
        (Array.isArray(panels) && r.currentPanels !== s.owners && r.currentPanels !== panels)) { s.invalidate(); return false; }
    // The awaited identity pass intentionally publishes a new owner array.
    // Bind it before lookup; later owner-map replacements cancel this input.
    bindOwners(s);
    return true;
  }
  function beforeDetectionPublish(r, pending, panels) {
    const s = active.get(r);
    if (!s) return;
    // Check the pre-detection map before the loader intentionally replaces it.
    // An unrelated replacement must not be hidden by that expected commit.
    if (s.detection !== pending) cancel(r);
    else if (current(s)) {
      // Snapshot the exact ordered owners at this synchronous publication.
      // A later promise callback must not edit the result before tap admission.
      bindOwners(s, panels);
    }
  }
  return { begin, current, acceptDetection, beforeDetectionPublish, finish, cancel };
})();

const Reader = {
 comic: null,
 pageUrls: [],       // object URLs, lazily filled
 index: 0,
 mode: "single",      // single | two-page | scroll | manga | webcomic
 theme: "dark",        // dark | sepia | light
 scale: 1,
 tx: 0,
 ty: 0,
 chromeVisible: true,
 chromeTimer: null,
 _twoPageEnteredFullscreen: false,
 _autoScrollEnabled: false,
 _autoScrollAnimation: null,
 _autoScrollLastTime: 0,
 _autoScrollSpeed: 38,
 _autoScrollPosition: null,
 _autoScrollObservedPosition: null,
 _autoScrollPaused: false,
  _autoScrollControlHideTimer: null,
  _autoScrollDrag: null,
 _twoPageOrientationLocked: false,
 _initialReaderGuideShown: false,

 currentPanels: [],       // detected panel rects for the visible page, fractional coords
 panelZoomEnabled: localStorage.getItem(PANEL_ZOOM_KEY) !== "0",
 bubbleZoomEnabled: localStorage.getItem(BUBBLE_ZOOM_KEY) !== "0",
 bubbleAltZoomEnabled: localStorage.getItem(BUBBLE_ALT_ZOOM_KEY) !== "0",
 bubbleOverlayActive: false,
 panelOverlayActive: false,
 panelOverlayToken: 0,
 _bubbleRequestToken: 0,
 focusMode: null,          // null | panel | bubble
 focusAnimationTimer: null,
 _panelLoadToken: 0,      // guards against a slow detection landing on the wrong page

 els: {},

 init() {
   this.els.view = document.getElementById("reader-view");
   this.els.stage = document.getElementById("reader-stage");
   this.els.viewport = document.getElementById("page-viewport");
   this.els.chrome = document.getElementById("reader-chrome");
   this.els.title = document.getElementById("reader-title");
   this.els.slider = document.getElementById("page-slider");
   this.els.sliderLabel = document.getElementById("page-slider-label");
   this.els.loading = document.getElementById("reader-loading");
   this.els.bookmarkFlag = document.getElementById("bookmark-flag");
   this.els.bubbleToggle = document.getElementById("bubble-zoom-toggle");
   this.els.debugPanel = document.getElementById("debug-panel");
   this.els.helpDrawer = document.getElementById("help-drawer");
   this.nativePageTurn = new LongboxNativePageTurn(this);

   // v59.23: real Turn.js takeover for Page mode.
   this.turnPageMode = new LongboxPageMode({
     canTurn: () => this.scale <= 1.02 && !this.focusMode,
     getIssue: () => this.comic,
     getPageUrl: (i) => this.getPageUrl(i),
     getIndex: () => this.index,
     setIndex: (i) => {
       this.index = Math.max(0, Math.min(this.comic.pageCount - 1, i));
       this.updateSliderLabel();
       this.updateBookmarkFlag();
       this.saveProgress();
     },
     onPageChanged: (i) => {
       this.index = Math.max(0, Math.min(this.comic.pageCount - 1, i));
       this.updateSliderLabel();
       this.updateBookmarkFlag();
       this.saveProgress();
       this.loadPanelsForCurrentPage();
     },
     onState: (s) => this.debugLog(`Turn.js: ${s}`)
   });
   this.useTurnJSPageMode = true;

   document.getElementById("reader-back").addEventListener("click", () => this.close());
   document.getElementById("reader-bookmark").addEventListener("click", () => this.toggleBookmark());
   document.getElementById("reader-help").addEventListener("click", () => this.openHelpDrawer());

   this.els.readerPrev = document.getElementById("reader-prev");
   this.els.readerNext = document.getElementById("reader-next");
   this.els.readerPrev?.addEventListener("click", (event) => {
     event.stopPropagation();
     this.openAdjacentIssue(-1);
   });
   this.els.readerNext?.addEventListener("click", (event) => {
     event.stopPropagation();
     this.openAdjacentIssue(1);
   });
    this.els.autoScrollToggle = document.getElementById("auto-scroll-toggle");
    this.els.autoScrollToggle?.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggleAutoScroll();
    });
    this.els.autoScrollPanel = document.getElementById("auto-scroll-control-panel");
    this.els.autoScrollSpeed = document.getElementById("auto-scroll-speed");
    this.els.autoScrollPlay = document.getElementById("auto-scroll-play");
    this.els.autoScrollValue = document.getElementById("auto-scroll-value");
    this.els.autoScrollSlower = document.getElementById("auto-scroll-slower");
    this.els.autoScrollFaster = document.getElementById("auto-scroll-faster");
    for (const [button, step] of [[this.els.autoScrollSlower, -1], [this.els.autoScrollFaster, 1]]) {
      button?.addEventListener("click", (event) => {
        event.stopPropagation();
        this.setAutoScrollSpeed((Math.round(this._autoScrollSpeed / 38 * 100) + step) / 100);
        this.revealAutoScrollControls();
      });
    }
    this.setAutoScrollSpeed(this._autoScrollSpeed / 38);

    const wakeAutoScrollControls = () => this.revealAutoScrollControls();
    const holdAutoScrollControls = () => this.keepAutoScrollControlsVisible();

    this.els.autoScrollPanel?.addEventListener("pointerdown", (event) => {
      const panel = this.els.autoScrollPanel;
      const rect = panel?.getBoundingClientRect();
      const inDragStrip = rect &&
        event.clientY >= rect.top - 10 &&
        event.clientY <= rect.top + 18;

      if (inDragStrip || !this._isAutoScrollInteractiveTarget(event.target)) {
        this.startAutoScrollPanelDrag(event);
      } else {
        holdAutoScrollControls();
      }
    });
    this.els.autoScrollPanel?.addEventListener("pointermove", (event) => {
      this.moveAutoScrollPanelDrag(event);
    });
    this.els.autoScrollPanel?.addEventListener("pointerup", (event) => {
      this.endAutoScrollPanelDrag(event);
      wakeAutoScrollControls();
    });
    this.els.autoScrollPanel?.addEventListener("pointercancel", (event) => {
      this.endAutoScrollPanelDrag(event);
      wakeAutoScrollControls();
    });
    this.els.autoScrollPanel?.addEventListener("focusin", holdAutoScrollControls);
    this.restoreAutoScrollPanelPosition();

    this.els.autoScrollSpeed?.addEventListener("input", (event) => {
      this.revealAutoScrollControls();
      this.setAutoScrollSpeed(event.target.value);
    });
    this.els.autoScrollSpeed?.addEventListener("change", wakeAutoScrollControls);

    this.els.autoScrollPlay?.addEventListener("click", (event) => {
      event.stopPropagation();
      this.keepAutoScrollControlsVisible();
      this.toggleAutoScrollPause();
    });

   this.els.twoPageExitFullscreen = document.getElementById("two-page-exit-fullscreen");
   this.els.twoPageExitFullscreen?.addEventListener("click", () => this.exitTwoPageFullscreen());
   document.addEventListener("fullscreenchange", () => this.handleTwoPageFullscreenChange());
   window.addEventListener("orientationchange", () => this.updateTwoPageFullscreenButton());
   window.addEventListener("resize", () => this.updateTwoPageFullscreenButton(), { passive: true });
   screen.orientation?.addEventListener?.("change", () => this.updateTwoPageFullscreenButton());
   document.getElementById("help-drawer-close").addEventListener("click", () => this.closeHelpDrawer());
   this.els.helpDrawer.addEventListener("click", (e) => {
     if (e.target === this.els.helpDrawer) this.closeHelpDrawer();
   });
   this.els.bubbleToggle.addEventListener("click", () => this.toggleBubbleAltZoom());
   this.updateBubbleToggleUI();
   this.bindDebugToggle();

   document.querySelectorAll(".reader-modes .mode-pill").forEach((btn) => {
     btn.addEventListener("click", () => this.setMode(btn.dataset.mode));
   });
   document.querySelectorAll(".theme-swatch").forEach((btn) => {
     btn.addEventListener("click", () => this.setTheme(btn.dataset.theme));
   });
   this.els.slider.addEventListener("input", (e) => {
     this.goTo(parseInt(e.target.value, 10), { fromSlider: true });
   });

   this.bindZoomGestures();
   this.bindNavigationSwipe();
   this.bindGestures();

   let continuousTimer = null;
   const settleContinuous = () => {
     if (!(this.mode === "scroll" || this.mode === "manga" || this.mode === "webcomic")) return;
     clearTimeout(continuousTimer);
     continuousTimer = setTimeout(async () => {
       await this.stabilizeContinuousLayout();
       if (this.mode === "scroll" || this.mode === "manga") {
         const h = this.els.stage.clientHeight;
         if (h > 0) {
           this.els.viewport.style.height = `${h}px`;
           this.els.stage.querySelectorAll(".scroll-page").forEach(wrap => {
             wrap.style.height = `${h}px`;
           });
         }
       }
     }, 100);
   };
   window.addEventListener("resize", settleContinuous, { passive: true });
   window.addEventListener("orientationchange", settleContinuous, { passive: true });
   if (window.visualViewport) {
     window.visualViewport.addEventListener("resize", settleContinuous, { passive: true });
   }
   screen.orientation?.addEventListener?.("change", settleContinuous);
 },

 async open(comicId, startPage = null) {
   PanelTapRequest.cancel(this);
   this.comic = await LongboxDB.getComic(comicId);
   if (!this.comic) return;
   if (typeof PanelMap !== "undefined" && PanelMap.beginIssue) PanelMap.beginIssue(comicId);
   LongboxDB.updateComic(comicId, { lastOpenedAt: Date.now() });
   const requestedPage = Number.isInteger(startPage) ? startPage : (this.comic.lastPage || 0);
   this.index = Math.max(0, Math.min((this.comic.pageCount || 1) - 1, requestedPage));
   this.mode = this.comic.readMode || "single";
   if (this.mode !== "two-page" && this._nativeFullscreen) {
     window.NthShelfNative?.setImmersive(false);
     this._nativeFullscreen = false;
   }
   this.theme = this.comic.theme || "dark";
   this.pageUrls = new Array(this.comic.pageCount).fill(null);
   this._pageDims = new Array(this.comic.pageCount).fill(null);
   this.scale = 1; this.tx = 0; this.ty = 0;

   this.els.title.textContent = this.comic.title;
   this.els.slider.max = this.comic.pageCount - 1;
   this.updateAdjacentIssueControls();
   this.applyTheme();
   this.applyModeClass();
   this.updateModePills();
   this.updateAutoScrollControl();
   this.updateThemeSwatches();
   this.showChrome(true);

   if (this.mode === "two-page") await this.enterTwoPageFullscreenLandscape();
   await this.render();
   this.showChrome();
},

 async getAdjacentIssues() {
   if (!this.comic) return { previous: null, next: null };

   try {
     const comics = await LongboxDB.getAllComics();

     // Prefer explicit Detect Series metadata. Collection membership is the
     // fallback for libraries where series metadata has not been assigned.
     let siblings = [];
     if (this.comic.seriesKey) {
       siblings = comics.filter((comic) =>
         comic.id !== this.comic.id &&
         comic.seriesKey &&
         comic.seriesKey === this.comic.seriesKey
       );
     }

     if (siblings.length < 1 && this.comic.collectionId) {
       siblings = comics.filter((comic) =>
         comic.id !== this.comic.id &&
         comic.collectionId === this.comic.collectionId
       );
     }

     if (!siblings.length) return { previous: null, next: null };

     const issueNumber = (comic) => {
       const n = Number(comic.issueNumber);
       return Number.isFinite(n) ? n : null;
     };

     const currentNumber = issueNumber(this.comic);

     siblings.sort((a, b) => {
       const an = issueNumber(a), bn = issueNumber(b);
       if (an != null && bn != null && an !== bn) return an - bn;
       if (an != null && bn == null) return -1;
       if (an == null && bn != null) return 1;
       return String(a.title || "").localeCompare(
         String(b.title || ""), undefined, { numeric: true }
       );
     });

     if (currentNumber != null) {
       let previous = null;
       let next = null;

       for (const comic of siblings) {
         const n = issueNumber(comic);
         if (n == null) continue;
         if (n < currentNumber && (!previous || n > issueNumber(previous))) previous = comic;
         if (n > currentNumber && (!next || n < issueNumber(next))) next = comic;
       }
       return { previous, next };
     }

     const all = [this.comic, ...siblings].sort((a, b) =>
       String(a.title || "").localeCompare(
         String(b.title || ""), undefined, { numeric: true }
       )
     );
     const index = all.findIndex((comic) => comic.id === this.comic.id);
     return {
       previous: index > 0 ? all[index - 1] : null,
       next: index >= 0 && index < all.length - 1 ? all[index + 1] : null
     };
   } catch (err) {
     console.warn("Nth Shelf adjacent issue lookup failed:", err);
     return { previous: null, next: null };
   }
 },

 async updateAdjacentIssueControls() {
   if (!this.els.readerPrev || !this.els.readerNext) return;

   const { previous, next } = await this.getAdjacentIssues();
   this._adjacentIssues = { previous, next };

   this.els.readerPrev.disabled = !previous;
   this.els.readerNext.disabled = !next;

   this.els.readerPrev.title = previous
     ? `Previous issue: ${previous.title}`
     : "No previous issue";
   this.els.readerNext.title = next
     ? `Next issue: ${next.title}`
     : "No next issue";

   this.els.readerPrev.setAttribute(
     "aria-label",
     previous ? `Previous issue: ${previous.title}` : "No previous issue"
   );
   this.els.readerNext.setAttribute(
     "aria-label",
     next ? `Next issue: ${next.title}` : "No next issue"
   );
 },

 async openAdjacentIssue(direction) {
   const target = direction < 0
     ? this._adjacentIssues?.previous
     : this._adjacentIssues?.next;

   if (!target) return;

   this.saveProgress();
   await this.open(target.id);
 },

 close() {
   PanelTapRequest.cancel(this);
   window.NthShelfNative?.setImmersive(false);
   this._nativeFullscreen = false;
   this.turnPageMode?.destroy();
   this.saveProgress();
   if (typeof PanelMap !== "undefined" && PanelMap.endIssue) PanelMap.endIssue(this.comic?.id);
   this.revokeAll();
   window.LongboxApp.closeReader();
 },

 revokeAll() {
   for (const url of this.pageUrls) {
     if (url) URL.revokeObjectURL(url);
   }
 },

 async getPageUrl(i) {
   if (i < 0 || i >= this.comic.pageCount) return null;
   if (this.pageUrls[i]) return this.pageUrls[i];
   const blob = await LongboxDB.getPage(this.comic.id, i);
   if (!blob) return null;
   const url = URL.createObjectURL(blob);
   this.pageUrls[i] = url;
   return url;
 },

 async render() {
   this.resetZoom({ animate: false });
   if (this.mode === "two-page") {
     await this.renderTwoPage();
   } else if (this.mode === "scroll" || this.mode === "manga" || this.mode === "webcomic") {
     await this.renderContinuous();
   } else {
     await this.renderPaged();
   }
   this.updateSliderLabel();
   this.updateBookmarkFlag();
   this.saveProgress();

   // Warm the rest of this issue in the background. Mode changes already
   // pass through render(), so every mode benefits without blocking display.
   this.precacheIssuePages();
 },

 async precacheIssuePages() {
   const comicId = this.comic?.id;
   const count = this.comic?.pageCount || 0;
   if (!comicId || !count) return;
   const token = `${comicId}:${this.comic.updatedAt || ""}`;
   if (this._precacheToken === token && this._precacheComplete) return;
   if (this._precachePromise && this._precacheToken === token) return;

   this._precacheToken = token;
   this._precacheComplete = false;
   this._precachePromise = (async () => {
     const batchSize = 4;
     for (let start = 0; start < count; start += batchSize) {
       if (this.comic?.id !== comicId) return;
       await Promise.all(
         Array.from(
           { length: Math.min(batchSize, count - start) },
           async (_, n) => {
             const i = start + n;
             try {
               const url = await this.getPageUrl(i);
               if (!url) return;

               const probe = new Image();
               probe.src = url;
               await new Promise(resolve => {
                 if (probe.complete && probe.naturalWidth) return resolve();
                 probe.onload = () => resolve();
                 probe.onerror = () => resolve();
               });

               if (probe.naturalWidth && probe.naturalHeight) {
                 this._pageDims[i] = {
                   width: probe.naturalWidth,
                   height: probe.naturalHeight
                 };
               }
             } catch (_) {}
           }
         )
       );
       if (this.debugMode) {
         this.debugLog(
           `issue pre-cache: ${Math.min(start + batchSize, count)}/${count} page URLs ready`
         );
       }
       await new Promise(resolve => setTimeout(resolve, 0));
     }
     if (this.comic?.id === comicId) {
       this._precacheComplete = true;
       if (this.debugMode) this.debugLog(`issue pre-cache complete: ${count}/${count}`);
     }
   })().finally(() => {
     if (this.comic?.id === comicId) this._precachePromise = null;
   });
   return this._precachePromise;
 },

 async preflightPageImage(i) {
   const url = await this.getPageUrl(i);
   if (!url) return null;

   // Decode off-DOM so the existing mode can remain visible while the next
   // mode prepares its first page. The browser cache makes the subsequent
   // on-DOM image assignment effectively immediate.
   try {
     const probe = new Image();
     probe.src = url;
     if (probe.decode) await probe.decode();
     if (probe.naturalWidth && probe.naturalHeight) {
       this._pageDims[i] = {
         width: probe.naturalWidth,
         height: probe.naturalHeight
       };
     }
   } catch (_) {
     // A failed decode should not block the reader; renderPaged/renderContinuous
     // will still attempt the normal image load.
   }
   return url;
 },

 async renderPaged() {
    if (this.mode === "single" && this.useTurnJSPageMode && this.turnPageMode) {
      const detectionBeforeRender = this._panelDetection;
      const ok = await this.turnPageMode.render(this.els.viewport);
      if (ok) {
        this.prefetch();
        // A page-deck turn can start the current page's fresh detection while
        // render is pending. Keep that new load instead of immediately
        // launching a duplicate whose result would supersede the first one.
        const detectionAfterRender = this._panelDetection;
        const startedCurrentLoad = detectionAfterRender &&
          detectionAfterRender !== detectionBeforeRender &&
          detectionAfterRender.token === this._panelLoadToken &&
          detectionAfterRender.comicId === this.comic?.id &&
          detectionAfterRender.pageIndex === this.index;
        if (!startedCurrentLoad) this.loadPanelsForCurrentPage();
        this.updateSliderLabel();
        this.updateBookmarkFlag();
        return;
      }
      this.debugLog("Turn.js Page Mode unavailable; using normal page renderer.");
    }

    this.els.viewport.style.display = "flex";
    this.els.viewport.style.width = "100%";
    this.els.viewport.style.height = "100%";
    this.els.viewport.style.transform = "none";
    this.els.viewport.style.overflow = "hidden";
    this.els.viewport.scrollLeft = 0;
    this.els.viewport.scrollTop = 0;
    this.els.stage.scrollLeft = 0;
    this.els.stage.scrollTop = 0;

    const url = await this.preflightPageImage(this.index);

    this.els.viewport.innerHTML = "";
    if (url) {
      const img = document.createElement("img");
      img.src = url;
      img.draggable = false;
      this.els.viewport.appendChild(img);
    }

    this.prefetch();
    this.loadPanelsForCurrentPage();
 },

 async renderTwoPage() {
   const pageCount = this.comic?.pageCount || 0;
   if (!pageCount) return;

   // The current page remains the current page. We only choose a pair for
   // display; entering Two Page never rewrites this.index.
   const pairStart = this.index % 2 === 0
     ? this.index
     : Math.max(0, this.index - 1);
   const pairIndices = [pairStart, pairStart + 1].filter(i => i < pageCount);

   const urls = await Promise.all(
     pairIndices.map(i => this.preflightPageImage(i))
   );

   // A completely new DOM tree, unrelated to continuous-mode .scroll-page
   // elements and unrelated to any continuous-mode DOM.
   this.els.stage.classList.remove("mode-scroll", "mode-manga", "mode-webcomic");
   this.els.stage.classList.add("mode-two-page");
   this.els.stage.style.overflow = "hidden";
   this.els.stage.scrollLeft = 0;
   this.els.stage.scrollTop = 0;

   this.els.viewport.innerHTML = "";
   this.els.viewport.className = "page-viewport two-page-viewport";
   this.els.viewport.style.display = "flex";
   this.els.viewport.style.width = "100%";
   this.els.viewport.style.height = "100%";
   this.els.viewport.style.transform = "none";
   this.els.viewport.style.overflow = "hidden";
   this.els.viewport.style.flexDirection = "row";
   this.els.viewport.style.alignItems = "center";
   this.els.viewport.style.justifyContent = "center";
   this.els.viewport.style.gap = "8px";

   for (let n = 0; n < pairIndices.length; n++) {
     const url = urls[n];
     if (!url) continue;

     const pageIndex = pairIndices[n];
     const page = document.createElement("div");
     page.className = "two-page-page";
     page.dataset.index = String(pageIndex);

     const img = document.createElement("img");
     img.src = url;
     img.draggable = false;
     img.dataset.src = "loaded";

     const dims = this._pageDims?.[pageIndex];
     if (dims?.width && dims?.height) {
       img.width = dims.width;
       img.height = dims.height;
     }

     page.appendChild(img);
     this.els.viewport.appendChild(page);
   }

   this.prefetch();
   this.loadPanelsForCurrentPage();
   this.updateSliderLabel();
   this.updateBookmarkFlag();
 },

 async stabilizeContinuousLayout() {
   if (!(this.mode === "scroll" || this.mode === "manga" || this.mode === "webcomic")) return;

   await new Promise(resolve => {
     let frames = 3;
     const tick = () => {
       if (--frames <= 0) resolve();
       else requestAnimationFrame(tick);
     };
     requestAnimationFrame(tick);
   });

   if (!(this.mode === "scroll" || this.mode === "manga" || this.mode === "webcomic")) return;

   const stage = this.els.stage;
   const viewport = this.els.viewport;
   const width = stage.clientWidth;
   const height = stage.clientHeight;

   if (width > 0 && height > 0) {
     viewport.style.height = `${height}px`;
     if (this.mode === "webcomic") {
       viewport.style.width = `${width}px`;
     }
   }

   this.debugLog(`continuous layout settled: ${this.mode} ${width}x${height}`);
 },

 async loadContinuousPage(i) {
   if (i < 0 || i >= this.comic.pageCount) return;
   const wrap = this.els.stage.querySelector(`.scroll-page[data-index="${i}"]`);
   if (!wrap) return;
   const img = wrap.querySelector("img");
   if (!img || img.dataset.src !== "pending") return;

   img.dataset.src = "loading";
   const url = await this.getPageUrl(i);
   if (!url) {
     img.dataset.src = "pending";
     return;
   }
   img.src = url;
   if (img.decode) await img.decode().catch(() => {});

   if (img.naturalWidth && img.naturalHeight) {
     this._pageDims[i] = {
       width: img.naturalWidth,
       height: img.naturalHeight
     };
     wrap.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`;
   }
 },

 async renderContinuous() {
   await this.stabilizeContinuousLayout();
   const horizontal = this.mode === "scroll" || this.mode === "manga";
   const rtl = this.mode === "manga";

   // Prepare the page the user is currently on before destroying the old
   // mode's visible content. This removes the long black gap seen during
   // mode switches while leaving the existing look-ahead/back logic intact.
   const windowIndices = Array.from(
     { length: horizontal ? 7 : 3 },
     (_, n) => this.index + n - (horizontal ? 3 : 1)
   ).filter(i => i >= 0 && i < this.comic.pageCount);

   const windowUrls = await Promise.all(
     windowIndices.map(i => this.preflightPageImage(i))
   );
   const currentUrl = windowUrls[windowIndices.indexOf(this.index)] || null;

   this.els.stage.classList.toggle("mode-scroll", this.mode === "scroll");
   this.els.stage.classList.toggle("mode-manga", rtl);
   this.els.stage.classList.toggle("mode-webcomic", this.mode === "webcomic");
   this.els.viewport.innerHTML = "";
   this.els.viewport.style.transform = "";

   const frag = document.createDocumentFragment();
   if (this.comic.pageCount) {
     Array.from({ length: this.comic.pageCount }).forEach((_, i) => {
       const wrap = document.createElement("div");
       wrap.className = "scroll-page";
       wrap.dataset.index = i;
       const img = document.createElement("img");
       const dims = this._pageDims?.[i];
       if (dims?.width && dims?.height) {
         wrap.style.aspectRatio = `${dims.width} / ${dims.height}`;
         img.width = dims.width;
         img.height = dims.height;
       }

       if (i === this.index && currentUrl) {
         img.src = currentUrl;
         img.dataset.src = "loaded";
       } else {
         img.dataset.src = "pending";
       }
       wrap.appendChild(img);
       frag.appendChild(wrap);
     });
   }
   this.els.viewport.appendChild(frag);

   if (horizontal) {
     const pageHeight = this.els.stage.clientHeight;
     if (pageHeight > 0) {
       this.els.viewport.style.height = `${pageHeight}px`;
       this.els.stage.querySelectorAll(".scroll-page").forEach(wrap => {
         wrap.style.height = `${pageHeight}px`;
       });
     }
   }

   const currentWrap = this.els.stage.querySelector(
     `.scroll-page[data-index="${this.index}"]`
   );
   if (currentWrap) {
     await this.loadContinuousPage(this.index);

     // Keep a symmetric real-page window around the current page. Pending
     // wrappers have zero width; loading only forward makes a re-entered
     // Scroll/Manga reader unable to move backward because the pages behind
     // the current index contribute no scrollable geometry.
     const lookBehind = horizontal ? 3 : 1;
     const lookAhead = horizontal ? 3 : 1;
     for (let n = 1; n <= lookBehind; n++) {
       this.loadContinuousPage(this.index - n);
     }
     for (let n = 1; n <= lookAhead; n++) {
       this.loadContinuousPage(this.index + n);
     }
   }

   const io = new IntersectionObserver((entries) => {
     entries.forEach(async (entry) => {
       const wrap = entry.target;
       const i = parseInt(wrap.dataset.index, 10);
       if (entry.isIntersecting) {
         await this.loadContinuousPage(i);

         // Extend the real scrollable track in BOTH directions. This is
         // especially important after re-entering Scroll/Manga at a later
         // page, where the previous wrappers may still be zero-width.
         const lookBehind = horizontal ? 3 : 1;
         const lookAhead = horizontal ? 3 : 1;
         for (let n = 1; n <= lookBehind; n++) {
           this.loadContinuousPage(i - n);
         }
         for (let n = 1; n <= lookAhead; n++) {
           this.loadContinuousPage(i + n);
         }

         // During a Two Page -> continuous handoff, the preserved page is
         // authoritative until that exact page becomes visible. Intersection
         // Observer entries for neighboring pages must not steal the index
         // while the new layout is settling.
         if (this._continuousHandoffPending) {
           if (i === this._continuousHandoffIndex) {
             this.index = i;
             this.updateSliderLabel();
             this._continuousHandoffPending = false;
           }
         } else {
           this.index = i;
           this.updateSliderLabel();
         }
         this.updateBookmarkFlag();
         this.throttledSaveProgress();
       }
     });
   }, { root: this.els.stage, threshold: 0.5 });

   this.els.stage.querySelectorAll(".scroll-page").forEach((el) => io.observe(el));
   this._scrollObserver = io;

   if (horizontal) {
     const settledHeight = this.els.stage.clientHeight;
     if (settledHeight > 0) {
       this.els.viewport.style.height = `${settledHeight}px`;
       this.els.stage.querySelectorAll(".scroll-page").forEach(wrap => {
         wrap.style.height = `${settledHeight}px`;
       });
     }
   }

   requestAnimationFrame(() => {
     const targetIndex = this._continuousHandoffPending
       ? this._continuousHandoffIndex
       : this.index;
     const target = this.els.stage.querySelector(`.scroll-page[data-index="${targetIndex}"]`);
     if (target) {
       target.scrollIntoView({
         block: "start",
         inline: horizontal ? "nearest" : "nearest"
       });
     } else if (this._continuousHandoffPending) {
       // The target should exist, but don't leave stale handoff state behind
       // if a future renderer change prevents it from being created.
       this._continuousHandoffPending = false;
     }
   });
 },

 prefetch() {
   const step = this.mode === "two-page" ? 2 : 1;
   [this.index + step, this.index - 1].forEach((i) => this.getPageUrl(i));
 },

 preparePanelMaps(comicId=this.comic?.id,pageIndex=this.index) {
   if (!this.panelZoomEnabled || this.mode !== "single" || !comicId ||
       typeof PanelMap === "undefined" || !PanelMap.prepare) return;
   const logger = this.debugMode
     ? (msg) => this.debugLog(`[V2.79.05 map p${pageIndex}] ${msg}`)
     : null;
   (async()=>{
     try {
       const blob = await LongboxDB.getPage(comicId, pageIndex);
       if (!blob || this.comic?.id !== comicId) return;
       await PanelMap.prepare(comicId, pageIndex, blob, { logger });

       // Only warm the following page if the reader is still on this page.
       // A direct jump should prioritize its new current page instead of
       // spending worker time on an obsolete neighbor.
       if (this.comic?.id !== comicId || this.index !== pageIndex) return;
       const nextIndex = pageIndex + 1;
       if (nextIndex >= (this.comic?.pageCount || 0)) return;
       const nextBlob = await LongboxDB.getPage(comicId, nextIndex);
       if (nextBlob && this.comic?.id === comicId && this.index === pageIndex) {
         await PanelMap.prepare(comicId, nextIndex, nextBlob, { logger });
       }
     } catch (error) {
       if (logger) logger(`background preparation deferred: ${error?.message || error}`);
     }
   })();
 },

 async loadPanelsForCurrentPage() {
   PanelTapRequest.cancel(this);
   // V73: deliberately bypass the IndexedDB panel cache for this experiment.
   // Older panel rectangles must not influence the test.
   this.currentPanels = [];
   if (this.mode !== "single") return;

   const comicId = this.comic.id;
   const pageIndex = this.index;
   const token = ++this._panelLoadToken;
   const logger = this.debugMode ? (msg) => this.debugLog(`[V87 panels p${pageIndex}] ${msg}`) : null;

   // Prepare legacy rescue maps alongside the page-wide identity pass.
   // Early taps wait for identities; rescue maps remain lower priority.
   this.preparePanelMaps(comicId, pageIndex);

   const promise = (async () => {
     const url = await this.getPageUrl(pageIndex);
     return url ? PanelDetect.detect(url, logger) : [];
   })();
   const detection = this._panelDetection = { comicId, pageIndex, token, promise };
   const panels = await promise;

   if (token !== this._panelLoadToken || this.comic?.id !== comicId || this.index !== pageIndex || this.mode !== "single") return;
   PanelTapRequest.beforeDetectionPublish(this, detection, panels);
   this.currentPanels = panels;
   this._prepareCurvedHostPanels?.();
   this._prepareSharedTopPanels?.();
   this._preparePanelInteractions();
   if (logger) logger(`currentPanels set: ${panels.length} fresh page identities (${panels[0]?._identitySource || 'stable-gutter'})`);
 },

 // Authenticate and warm each displayed owner before an early tap resumes.
 // Source and owner generation checks still run in the family wrappers.
 _preparePanelInteractions() {
   const owners=this.currentPanels, comic=this.comic, index=this.index, token=this._panelLoadToken;
   if (!Array.isArray(owners) || this.mode !== "single") return;
   for (const panel of owners) {
     try { this.displayPanelContours(panel, this.panelContours(panel)); }
     catch (_) { /* Unavailable or rejected owners remain closed. */ }
     if (this.currentPanels !== owners || this.comic !== comic || this.index !== index || this._panelLoadToken !== token || this.mode !== "single") return;
   }
   // Some predecessor routers authenticate a narrower owner context on a hit.
   // Warm that path before the first user interaction, without opening a crop.
   for (const panel of owners) {
     const x=panel?.x+panel?.w/2, y=panel?.y+panel?.h/2;
     if (Number.isFinite(x) && Number.isFinite(y)) {
       try { this.findPanelAt(x,y); } catch (_) { }
     }
     if (this.currentPanels !== owners || this.comic !== comic || this.index !== index || this._panelLoadToken !== token || this.mode !== "single") return;
   }
 },

 getPanelImageContext() {
   // Turn.js keeps multiple page images in the viewport. Resolve the image
   // belonging to the page Turn.js says is currently visible.
   if (this.mode === "single" &&
       this.useTurnJSPageMode &&
       this.turnPageMode?.book) {
     try {
       const book = this.turnPageMode.book;
       const pageNumber = book.currentPage;
       const data = book.data();
       const pageObj = data?.pageObjs?.[pageNumber];
       const img = pageObj?.[0]?.querySelector("img");
       if (img) {
         const rect = img.getBoundingClientRect();
         if (rect.width > 1 && rect.height > 1) {
           return { img, rect, pageNumber };
         }
       }
     } catch (_) {}
   }
   const img = this.els.viewport.querySelector("img");
   const rect = img?.getBoundingClientRect();
   if (img && rect && rect.width > 1 && rect.height > 1) {
     return { img, rect, pageNumber: this.index + 1 };
   }
   return null;
 },

 // Terminal source owners never wrap legacy grid/refine/Reader methods.
 // Reserved claims are intercepted even when their version is malformed.
 terminalSourceRoute(panel) {
   if (typeof PanelPanoramaOwnership !== 'undefined' && PanelPanoramaOwnership.isClaim(panel)) return PanelPanoramaOwnership;
   if (typeof PanelTerminalAppearance !== 'undefined' && PanelTerminalAppearance.isClaim(panel)) return PanelTerminalAppearance;
   if (typeof PanelTerminalContext !== 'undefined' && PanelTerminalContext.isClaim(panel)) return PanelTerminalContext;
   return null;
 },
 terminalSourceContours(panel) {
   const route = this.terminalSourceRoute(panel);
   return route ? route.panelContours(panel, this.getPanelImageContext()?.img) : null;
 },

 panelContours(panel) {
   if(panel?._identitySource==='source-layout-frame')return typeof PanelSourceLayout!=='undefined'&&PanelSourceLayout.validateImage(panel,this.getPanelImageContext()?.img)?panel._contours:null;
   return typeof PanelGeometryOrthogonal!=='undefined'?PanelGeometryOrthogonal._provenContours(panel):null;
 },

 displayPanelContours(panel, contours=this.panelContours(panel)) {
   if(panel?._identitySource==='source-layout-frame')return contours;
   if(!contours||typeof PanelCropRepair==='undefined')return contours;
   const owners=this.currentPanels;
   if(!this._cropRepairCache||this._cropRepairOwners!==owners){this._cropRepairCache=new WeakMap();this._cropRepairOwners=owners;}
   if(this._cropRepairCache.has(panel))return this._cropRepairCache.get(panel)?.contours||contours;
   const proof=panel._structuralGridProof||panel._matteCellProof||panel._rimFrameProof||panel._curvedRimProof||panel._compositeFrameProof;
   const w=proof?.analysisWidth,h=proof?.analysisHeight;
   const foreign=(owners||[]).filter(p=>p!==panel&&p.x<panel.x+panel.w&&p.x+p.w>panel.x&&p.y<panel.y+panel.h&&p.y+p.h>panel.y).map(p=>{
     const rings=this.panelContours(p);if(rings)return rings;
     const polygon=this.panelPolygon(p);if(polygon)return [polygon];
     return [[{x:p.x,y:p.y},{x:p.x+p.w,y:p.y},{x:p.x+p.w,y:p.y+p.h},{x:p.x,y:p.y+p.h}]];
   });
   let rgba=null;
   const img=this.getPanelImageContext()?.img;
   if(img&&Number.isInteger(w)&&Number.isInteger(h)&&w>=80&&h>=80&&w<=900&&h<=900){
     const cached=this._cropRepairRaster;
     if(cached?.img===img&&cached.w===w&&cached.h===h)rgba=cached.rgba;
     else try{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0,w,h);rgba=g.getImageData(0,0,w,h).data;this._cropRepairRaster={img,w,h,rgba};}catch(_){/* Geometry-only repair remains available. */}
   }
   let repair=PanelCropRepair.repair(contours,w,h,foreign,rgba);
   if(typeof PanelMatteTailSpeech!=='undefined')repair={...repair,contours:PanelMatteTailSpeech.repairDisplay(this,panel,repair?.contours||contours)};
   this._cropRepairCache.set(panel,repair);
   return repair?.contours||contours;
 },

 pointInContours(rings,x,y) {
   let inside=false;for(const ring of rings)if(this.pointInPolygon(ring,x,y))inside=!inside;
   return inside;
 },

 panelPolygon(panel) {
   const outline=typeof PanelGeometryOrthogonal!=='undefined'?PanelGeometryOrthogonal._provenOutline(panel):null;
   if(['bleed-strip-frame','rim-frame','terraced-frame','local-island-frame','matte-neighbor-frame','bordered-inset-frame','sloping-edge-frame','corner-rim-frame','terminal-rim-frame'].includes(panel?._identitySource))return outline;
   if(outline)return outline;
   return Array.isArray(panel?._quad)&&panel._quad.length===4?panel._quad:null;
 },

 pointInPolygon(q,x,y) {
   let inside=false;
   for(let i=0,j=q.length-1;i<q.length;j=i++){
     const a=q[i],b=q[j],cross=(b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x);
     if(Math.abs(cross)<1e-10&&x>=Math.min(a.x,b.x)&&x<=Math.max(a.x,b.x)&&y>=Math.min(a.y,b.y)&&y<=Math.max(a.y,b.y))return true;
     if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
   }return inside;
 },

 findPanelAt(relX, relY) {
   if (!this.panelZoomEnabled) return null;
   for (const p of this.currentPanels) {
     if (this.terminalSourceRoute(p)) continue; // final-miss admission only
     if (relX >= p.x && relX <= p.x + p.w && relY >= p.y && relY <= p.y + p.h) {
       const contours=this.panelContours(p);
       if(['source-layout-frame','composite-frame','rim-frame','inset-neighbor-frame','curved-rim-frame','matte-cell-frame'].includes(p._identitySource)&&!contours)continue;
       if(contours&&!this.pointInContours(this.displayPanelContours(p,contours),relX,relY))continue;
       const polygon=this.panelPolygon(p);
       if(['abutment-frame','bleed-strip-frame','terraced-frame','local-island-frame','matte-neighbor-frame','bordered-inset-frame','sloping-edge-frame','corner-rim-frame','terminal-rim-frame'].includes(p._identitySource)&&!polygon)continue;
       if(polygon&&!this.pointInPolygon(polygon,relX,relY))continue;
       return p;
     }
   }
   return null;
 },

 togglePanelZoom() {
   this.panelZoomEnabled = !this.panelZoomEnabled;
   localStorage.setItem(PANEL_ZOOM_KEY, this.panelZoomEnabled ? "1" : "0");
   if (this.panelZoomEnabled) this.preparePanelMaps();
 },
 updatePanelToggleUI() {
   if (this.els.panelToggle) {
     this.els.panelToggle.classList.toggle("active", this.panelZoomEnabled);
   }
 },

 toggleBubbleZoom() {
   this.bubbleZoomEnabled = !this.bubbleZoomEnabled;
   localStorage.setItem(BUBBLE_ZOOM_KEY, this.bubbleZoomEnabled ? "1" : "0");
   this.updateBubbleToggleUI();
 },
 updateBubbleToggleUI() {
   if (this.els.bubbleToggle) {
     this.els.bubbleToggle.classList.toggle("active", this.bubbleAltZoomEnabled);
   }
 },

 toggleBubbleAltZoom() {
   this.bubbleAltZoomEnabled = !this.bubbleAltZoomEnabled;
   localStorage.setItem(BUBBLE_ALT_ZOOM_KEY, this.bubbleAltZoomEnabled ? "1" : "0");
   this.updateBubbleToggleUI();
 },

 removePanelOverlay(animate = false) {
   PanelTapRequest.cancel(this);
   this._bubbleRequestToken++;
   this.panelOverlayToken++;
   const overlay = this.els.panelOverlay;
   overlay?._sourceViewportCleanup?.();
   if (!overlay) {
     this.panelFocusMeta = null;
     this.panelOverlayActive = false;
     if (this.focusMode === "panel") this.focusMode = null;
     return;
   }
   if (animate) {
     if (overlay._panelZoomOutAnimation) {
       try { overlay._panelZoomOutAnimation.cancel(); } catch (_) {}
       overlay._panelZoomOutAnimation = null;
     }

     if (overlay._panelZoomInAnimation) {
       try { overlay._panelZoomInAnimation.cancel(); } catch (_) {}
       overlay._panelZoomInAnimation = null;
     }

     const reverseDuration = 680;
     const focusedTransform = overlay.style.transform ||
       `translate3d(var(--panel-dx), var(--panel-dy), 0) scale(var(--panel-scale))`;

     this.debugLog(`panel-focus: zoom-out START duration=${reverseDuration}ms`);

     const reverse = overlay.animate(
       [
         {
           transform: focusedTransform,
           opacity: 1,
           boxShadow: "0 18px 44px rgba(0,0,0,.58)"
         },
         {
           transform: "translate3d(0,0,0) scale(1)",
           opacity: 1,
           boxShadow: "0 5px 16px rgba(0,0,0,.22)"
         }
       ],
       {
         duration: reverseDuration,
         easing: "cubic-bezier(0.22,0.78,0.24,1)",
         fill: "forwards"
       }
     );

     overlay._panelZoomOutAnimation = reverse;

     reverse.onfinish = () => {
       if (!overlay.parentNode) return;
       overlay.style.transform = "translate3d(0,0,0) scale(1)";
       overlay.style.opacity = "1";
       overlay.style.boxShadow = "0 5px 16px rgba(0,0,0,.22)";
       overlay._panelZoomOutAnimation = null;
       overlay.remove();
       this.debugLog("panel-focus: zoom-out COMPLETE");
       this.debugLog("panel-focus: overlay REMOVED");
     };

     reverse.oncancel = () => {
       if (overlay._panelZoomOutAnimation === reverse) {
         overlay._panelZoomOutAnimation = null;
       }
       this.debugLog("panel-focus: zoom-out CANCELLED");
     };
   } else if (overlay.parentNode) {
     overlay.remove();
   }
   this.els.panelOverlay = null;
   this.panelOverlayActive = false;
   if (this.focusMode === "panel") this.focusMode = null;
 },

 removeBubbleOverlay(animate = false) {
   this._bubbleRequestToken++;
   const overlay = this.els.bubbleOverlay;
   if (overlay && animate) {
     overlay.classList.remove("active");
     overlay.classList.add("closing");
     setTimeout(() => {
       if (overlay.parentNode) overlay.remove();
     }, 260);
     this.els.bubbleOverlay = null;
     this.bubbleOverlayActive = false;
     this.focusMode = null;
     this.setFocusDim(false, true);
     return;
   }
   if (overlay) overlay.remove();
   this.els.bubbleOverlay = null;
   this.bubbleOverlayActive = false;
   if (this.focusMode === "bubble") this.focusMode = null;
 },

 openHelpDrawer() {
   this.els.helpDrawer.classList.add("open");
   this.showChrome(true);
 },
 closeHelpDrawer() {
   this.els.helpDrawer.classList.remove("open");
   this.showChrome();
 },

 debugMode: false,
 debugLines: [],
 bindDebugToggle() {
   let taps = 0;
   let resetTimer = null;
   this.els.title.addEventListener("click", () => {
     taps++;
     clearTimeout(resetTimer);
     resetTimer = setTimeout(() => { taps = 0; }, 1500);
     if (taps >= 5) {
       taps = 0;
       this.debugMode = !this.debugMode;
       this.els.debugPanel.style.display = this.debugMode ? "block" : "none";
       this.debugLines = [];
       this.debugLog(this.debugMode ? "— debug on —" : "— debug off —");
       if (this.debugMode) {
         this.debugLog(`panelZoomEnabled=${this.panelZoomEnabled} bubbleZoomEnabled=${this.bubbleZoomEnabled} bubbleAltZoomEnabled=${this.bubbleAltZoomEnabled}`);
         if (this.comic) this.loadPanelsForCurrentPage();
       }
     }
   });
 },
 debugLog(msg) {
   if (!this.debugMode) return;
   const t = new Date().toISOString().slice(11, 23);
   this.debugLines.push(`${t} ${msg}`);
   if (this.debugLines.length > 40) this.debugLines.shift();
   this.els.debugPanel.textContent = this.debugLines.join("\n");
   this.els.debugPanel.scrollTop = this.els.debugPanel.scrollHeight;
 },

 applyModeClass() {
   this.els.viewport.className = "page-viewport";
   this.els.stage.classList.toggle("mode-two-page", this.mode === "two-page");
   this.els.stage.classList.toggle("mode-scroll", this.mode === "scroll" || this.mode === "webcomic");
   this.els.stage.classList.toggle("mode-manga", this.mode === "manga");
 },

 updateModePills() {
   document.querySelectorAll(".reader-modes .mode-pill").forEach((btn) => {
     btn.classList.toggle("active", btn.dataset.mode === this.mode);
   });
 },

 updateThemeSwatches() {
   document.querySelectorAll(".theme-swatch").forEach((btn) => {
     btn.classList.toggle("active", btn.dataset.theme === this.theme);
   });
 },
 syncIndexFromVisiblePage() {
   if (!(this.mode === "scroll" || this.mode === "manga" || this.mode === "webcomic")) {
     return this.index;
   }

   const stage = this.els.stage;
   if (!stage) return this.index;

   const stageRect = stage.getBoundingClientRect();
   const horizontal = this.mode === "scroll" || this.mode === "manga";
   const pages = Array.from(stage.querySelectorAll(".scroll-page"));
   if (!pages.length) return this.index;

   const start = horizontal ? stageRect.left : stageRect.top;
   const end = horizontal ? stageRect.right : stageRect.bottom;
   const viewportSpan = Math.max(1, end - start);

   let bestIndex = this.index;
   let bestScore = -1;

   for (const page of pages) {
     const i = Number(page.dataset.index);
     if (!Number.isInteger(i)) continue;

     const rect = page.getBoundingClientRect();
     const pageStart = horizontal ? rect.left : rect.top;
     const pageEnd = horizontal ? rect.right : rect.bottom;
     const visible = Math.max(
       0,
       Math.min(end, pageEnd) - Math.max(start, pageStart)
     );
     if (visible <= 0) continue;

     // Prefer the page occupying the greatest share of the viewport. A small
     // tie-break toward the viewport center prevents a barely-visible page at
     // an edge from stealing the current index.
     const pageSpan = Math.max(1, pageEnd - pageStart);
     const visibleRatio = Math.min(1, visible / pageSpan);
     const pageCenter = (pageStart + pageEnd) / 2;
     const viewportCenter = (start + end) / 2;
     const centerDistance = Math.abs(pageCenter - viewportCenter) / viewportSpan;
     const score = visibleRatio * 100 - centerDistance;

     if (score > bestScore) {
       bestScore = score;
       bestIndex = i;
     }
   }

   if (bestIndex !== this.index) {
     this.debugLog(`visible-page sync: ${this.index + 1} -> ${bestIndex + 1}`);
     this.index = bestIndex;
     this.updateSliderLabel();
     this.updateBookmarkFlag();
   }

   return this.index;
 },

 async waitForViewportRecovery(previousWidth = 0, previousHeight = 0) {
   const stage = this.els.stage;
   const viewport = window.visualViewport;

   const initialWidth = stage?.clientWidth || 0;
   const initialHeight = stage?.clientHeight || 0;
   const changed = (w, h) =>
     (w > 0 && h > 0) &&
     (Math.abs(w - previousWidth) > 1 || Math.abs(h - previousHeight) > 1 ||
      Math.abs(w - initialWidth) > 1 || Math.abs(h - initialHeight) > 1);

   await new Promise(resolve => {
     let settledFrames = 0;
     let lastW = stage?.clientWidth || 0;
     let lastH = stage?.clientHeight || 0;
     let finished = false;

     const finish = () => {
       if (finished) return;
       finished = true;
       window.removeEventListener("resize", onResize);
       viewport?.removeEventListener("resize", onResize);
       resolve();
     };

     const onResize = () => {
       settledFrames = 0;
     };

     window.addEventListener("resize", onResize, { passive: true });
     viewport?.addEventListener("resize", onResize, { passive: true });

     const tick = () => {
       const w = stage?.clientWidth || 0;
       const h = stage?.clientHeight || 0;
       const stable = w === lastW && h === lastH && w > 0 && h > 0;
       if (stable) settledFrames++;
       else settledFrames = 0;
       lastW = w;
       lastH = h;

       // Two stable frames is enough once the browser has reported a valid
       // non-zero viewport. Hard timeout prevents a device/browser quirk
       // from blocking mode changes indefinitely.
       if (settledFrames >= 2 && changed(w, h)) return finish();
       requestAnimationFrame(tick);
     };

     requestAnimationFrame(tick);
     setTimeout(finish, 900);
   });

   // One final frame lets layout/style recalculation catch up after the
   // resize/orientation event before the new mode measures the stage.
   await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
 },


 isLandscapeViewport() {
   return window.matchMedia?.("(orientation: landscape)")?.matches ??
     (window.innerWidth > window.innerHeight);
 },

 updateTwoPageFullscreenButton() {
   const btn = this.els.twoPageExitFullscreen;
   if (!btn) return;
   const visible = this.mode === "two-page" &&
     (!!document.fullscreenElement || this._nativeFullscreen) &&
     this.isLandscapeViewport();
   btn.hidden = !visible;
   btn.classList.toggle("is-visible", visible);
 },

 handleTwoPageFullscreenChange() {
   // If the browser/system exits fullscreen while Two Page remains active,
   // release our orientation lock too and simply continue in Two Page portrait.
   if (this.mode === "two-page" && !document.fullscreenElement &&
       this._twoPageEnteredFullscreen) {
     if (this._twoPageOrientationLocked && screen.orientation?.unlock) {
       try { screen.orientation.unlock(); } catch (_) {}
     }
     this._twoPageOrientationLocked = false;
     this._twoPageEnteredFullscreen = false;
   }
   this.updateTwoPageFullscreenButton();
 },

 async enterTwoPageFullscreenLandscape() {
   if (window.NthShelfNative?.setImmersive) {
     this._nativeFullscreen = true;
     await window.NthShelfNative.setImmersive(true);
     await new Promise(resolve => setTimeout(resolve, 300));
     this.updateTwoPageFullscreenButton();
     return;
   }
   // Request fullscreen immediately from the mode-button gesture. This is
   // more reliable on mobile browsers than waiting for orientation locking.
   if (!document.fullscreenElement && this.els.view?.requestFullscreen) {
     try {
       await this.els.view.requestFullscreen({ navigationUI: "hide" });
       this._twoPageEnteredFullscreen = true;
       this.debugLog("two-page: entered fullscreen");
     } catch (err) {
       this.debugLog(`two-page: fullscreen unavailable: ${err?.message || err}`);
     }
   }

   let locked = false;
   if (screen.orientation?.lock) {
     try {
       await screen.orientation.lock("landscape-primary");
       locked = true;
       this.debugLog("two-page: landscape-primary orientation locked");
     } catch (err) {
       try {
         await screen.orientation.lock("landscape");
         locked = true;
         this.debugLog("two-page: landscape orientation locked");
       } catch (err2) {
         this.debugLog("two-page: orientation lock unavailable");
       }
     }
   }
   this._twoPageOrientationLocked = locked;

   if (locked || document.fullscreenElement) {
     await new Promise(resolve => requestAnimationFrame(() =>
       requestAnimationFrame(resolve)));
   }
   this.updateTwoPageFullscreenButton();
 },

 async exitTwoPageFullscreen() {
   window.NthShelfNative?.setImmersive(false);
   this._nativeFullscreen = false;
   if (this._twoPageOrientationLocked && screen.orientation?.unlock) {
     try { screen.orientation.unlock(); } catch (_) {}
   }
   this._twoPageOrientationLocked = false;

   if (document.fullscreenElement && document.exitFullscreen) {
     try { await document.exitFullscreen(); } catch (_) {}
   }
   this._twoPageEnteredFullscreen = false;
   this.updateTwoPageFullscreenButton();

   // Re-measure the existing Two Page layout after the viewport returns.
   await new Promise(resolve => requestAnimationFrame(() =>
     requestAnimationFrame(resolve)));
   if (this.mode === "two-page") {
     await this.renderTwoPage();
     this.updateSliderLabel();
   }
 },

  _isAutoScrollInteractiveTarget(target) {
    if (!target) return false;
    return !!target.closest("input, button, select, option, a, label");
  },

  startAutoScrollPanelDrag(event) {
    const panel = this.els.autoScrollPanel;
    if (!panel || event.pointerType === "mouse" && event.button !== 0) return;
    if (this._isAutoScrollInteractiveTarget(event.target)) return;

    const rect = panel.getBoundingClientRect();
    this._autoScrollDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      moved: false
    };

    panel.setPointerCapture?.(event.pointerId);
    panel.style.transform = "none";
    panel.classList.add("is-dragging");
    this.keepAutoScrollControlsVisible();
    event.preventDefault();
  },

  moveAutoScrollPanelDrag(event) {
    const drag = this._autoScrollDrag;
    const panel = this.els.autoScrollPanel;
    if (!drag || !panel || event.pointerId !== drag.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 3) drag.moved = true;

    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const rect = panel.getBoundingClientRect();

    const maxLeft = Math.max(0, vw - rect.width);
    const maxTop = Math.max(0, vh - rect.height);

    const left = Math.max(0, Math.min(maxLeft, drag.startLeft + dx));
    const top = Math.max(0, Math.min(maxTop, drag.startTop + dy));

    panel.style.left = `${left}px`;
    panel.style.right = "auto";
    panel.style.top = `${top}px`;
    panel.style.transform = "none";
    panel.style.bottom = "auto";
    event.preventDefault();
  },

  endAutoScrollPanelDrag(event) {
    const drag = this._autoScrollDrag;
    const panel = this.els.autoScrollPanel;
    if (!drag || !panel || event.pointerId !== drag.pointerId) return;

    panel.releasePointerCapture?.(event.pointerId);
    panel.classList.remove("is-dragging");

    const wasMoved = drag.moved;
    this._autoScrollDrag = null;

    if (wasMoved) {
      const rect = panel.getBoundingClientRect();
      try {
        localStorage.setItem("nthShelfAutoScrollPanelPosition",
          JSON.stringify({ left: rect.left, top: rect.top }));
      } catch (_) {}
    }

    this.revealAutoScrollControls();
  },

  restoreAutoScrollPanelPosition() {
    const panel = this.els.autoScrollPanel;
    if (!panel) return;

    try {
      const raw = localStorage.getItem("nthShelfAutoScrollPanelPosition");
      if (!raw) return;
      const pos = JSON.parse(raw);
      if (!Number.isFinite(pos.left) || !Number.isFinite(pos.top)) return;

      const rect = panel.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      const left = Math.max(0, Math.min(Math.max(0, vw - rect.width), pos.left));
      const top = Math.max(0, Math.min(Math.max(0, vh - rect.height), pos.top));

      panel.style.left = `${left}px`;
      panel.style.right = "auto";
      panel.style.top = `${top}px`;
      panel.style.bottom = "auto";
      panel.style.transform = "none";
    } catch (_) {}
  },

  revealAutoScrollControls() {
    const panel = this.els.autoScrollPanel;
    if (!panel) return;

    panel.classList.add("is-visible");

    if (this._autoScrollControlHideTimer) {
      clearTimeout(this._autoScrollControlHideTimer);
    }

    if (this._autoScrollEnabled && !this._autoScrollPaused) {
      this._autoScrollControlHideTimer = setTimeout(() => {
        panel.classList.remove("is-visible");
        this._autoScrollControlHideTimer = null;
      }, 900);
    }
  },

  keepAutoScrollControlsVisible() {
    const panel = this.els.autoScrollPanel;
    if (!panel) return;

    if (this._autoScrollControlHideTimer) {
      clearTimeout(this._autoScrollControlHideTimer);
      this._autoScrollControlHideTimer = null;
    }
    panel.classList.add("is-visible");
  },

  updateAutoScrollControl() {
    const btn = this.els.autoScrollToggle;
    const panel = this.els.autoScrollPanel;
    const play = this.els.autoScrollPlay;
    if (!btn) return;

    const allowed =
      this.mode === "scroll" ||
      this.mode === "manga" ||
      this.mode === "webcomic";

    const active = allowed && this._autoScrollEnabled;

    btn.hidden = !allowed;
    btn.classList.toggle("active", active);
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));

    if (panel) {
      panel.hidden = !active;
      if (!active) {
        panel.classList.remove("is-visible");
        if (this._autoScrollControlHideTimer) {
          clearTimeout(this._autoScrollControlHideTimer);
          this._autoScrollControlHideTimer = null;
        }
      } else {
        this.revealAutoScrollControls();
      }
    }

    if (play) {
      const paused = active && this._autoScrollPaused;
      play.classList.toggle("is-paused", paused);
      play.setAttribute("aria-pressed", String(paused));
      play.setAttribute("aria-label", paused ? "Play Auto Scroll" : "Pause Auto Scroll");
      play.title = paused ? "Play Auto Scroll" : "Pause Auto Scroll";
      play.innerHTML = `<span aria-hidden="true">${paused ? "▶" : "Ⅱ"}</span>`;
    }
  },

  stopAutoScroll() {
    if (this._autoScrollAnimation) {
      cancelAnimationFrame(this._autoScrollAnimation);
    }
    this._autoScrollAnimation = null;
    this._autoScrollLastTime = 0;
    this._autoScrollPosition = null;
    this._autoScrollObservedPosition = null;
    this._autoScrollEnabled = false;
    this._autoScrollPaused = false;
    this.updateAutoScrollControl();
  },

  startAutoScroll() {
    const allowed =
      this.mode === "scroll" ||
      this.mode === "manga" ||
      this.mode === "webcomic";

    const stage = this.els.stage;
    if (!allowed || !stage || this._autoScrollAnimation) return;

    this._autoScrollEnabled = true;
    this._autoScrollPaused = false;
    this._autoScrollLastTime = 0;
    this._autoScrollPosition = null;
    this._autoScrollObservedPosition = null;
    this.updateAutoScrollControl();

    const tick = (now) => {
      if (!this._autoScrollEnabled || this._autoScrollPaused) {
        this._autoScrollAnimation = null;
        this._autoScrollLastTime = 0;
        this._autoScrollPosition = null;
        this._autoScrollObservedPosition = null;
        this.updateAutoScrollControl();
        return;
      }

      const mode = this.mode;
      if (mode !== "scroll" && mode !== "manga" && mode !== "webcomic") {
        this.stopAutoScroll();
        return;
      }

      if (!this._autoScrollLastTime) this._autoScrollLastTime = now;
      const dt = Math.min(now - this._autoScrollLastTime, 50);
      this._autoScrollLastTime = now;

      const speed = Number(this._autoScrollSpeed || 0);
      const distance = speed * dt / 1000;

      const axis = mode === "webcomic" ? "scrollTop" : "scrollLeft";
      const extent = mode === "webcomic"
        ? Math.max(0, stage.scrollHeight - stage.clientHeight)
        : Math.max(0, stage.scrollWidth - stage.clientWidth);
      const reverse = mode === "manga";
      const min = reverse ? -extent : 0;
      const max = reverse ? 0 : extent;
      const observed = stage[axis];
      // Keep the exact target separately: a WebView may round scroll offsets.
      // Rebase after a manual scroll (or layout clamp), not after our own rounding.
      if (this._autoScrollPosition === null || observed !== this._autoScrollObservedPosition) {
        this._autoScrollPosition = observed;
      }
      this._autoScrollPosition = Math.max(min, Math.min(max,
        this._autoScrollPosition + (reverse ? -distance : distance)));
      if (distance !== 0) stage[axis] = this._autoScrollPosition;
      this._autoScrollObservedPosition = stage[axis];

      if (speed > 0 && (reverse ? this._autoScrollPosition <= min : this._autoScrollPosition >= max)) {
        this.stopAutoScroll();
        return;
      }

      this._autoScrollAnimation = requestAnimationFrame(tick);
    };

    this._autoScrollAnimation = requestAnimationFrame(tick);
  },

  pauseAutoScroll() {
    if (!this._autoScrollEnabled || this._autoScrollPaused) return;
    if (this._autoScrollAnimation) cancelAnimationFrame(this._autoScrollAnimation);
    this._autoScrollAnimation = null;
    this._autoScrollLastTime = 0;
    this._autoScrollPosition = null;
    this._autoScrollObservedPosition = null;
    this._autoScrollPaused = true;
    this.revealAutoScrollControls();
    this.updateAutoScrollControl();
  },

  resumeAutoScroll() {
    if (!this._autoScrollEnabled || !this._autoScrollPaused) return;
    this._autoScrollPaused = false;
    this._autoScrollLastTime = 0;
    this._autoScrollPosition = null;
    this._autoScrollObservedPosition = null;
    this.updateAutoScrollControl();
    this.startAutoScroll();
  },

  toggleAutoScrollPause() {
    if (!this._autoScrollEnabled) return;
    if (this._autoScrollPaused) this.resumeAutoScroll();
    else this.pauseAutoScroll();
  },

  setAutoScrollSpeed(value) {
    const speed = Number(value);
    if (!Number.isFinite(speed)) return;
    const multiplier = Math.round(Math.max(0, Math.min(2, speed)) * 100) / 100;
    this._autoScrollSpeed = multiplier * 38;
    const label = multiplier.toFixed(2) + "×";
    if (this.els.autoScrollSpeed) {
      this.els.autoScrollSpeed.value = multiplier.toFixed(2);
      this.els.autoScrollSpeed.setAttribute("aria-valuetext", label + (multiplier === 0 ? " (stopped)" : " speed"));
    }
    if (this.els.autoScrollValue) this.els.autoScrollValue.textContent = label;
    if (this.els.autoScrollSlower) this.els.autoScrollSlower.disabled = multiplier === 0;
    if (this.els.autoScrollFaster) this.els.autoScrollFaster.disabled = multiplier === 2;
  },

  toggleAutoScroll() {
    if (this._autoScrollEnabled) this.stopAutoScroll();
    else this.startAutoScroll();
  },

async setMode(mode) {
   PanelTapRequest.cancel(this);

  this.stopAutoScroll();
   if (mode === this.mode) return;
   this.debugLog(`setMode: ${this.mode} -> ${mode}`);

   const wasContinuous = this.mode === "scroll" || this.mode === "manga" || this.mode === "webcomic";
   const enteringTwoPage = mode === "two-page" && this.mode !== "two-page";
   const leavingTwoPage = this.mode === "two-page" && mode !== "two-page";

   // Two Page owns the shared viewport with inline layout styles. Clear those
   // styles before a continuous mode gets a chance to measure/rebuild it.
   // The mode-specific CSS will then provide the correct display/size/overflow.
   if (leavingTwoPage) {
     window.NthShelfNative?.setImmersive(false);
     this._nativeFullscreen = false;
     if (this._twoPageOrientationLocked && screen.orientation?.unlock) {
       try { screen.orientation.unlock(); } catch (_) {}
     }
     this._twoPageOrientationLocked = false;
     if (this._twoPageEnteredFullscreen && document.fullscreenElement && document.exitFullscreen) {
       try { await document.exitFullscreen(); } catch (_) {}
     }
     this._twoPageEnteredFullscreen = false;
     this.updateTwoPageFullscreenButton();

     this._continuousHandoffIndex = this.index;
     this._continuousHandoffPending = true;

     this.els.stage.style.overflow = "";
     this.els.viewport.style.display = "";
     this.els.viewport.style.width = "";
     this.els.viewport.style.height = "";
     this.els.viewport.style.transform = "";
     this.els.viewport.style.overflow = "";
     this.els.viewport.style.flexDirection = "";
     this.els.viewport.style.alignItems = "";
     this.els.viewport.style.justifyContent = "";
     this.els.viewport.style.gap = "";
   }

   // The IntersectionObserver is intentionally only a convenience for keeping
   // the slider current. The actual page visible at the instant of a mode
   // switch is the authoritative source of truth.
   if (wasContinuous) {
     this.syncIndexFromVisiblePage();
   }

   if (this._scrollObserver) { this._scrollObserver.disconnect(); this._scrollObserver = null; }

   if (this.mode === "single" && mode !== "single" && this.turnPageMode) {
     await this.turnPageMode.destroy();
     // Turn.js hides its shared host on destroy; other modes need it visible.
     this.els.viewport.style.display = "";
   }

   this.mode = mode;
   this.comic.readMode = mode;
   LongboxDB.updateComic(this.comic.id, { readMode: mode });
   this.applyModeClass();
   this.updateModePills();
   this.updateAutoScrollControl();

   if (enteringTwoPage) {
     await this.enterTwoPageFullscreenLandscape();
   }

   await this.render();
   this.showChrome();
 },

 setTheme(theme) {
   this.theme = theme;
   this.comic.theme = theme;
   LongboxDB.updateComic(this.comic.id, { theme });
   this.applyTheme();
   this.updateThemeSwatches();
 },

 applyTheme() {
   this.els.view.classList.remove("theme-sepia", "theme-light");
   if (this.theme === "sepia") this.els.view.classList.add("theme-sepia");
   if (this.theme === "light") this.els.view.classList.add("theme-light");
 },

 updateSliderLabel() {
   this.els.slider.value = this.index;
   this.els.sliderLabel.textContent = `${this.index + 1} / ${this.comic.pageCount}`;
 },

 updateBookmarkFlag() {
   const marked = (this.comic.bookmarks || []).includes(this.index);
   this.els.bookmarkFlag.style.display = marked ? "block" : "none";
 },

 toggleBookmark() {
   const bookmarks = this.comic.bookmarks || (this.comic.bookmarks = []);
   const pos = bookmarks.indexOf(this.index);
   if (pos >= 0) bookmarks.splice(pos, 1);
   else bookmarks.push(this.index);
   LongboxDB.updateComic(this.comic.id, { bookmarks });
   this.updateBookmarkFlag();
 },

 goTo(i, opts = {}) {
   PanelTapRequest.cancel(this);
   i = Math.max(0, Math.min(this.comic.pageCount - 1, i));
   if (i === this.index && !opts.fromSlider) return;
   this.clearPanelFocusForNavigation();
   if (this.mode === "single" && this.useTurnJSPageMode && this.turnPageMode?.book) {
     this.turnPageMode.goTo(i);
     return;
   }

   this.index = i;
   if (this.mode === "scroll" || this.mode === "webcomic" || this.mode === "manga") {
     const target = this.els.stage.querySelector(`.scroll-page[data-index="${i}"]`);
     if (target) target.scrollIntoView({ block: "start", behavior: opts.fromSlider ? "auto" : "smooth" });
     this.updateSliderLabel();
     this.updateBookmarkFlag();
     this.saveProgress();
   } else if (this.mode === "two-page") {
     this.render();
   } else {
     this.render();
   }
 },
  clearPanelFocusForNavigation() {
    PanelTapRequest.cancel(this);
    if (this.focusMode === "panel" || this.panelOverlayActive) {
      this.resetZoom({ animate: false });
    }
  },


 next() {


   this._deferredPanelTap = null;


   this.clearPanelFocusForNavigation();
   this.showChrome();
   if (this.mode === "single" && this.useTurnJSPageMode && this.turnPageMode?.book && this.scale <= 1.02) {
     this.turnPageMode.next();
     return;
   }

   if (this.mode === "single" && this.scale <= 1.02 && this.nativePageTurn) {
     this.nativePageTurn.turn("next").then(handled => {
       if (!handled && !this.nativePageTurn.running) this.goTo(this.index + 1);
     });
     return;
   }
   const step = this.mode === "two-page" ? 2 : 1;
   this.goTo(this.index + step);
 },

 prev() {

   this._deferredPanelTap = null;

   this.clearPanelFocusForNavigation();
   this.showChrome();
   if (this.mode === "single" && this.useTurnJSPageMode && this.turnPageMode?.book && this.scale <= 1.02) {
     this.turnPageMode.prev();
     return;
   }

   if (this.mode === "single" && this.scale <= 1.02 && this.nativePageTurn) {
     this.nativePageTurn.turn("prev").then(handled => {
       if (!handled && !this.nativePageTurn.running) this.goTo(this.index - 1);
     });
     return;
   }
   const step = this.mode === "two-page" ? 2 : 1;
   this.goTo(this.index - step);
 },

 saveProgress() {
   if (!this.comic) return;
   LongboxDB.updateComic(this.comic.id, { lastPage: this.index });
 },

 throttledSaveProgress() {
   clearTimeout(this._saveTimer);
   this._saveTimer = setTimeout(() => this.saveProgress(), 400);
 },

 showChrome(persist) {
   this.debugLog(`showChrome(persist=${!!persist})`);
   this.chromeVisible = true;
   this.els.chrome.classList.add("visible");
   if (this._autoScrollEnabled) this.keepAutoScrollControlsVisible();
   clearTimeout(this.chromeTimer);
   if (!persist) {
     const delay = this.mode === "single" ? 5000 : 1000;
     this.chromeTimer = setTimeout(() => this.hideChrome(), delay);
   }
 },

 hideChrome() {
   this.debugLog("hideChrome()");
   clearTimeout(this.chromeTimer);
   this.chromeVisible = false;
   this.els.chrome.classList.remove("visible");
   if (this._autoScrollEnabled && !this._autoScrollDrag) {
     this.els.autoScrollPanel?.classList.remove("is-visible");
     if (this._autoScrollControlHideTimer) {
       clearTimeout(this._autoScrollControlHideTimer);
       this._autoScrollControlHideTimer = null;
     }
   }
 },

 toggleChrome() {
   if (this.chromeVisible) this.hideChrome();
   else this.showChrome();
 },

 resetZoom(opts = {}) {
   const animate = opts.animate !== false;
   this.panelFocusMeta = null;
   this.removePanelOverlay(animate);
   this.removeBubbleOverlay();
   this.focusMode = null;
   if (this.focusAnimationTimer) clearTimeout(this.focusAnimationTimer);
   this.focusAnimationTimer = null;
   this.setFocusDim(false, animate);
   if (animate) this.els.viewport.classList.add("reader-focus-transition");
   this.scale = 1; this.tx = 0; this.ty = 0;
   this.applyTransform();
   if (animate) {
     this.focusAnimationTimer = setTimeout(() => {
       this.els.viewport.classList.remove("reader-focus-transition");
       this.focusAnimationTimer = null;
     }, 360);
   } else {
     this.els.viewport.classList.remove("reader-focus-transition");
   }
 },

 setFocusDim(active, animate = true) {
   if (!this.els.stage) return;
   let dim = this.els.focusDim;
   if (!dim) {
     dim = document.createElement("div");
     dim.className = "reader-focus-dim";
     dim.setAttribute("aria-hidden", "true");
     this.els.stage.appendChild(dim);
     this.els.focusDim = dim;
   }

   // Continuous readers scroll the .reader-stage itself. An absolute dim
   // would stay at scrollTop 0 and disappear when the reader is down the
   // issue. Keep the dim fixed to the visible reader-stage rectangle in
   // Scroll/Manga/Webcomic. Page/Two Page retain their proven behavior.
   const continuous =
     this.mode === "scroll" ||
     this.mode === "manga" ||
     this.mode === "webcomic";

   if (active && continuous) {
     const rect = this.els.stage.getBoundingClientRect();
     dim.style.position = "fixed";
     dim.style.left = `${rect.left}px`;
     dim.style.top = `${rect.top}px`;
     dim.style.width = `${rect.width}px`;
     dim.style.height = `${rect.height}px`;
     // Reader chrome lives above the stage at z-index 5. The bubble uses
     // z-index 120, so the dim sits between content and chrome.
     dim.style.zIndex = "4";
   } else {
     dim.style.position = "";
     dim.style.left = "";
     dim.style.top = "";
     dim.style.width = "";
     dim.style.height = "";
     dim.style.zIndex = "";
   }

   if (!animate) dim.classList.add("no-transition");
   else dim.classList.remove("no-transition");
   dim.classList.toggle("active", active);
 },

 applyTransform() {
   this.els.viewport.style.transform = `translate(${this.tx}px, ${this.ty}px) scale(${this.scale})`;
 },

 constrainPan() {
   // Utility bounds computation for scale translations
   if (this.scale <= 1) {
     this.tx = 0;
     this.ty = 0;
     return;
   }
   const stageRect = this.els.stage.getBoundingClientRect();
   const maxTx = (stageRect.width * (this.scale - 1)) / 2;
   const maxTy = (stageRect.height * (this.scale - 1)) / 2;
   this.tx = clamp(this.tx, -maxTx, maxTx);
   this.ty = clamp(this.ty, -maxTy, maxTy);
 },

 bindNavigationSwipe() {
   const stage = this.els.stage;
   const surface = document.getElementById("reader-view");
   let swipe = null;
   surface.addEventListener("touchstart", e => {
     swipe = null;
     if (this.mode !== "single" || this.scale > 1.02 || this.focusMode || e.touches.length !== 1) return;
     const t = e.touches[0], r = stage.getBoundingClientRect();
     // Paper corners own diagonal folds; the remaining top/bottom edge reveals controls.
     if (this.turnPageMode?.cornerAt(t.clientX, t.clientY)) return;
     const edge = Math.min(160, r.height * 0.3);
     const side = t.clientY <= r.top + edge ? "top" : t.clientY >= r.bottom - edge ? "bottom" : null;
     if (side) swipe = {x:t.clientX, y:t.clientY, side, claimed:false};
   }, {capture:true, passive:true});
   surface.addEventListener("touchmove", e => {
     if (!swipe) return;
     if (e.touches.length !== 1 || this.scale > 1.02 || this.focusMode) {swipe=null;return;}
     const dx=e.touches[0].clientX-swipe.x, dy=e.touches[0].clientY-swipe.y;
     if (!swipe.claimed) {
       if (Math.abs(dx) >= 8 && Math.abs(dx) > Math.abs(dy)*1.5) {swipe=null;return;}
       const inward=swipe.side === "top" ? dy : -dy;
       if (inward < 24 || Math.abs(dy) < Math.abs(dx)*1.5) return;
       swipe.claimed=true;
       this.turnPageMode?.cancelGesture();
       stage.dispatchEvent(new Event("nth-navigation-swipe"));
       this.showChrome();
     }
     e.preventDefault();e.stopImmediatePropagation();
   }, {capture:true, passive:false});
   const finish=e=>{
     if (swipe?.claimed) {
       e.preventDefault();e.stopImmediatePropagation();
       this.showChrome();
     }
     swipe=null;
   };
   surface.addEventListener("touchend",finish,{capture:true,passive:false});
   surface.addEventListener("touchcancel",finish,{capture:true,passive:false});
 },

 bindZoomGestures() {
   const stage = this.els.stage;
   let gesture = null, suppress = false;
   const midpoint = t => ({x:(t[0].clientX+t[1].clientX)/2,y:(t[0].clientY+t[1].clientY)/2});
   const distance = t => Math.max(1, Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY));
   const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
   stage.addEventListener("touchstart", e => {
     if (!["single","two-page"].includes(this.mode) || this.focusMode) return;
     if (e.touches.length === 2) {
       stop(e);
       stage.dispatchEvent(new Event("nth-zoom-start"));
       this.turnPageMode?.cancelGesture();
       const rect = stage.getBoundingClientRect(), mid = midpoint(e.touches);
       gesture = {distance:distance(e.touches),scale:this.scale,tx:this.tx,ty:this.ty,
         mid,cx:rect.left+rect.width/2,cy:rect.top+rect.height/2};
       suppress = true;
     } else if (this.scale > 1.02 && e.touches.length === 1) {
       stop(e);
       stage.dispatchEvent(new Event("nth-zoom-start"));
       gesture = {pan:true,x:e.touches[0].clientX,y:e.touches[0].clientY,tx:this.tx,ty:this.ty};
       suppress = true;
     }
   }, {capture:true,passive:false});
   stage.addEventListener("touchmove", e => {
     if (!suppress) return;
     stop(e);
     if (!gesture) return;
     if (e.touches.length === 2 && !gesture.pan) {
       const mid=midpoint(e.touches), scale=clamp(gesture.scale*distance(e.touches)/gesture.distance,1,5);
       this.tx=mid.x-gesture.cx-(gesture.mid.x-gesture.cx-gesture.tx)*scale/gesture.scale;
       this.ty=mid.y-gesture.cy-(gesture.mid.y-gesture.cy-gesture.ty)*scale/gesture.scale;
       this.scale=scale;
     } else if(e.touches.length === 1 && gesture.pan) {
       this.tx=gesture.tx+e.touches[0].clientX-gesture.x;
       this.ty=gesture.ty+e.touches[0].clientY-gesture.y;
     }
     this.constrainPan();
     this.applyTransform();
   }, {capture:true,passive:false});
   const end = e => {
     if (!suppress) return;
     stop(e);
     if(e.touches.length === 1) {
       gesture={pan:true,x:e.touches[0].clientX,y:e.touches[0].clientY,tx:this.tx,ty:this.ty};
     } else if (!e.touches.length) {
       gesture=null; suppress=false;
       if(this.scale<1.03) this.resetZoom({animate:false});
     }
   };
   stage.addEventListener("touchend",end,{capture:true,passive:false});
   stage.addEventListener("touchcancel",end,{capture:true,passive:false});
 },

 bindGestures() {
   const stage = this.els.stage;
   let touches = [];
   let pinchStartDist = 0;
   let pinchStartScale = 1;
   let pinchStartMid = null;
   let pinchStartTx = 0;
   let pinchStartTy = 0;
   let wasPinching = false;
   let panStart = null;
   let continuousTapStart = null;
   let continuousHoldTimer = null;
   let continuousHoldFired = false;
   let dragMoved = false;
   let lastTapTime = 0;
   let lastTapPos = null;
   let pendingTapTimer = null;
   let holdTimer = null;
   let holdFired = false;
   let twoPageGestureStart = null;
   let twoPageGestureMoved = false;

   const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
   const mid = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
   const cancelPendingTouch = () => {
     PanelTapRequest.cancel(this);
     clearTimeout(holdTimer); clearTimeout(continuousHoldTimer); clearTimeout(pendingTapTimer);
     holdTimer=null; continuousHoldTimer=null; pendingTapTimer=null;
     panStart=null; continuousTapStart=null; twoPageGestureStart=null;
     lastTapTime=0; lastTapPos=null; dragMoved=true;
   };
   stage.addEventListener("nth-zoom-start", cancelPendingTouch);
   stage.addEventListener("nth-navigation-swipe", cancelPendingTouch);

   const getContinuousTargetAtPoint = (screenX, screenY) => {
     if (!(this.mode === "scroll" || this.mode === "webcomic" || this.mode === "manga" || this.mode === "two-page")) return null;
     const pages = Array.from(this.els.stage.querySelectorAll(".scroll-page, .two-page-page"));
     for (const page of pages) {
       const img = page.querySelector("img");
       if (!img) continue;
       const rect = img.getBoundingClientRect();
       if (rect.width < 2 || rect.height < 2) continue;
       if (screenX >= rect.left && screenX <= rect.right &&
           screenY >= rect.top && screenY <= rect.bottom) {
         const pageIndex = Number(page.dataset.index);
         if (!Number.isInteger(pageIndex)) continue;
         return { page, img, imgRect: rect, pageIndex };
       }
     }
     return null;
   };

   const triggerContinuousHold = async (screenX, screenY) => {
     continuousHoldFired = true;
     continuousTapStart = null;

     if (!this.bubbleZoomEnabled) return;
     if (this.bubbleOverlayActive) {
       this.removeBubbleOverlay(true);
       return;
     }

     const target = getContinuousTargetAtPoint(screenX, screenY);
     if (!target) return;

     const stageRect = this.els.stage.getBoundingClientRect();
     const relXImg = clamp((screenX - target.imgRect.left) / target.imgRect.width, 0, 1);
     const relYImg = clamp((screenY - target.imgRect.top) / target.imgRect.height, 0, 1);
     const comicId = this.comic?.id;
     const pageIndex = target.pageIndex;

     const url = await this.getPageUrl(pageIndex);
     if (!url) return;

     const logger = this.debugMode
       ? (msg) => this.debugLog(`[bubble-continuous] ${msg}`)
       : null;
     const bubble = await BubbleDetect.detect(url, relXImg, relYImg, logger);

     if (!this.comic || this.comic.id !== comicId) return;

     const fresh = getContinuousTargetAtPoint(screenX, screenY);
     const displayTarget = fresh && fresh.pageIndex === pageIndex ? fresh : target;

     if (bubble) {
       this.showBubbleOverlay(bubble, stageRect, displayTarget.imgRect, displayTarget.page);
     }
   };

   const handleContinuousDoubleTap = async (screenX, screenY) => {
     if (!this.bubbleAltZoomEnabled) return;
     if (this.bubbleOverlayActive) {
       this.removeBubbleOverlay(true);
       return;
     }

     const target = getContinuousTargetAtPoint(screenX, screenY);
     if (!target) return;

     const stageRect = this.els.stage.getBoundingClientRect();
     const relXImg = clamp((screenX - target.imgRect.left) / target.imgRect.width, 0, 1);
     const relYImg = clamp((screenY - target.imgRect.top) / target.imgRect.height, 0, 1);
     const comicId = this.comic?.id;
     const pageIndex = target.pageIndex;

     const url = await this.getPageUrl(pageIndex);
     if (!url) return;

     const logger = this.debugMode
       ? (msg) => this.debugLog(`[bubble-alt-continuous] ${msg}`)
       : null;
     const bubble = await BubbleDetect.extract(url, relXImg, relYImg, logger);

     if (!this.comic || this.comic.id !== comicId) return;

     const fresh = getContinuousTargetAtPoint(screenX, screenY);
     const displayTarget = fresh && fresh.pageIndex === pageIndex ? fresh : target;

     if (bubble) {
       this.showBubbleOverlay(bubble, stageRect, displayTarget.imgRect, displayTarget.page);
     }
   };

   const triggerHold = async (screenX, screenY) => {
     holdFired = true;
     dragMoved = true;
     panStart = null;

     if (!this.bubbleZoomEnabled || this.mode !== "single") return;

     if (this.scale > 1.02) {
       this.resetZoom();
       return;
     }
     if (!this.comic) return;

     const stageRect = this.els.stage.getBoundingClientRect();
     const img = this.els.viewport.querySelector("img");
     const imgRect = img ? img.getBoundingClientRect() : stageRect;
     const relXImg = clamp((screenX - imgRect.left) / imgRect.width, 0, 1);
     const relYImg = clamp((screenY - imgRect.top) / imgRect.height, 0, 1);

     const comicId = this.comic.id;
     const pageIndex = this.index;
     const url = await this.getPageUrl(pageIndex);
     if (!url) return;
     const logger = this.debugMode ? (msg) => this.debugLog(`[bubble] ${msg}`) : null;
     const bubble = await BubbleDetect.detect(url, relXImg, relYImg, logger);

     if (!this.comic || this.comic.id !== comicId || this.index !== pageIndex) return;

     if (bubble) {
       this.zoomToBubble(bubble, stageRect, imgRect);
     } else {
       this.zoomAtPoint(screenX, screenY, 2.4, stageRect);
     }
   };

   stage.addEventListener("touchstart", (e) => {
     PanelTapRequest.cancel(this);
     if (this.mode === "two-page") {
       if (e.touches.length === 1) {
         const t = e.touches[0];
         twoPageGestureStart = { x: t.clientX, y: t.clientY };
         twoPageGestureMoved = false;
         continuousHoldFired = false;
         clearTimeout(continuousHoldTimer);
         continuousHoldTimer = setTimeout(
           () => triggerContinuousHold(t.clientX, t.clientY),
           HOLD_MS
         );
       } else {
         twoPageGestureStart = null;
         twoPageGestureMoved = true;
         continuousHoldFired = false;
         clearTimeout(continuousHoldTimer);
         continuousHoldTimer = null;
       }
       return;
     }

     if (this.mode === "scroll" || this.mode === "webcomic" || this.mode === "manga") {
       if (e.touches.length === 1) {
         const t = e.touches[0];
         continuousTapStart = { x: t.clientX, y: t.clientY };
         continuousHoldFired = false;
         clearTimeout(continuousHoldTimer);
         continuousHoldTimer = setTimeout(
           () => triggerContinuousHold(t.clientX, t.clientY),
           HOLD_MS
         );
       } else {
         continuousTapStart = null;
         continuousHoldFired = false;
         clearTimeout(continuousHoldTimer);
         continuousHoldTimer = null;
       }
       return;
     }
     e.preventDefault();
     touches = Array.from(e.touches);
     dragMoved = false;
     if (touches.length === 2) {
       if (this.focusMode) {
         dragMoved = true;
         clearTimeout(holdTimer); holdTimer = null;
         return;
       }
       pinchStartDist = Math.max(1, dist(touches[0], touches[1]));
       pinchStartScale = this.scale;
       pinchStartMid = mid(touches[0], touches[1]);
       pinchStartTx = this.tx;
       pinchStartTy = this.ty;
       wasPinching = true;
       panStart = null;
       clearTimeout(holdTimer);
       holdTimer = null;
     } else if (touches.length === 1) {
       panStart = { x: touches[0].clientX, y: touches[0].clientY, tx: this.tx, ty: this.ty };
       holdFired = false;
       clearTimeout(holdTimer);
       const hx = touches[0].clientX, hy = touches[0].clientY;
       holdTimer = setTimeout(() => triggerHold(hx, hy), HOLD_MS);
     }
   }, { passive: false });

   stage.addEventListener("touchmove", (e) => {
     if (this.mode === "two-page") {
       if (twoPageGestureStart && e.touches.length === 1) {
         const dx = e.touches[0].clientX - twoPageGestureStart.x;
         const dy = e.touches[0].clientY - twoPageGestureStart.y;
         if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
           twoPageGestureMoved = true;
           clearTimeout(continuousHoldTimer);
           continuousHoldTimer = null;
         }
         if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.15) {
           e.preventDefault();
         }
       }
       return;
     }

     if (this.mode === "scroll" || this.mode === "webcomic" || this.mode === "manga") {
       if (continuousTapStart && e.touches.length === 1) {
         const dx = e.touches[0].clientX - continuousTapStart.x;
         const dy = e.touches[0].clientY - continuousTapStart.y;
         if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
           continuousTapStart = null;
           clearTimeout(continuousHoldTimer);
           continuousHoldTimer = null;
         }
       } else if (e.touches.length !== 1) {
         continuousTapStart = null;
         clearTimeout(continuousHoldTimer);
         continuousHoldTimer = null;
       }
       return;
     }
     touches = Array.from(e.touches);
     if (touches.length === 2) {
       if (this.focusMode) { e.preventDefault(); dragMoved = true; return; }
       e.preventDefault();
       const d = Math.max(1, dist(touches[0], touches[1]));
       const currentMid = mid(touches[0], touches[1]);
       const newScale = clamp(pinchStartScale * (d / pinchStartDist), 1, 5);

       const stageRect = stage.getBoundingClientRect();
       const centerX = stageRect.left + stageRect.width / 2;
       const centerY = stageRect.top + stageRect.height / 2;
       const startContentX = (pinchStartMid.x - centerX - pinchStartTx) / pinchStartScale;
       const startContentY = (pinchStartMid.y - centerY - pinchStartTy) / pinchStartScale;

       this.scale = newScale;
       this.tx = currentMid.x - centerX - startContentX * newScale;
       this.ty = currentMid.y - centerY - startContentY * newScale;
       this.constrainPan();
       dragMoved = true;
       clearTimeout(holdTimer);
       holdTimer = null;
     } else if (touches.length === 1 && panStart) {
       const dx = touches[0].clientX - panStart.x;
       const dy = touches[0].clientY - panStart.y;
       if (this.scale > 1.02) {
         e.preventDefault();
         this.tx = panStart.tx + dx;
         this.ty = panStart.ty + dy;
         this.applyTransform();
         if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
           dragMoved = true;
           clearTimeout(holdTimer);
           holdTimer = null;
         }
       } else if (Math.hypot(dx, dy) >= 8) {
         dragMoved = true;
         clearTimeout(holdTimer);
         holdTimer = null;
       }
     }
   }, { passive: false });

   stage.addEventListener("touchend", (e) => {
     if (this.mode === "two-page") {
       clearTimeout(continuousHoldTimer);
       continuousHoldTimer = null;
       const endTouch = e.changedTouches[0];
       const start = twoPageGestureStart;
       twoPageGestureStart = null;

       if (!endTouch || !start) {
         continuousHoldFired = false;
         return;
       }

       const dx = endTouch.clientX - start.x;
       const dy = endTouch.clientY - start.y;
       const horizontalSwipe =
         Math.abs(dx) > 60 &&
         Math.abs(dx) > Math.abs(dy) * 1.15;

       if (horizontalSwipe && !continuousHoldFired) {
         e.preventDefault();
         if (dx < 0) this.next();
         else this.prev();
         twoPageGestureMoved = false;
         continuousHoldFired = false;
         return;
       }

       const isStationary =
         Math.abs(dx) <= 10 &&
         Math.abs(dy) <= 10 &&
         !twoPageGestureMoved;

       if (isStationary && !continuousHoldFired) {
         const now = Date.now();
         const pos = { x: endTouch.clientX, y: endTouch.clientY };
         const isDouble = lastTapPos &&
           (now - lastTapTime) < 280 &&
           Math.hypot(pos.x - lastTapPos.x, pos.y - lastTapPos.y) < 70;

         if (isDouble) {
           clearTimeout(pendingTapTimer);
           pendingTapTimer = null;
           lastTapTime = 0;
           lastTapPos = null;
           handleContinuousDoubleTap(pos.x, pos.y);
         } else {
           clearTimeout(pendingTapTimer);
           lastTapTime = now;
           lastTapPos = pos;
           pendingTapTimer = setTimeout(() => {
             pendingTapTimer = null;
             lastTapTime = 0;
             lastTapPos = null;
             this.showChrome();
           }, 280);
         }
       }

       twoPageGestureMoved = false;
       continuousHoldFired = false;
       return;
     }

     if (this.mode === "scroll" || this.mode === "webcomic" || this.mode === "manga") {
       clearTimeout(continuousHoldTimer);
       continuousHoldTimer = null;
       const t = e.changedTouches[0];
       const isStationary = !!(t && continuousTapStart &&
         Math.abs(t.clientX - continuousTapStart.x) <= 10 &&
         Math.abs(t.clientY - continuousTapStart.y) <= 10);

       if (isStationary && !continuousHoldFired) {
         const now = Date.now();
         const pos = { x: t.clientX, y: t.clientY };
         const isDouble = lastTapPos &&
           (now - lastTapTime) < 280 &&
           Math.hypot(pos.x - lastTapPos.x, pos.y - lastTapPos.y) < 70;

         if (isDouble) {
           clearTimeout(pendingTapTimer);
           pendingTapTimer = null;
           lastTapTime = 0;
           lastTapPos = null;
           handleContinuousDoubleTap(pos.x, pos.y);
         } else {
           clearTimeout(pendingTapTimer);
           lastTapTime = now;
           lastTapPos = pos;
           pendingTapTimer = setTimeout(() => {
             pendingTapTimer = null;
             lastTapTime = 0;
             lastTapPos = null;
             this.showChrome();
           }, 280);
         }
       }

       continuousTapStart = null;
       continuousHoldFired = false;
       return;
     }
     e.preventDefault();
     clearTimeout(holdTimer);
     holdTimer = null;
     const remaining = e.touches.length;
     const endTouch = e.changedTouches[0];

     if (remaining === 0 && holdFired) {
       holdFired = false;
       wasPinching = false;
       panStart = null;
       return;
     }

     if (remaining === 1 && wasPinching) {
       const t = e.touches[0];
       panStart = { x: t.clientX, y: t.clientY, tx: this.tx, ty: this.ty };
       wasPinching = false;
       dragMoved = true;
       return;
     }

     if (remaining === 0) {
       if (this.scale <= 1.02) {
         this.scale = 1;
         this.constrainPan();
         if (panStart) {
           const dx = endTouch.clientX - panStart.x;
           const dy = endTouch.clientY - panStart.y;
           if (!this.focusMode && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.15) {
             if (this.focusMode === "panel") this.clearPanelFocusForNavigation();
             if (dx < 0) this.next(); else this.prev();
             panStart = null;
             wasPinching = false;
             return;
           }
         }
       } else {
         this.constrainPan();
       }

       if (!dragMoved) {
         const now = Date.now();
         const pos = { x: endTouch.clientX, y: endTouch.clientY };
         const isDouble = lastTapPos &&
           (now - lastTapTime) < 280 &&
           Math.hypot(pos.x - lastTapPos.x, pos.y - lastTapPos.y) < 70;

         if (isDouble) {
           clearTimeout(pendingTapTimer);
           pendingTapTimer = null;
           lastTapTime = 0;
           lastTapPos = null;
           this.handleDoubleTap(pos);
         } else {
           let panelHit = false;
           if (this.mode === "single" && this.panelZoomEnabled) {
             const ctx = this.getPanelImageContext();
             if (ctx) {
               const relX = clamp((pos.x - ctx.rect.left) / ctx.rect.width, 0, 1);
               const relY = clamp((pos.y - ctx.rect.top) / ctx.rect.height, 0, 1);
               panelHit = !!this.findPanelAt(relX, relY);
             }
           }

           if (panelHit) {
             clearTimeout(pendingTapTimer);
             pendingTapTimer = null;
             lastTapTime = now;
             lastTapPos = pos;

             // Once a frame is already focused, do NOT create another
             // deferred panel candidate. The next tap belongs to the
             // focused-frame interaction: bubble detection gets a chance,
             // and if no bubble is found the frame is dismissed.
             if (this.focusMode === "panel") {
               this._deferredPanelTap = null;
               return;
             }

             // Unfocused panel: defer commitment so a direct bubble
             // double-tap can win before the frame opens.
             const panelCtx = this.getPanelImageContext();
             const panelImgRect = panelCtx?.rect;
             const comicId = this.comic?.id;
             const pageIndex = this.index;

             if (this.bubbleAltZoomEnabled && panelCtx && panelImgRect) {
               const relX = clamp(
                 (pos.x - panelImgRect.left) / panelImgRect.width, 0, 1
               );
               const relY = clamp(
                 (pos.y - panelImgRect.top) / panelImgRect.height, 0, 1
               );

               this._deferredPanelTap = {
                 pos,
                 comicId,
                 pageIndex,
                 promise: (async () => {
                   try {
                     const url = await this.getPageUrl(pageIndex);
                     if (!url) return { bubble: null };

                     const logger = this.debugMode
                       ? (msg) => this.debugLog(`[bubble-deferred] ${msg}`)
                       : null;

                     const bubble = await BubbleDetect.extract(
                       url, relX, relY, logger
                     );

                     return {
                       bubble,
                       imgRect: panelImgRect
                     };
                   } catch (_) {
                     return { bubble: null };
                   }
                 })()
               };
             } else {
               this._deferredPanelTap = null;
             }

             pendingTapTimer = setTimeout(() => {
               pendingTapTimer = null;
               lastTapTime = 0;
               lastTapPos = null;
               this._deferredPanelTap = null;
               this.handleSingleTap(pos);
             }, 450);
           } else {
             clearTimeout(pendingTapTimer);
             lastTapTime = now;
             lastTapPos = pos;
             pendingTapTimer = setTimeout(() => {
               pendingTapTimer = null;
               lastTapTime = 0;
               lastTapPos = null;
               this.handleSingleTap(pos);
             }, 280);
           }
         }
       }
       panStart = null;
       wasPinching = false;
       pinchStartMid = null;
     }
   });

   stage.addEventListener("wheel", (e) => {
     PanelTapRequest.cancel(this);
     if (this.mode === "scroll" || this.mode === "webcomic" || this.mode === "manga") return;
     e.preventDefault();
     const delta = -e.deltaY * 0.0018;
     this.scale = clamp(this.scale + delta, 1, 5);
     if (this.scale <= 1.02) { this.scale = 1; this.tx = 0; this.ty = 0; }
     this.applyTransform();
   }, { passive: false });

   let mouseDown = false, mouseMoved = false, mStart = null;
   stage.addEventListener("mousedown", (e) => {
     PanelTapRequest.cancel(this);
     if (this.mode === "scroll") return;
     mouseDown = true; mouseMoved = false;
     mStart = { x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty };
   });
   stage.addEventListener("mousemove", (e) => {
     if (!mouseDown || this.mode === "scroll" || this.mode === "webcomic" || this.mode === "manga") return;
     const dx = e.clientX - mStart.x, dy = e.clientY - mStart.y;
     if (Math.abs(dx) > 4 || Math.abs(dy) > 4) mouseMoved = true;
     if (this.scale > 1.02) {
       this.tx = mStart.tx + dx;
       this.ty = mStart.ty + dy;
       this.applyTransform();
     }
   });
   stage.addEventListener("mouseup", (e) => {
     if (this.mode === "scroll") return;
     if (mouseDown && !mouseMoved) {
       this.handleSingleTap({ x: e.clientX, y: e.clientY });
     } else if (mouseDown && mouseMoved && this.scale <= 1.02) {
       const dx = e.clientX - mStart.x, dy = e.clientY - mStart.y;
       if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.15) {
         if (dx < 0) this.next(); else this.prev();
       }
     }
     mouseDown = false;
   });
   stage.addEventListener("dblclick", (e) => {
     if (this.mode !== "single") return;
     if (this.focusMode === "panel") {
       e.preventDefault();
       this.resetZoom({ animate: true });
     }
   });
 },

 async handleSingleTap(pos) {
   PanelTapRequest.cancel(this);
   PanelTapSelection.cancel(this);
   if (this.mode !== "single" || this.scale > 1.02) return;
   const request = PanelTapRequest.begin(this);
   let selection = null;
   try {
   if (!PanelTapRequest.current(request)) return;

   // An early tap must not race the page-wide identity pass and escape into
   // the old tap-dependent search while its correct frame list is loading.
   const pending = this._panelDetection;
   if (pending && pending.comicId === this.comic?.id && pending.pageIndex === this.index) {
     const panels = await pending.promise;
     if (!PanelTapRequest.acceptDetection(request, pending, panels)) return;
     if (pending.token !== this._panelLoadToken || this.comic?.id !== pending.comicId ||
         this.index !== pending.pageIndex || this.mode !== "single" || this.scale > 1.02) return;
   }

   const stageRect = this.els.stage.getBoundingClientRect();
   const ctx = this.getPanelImageContext();
   const img = ctx?.img;
   const imgRect = ctx?.rect || stageRect;
   if (!img || !imgRect.width || !imgRect.height) {
     this.toggleChrome();
     return;
   }

   const relXImg = clamp((pos.x - imgRect.left) / imgRect.width, 0, 1);
   const relYImg = clamp((pos.y - imgRect.top) / imgRect.height, 0, 1);

   const pageIndex = this.index;
   const comicId = this.comic?.id;
   const geometryLogger = this.debugMode
     ? (msg) => this.debugLog(`[V105 geometry p${pageIndex}] ${msg}`)
     : null;

   // Preserve V73 identity authority exactly: a known stable rectangle owns
   // its tap before any precomputed rescue frame is considered.
   const panel = this.findPanelAt(relXImg, relYImg);

   // V2.79.05: a verified map hit performs no decode, rail search, or async
   // database work. Overlapping polygons use the same smallest-owner rule as
   // the established in-memory proven-frame cache.
   if (!panel && comicId && typeof PanelMap !== 'undefined' && PanelMap.findAt) {
     const mapped = PanelMap.findAt(comicId, pageIndex, relXImg, relYImg);
     if (mapped) {
       if (this.debugMode) this.debugLog("[V2.79.05] STRICT PANEL MAP HIT -> ZOOM");
       this.zoomToPanel(mapped, stageRect, imgRect);
       return;
     }
     if (this.debugMode) this.debugLog("[V2.79.05] PANEL MAP MISS/INCOMPLETE -> V2.79.04 ROUTE");
   }

   selection = panel ? PanelTapSelection.begin(this, panel) : null;
   const url = await this.getPageUrl(pageIndex);
   if (!PanelTapRequest.current(request) || (selection && !PanelTapSelection.current(selection))) return;
   const refineGeometry = async (seed, identitySource) => {
     if (!seed || this.terminalSourceRoute(seed)) return null;
     // Preserve a source-admitted held contour owner when the geometry
     // policy has already validated it. Tap bookkeeping is not proof data.
     const policy = selection && seed === panel && PanelTapSelection.current(selection) &&
       typeof PanelGeometry !== 'undefined' && typeof PanelGeometry._seedPolicy === 'function'
       ? PanelGeometry._seedPolicy(panel) : null;
     const seeded = policy?.mode === 'hold' &&
       PanelTapSelection.hold(selection, policy.source) ? panel : {
       ...seed,
       _tap: { x: relXImg, y: relYImg },
       _identitySource: identitySource || seed._identitySource || 'unknown',
       _baselinePanelCount: Array.isArray(this.currentPanels) ? this.currentPanels.length : 0
     };
     if (!url || typeof PanelGeometry === 'undefined' || !PanelGeometry.refine) return seeded;
     const shaped = await PanelGeometry.refine(url, seeded, geometryLogger);
     return PanelTapRequest.current(request) ? shaped || seeded : null;
   };

   // PASS 1: V73 baseline identifies the panel. Geometry is now a separate
   // concern: the router may preserve the orthogonal rectangle or prove a
   // skewed quadrilateral without changing panel identity.
   if (panel) {
     if (this.debugMode) this.debugLog(`[V105] PASS 1 HIT (${panel._identitySource || 'V73'} identity) -> GEOMETRY ROUTER`);
     const shaped = await refineGeometry(panel, panel._identitySource || 'v73');
     if (!PanelTapRequest.current(request)) return;
     const target = shaped && PanelTapSelection.resolve(selection, shaped);
     PanelTapSelection.finish(selection);
     if (this.comic?.id === comicId && this.index === pageIndex && target) this.zoomToPanel(target, stageRect, imgRect);
     return;
   }

   // V2.79.03: before spending time in the sequential identity fallbacks, give
   // the strict one-search/local-consensus detector one bounded opportunity.
   // It cannot enter the three-search or exhaustive banks. A miss simply
   // resumes the unchanged V100 -> V99/V92 -> full-rescue route below.
   if (url && typeof PanelGeometry !== 'undefined' && PanelGeometry.refineAdaptiveOnly) {
     if (this.debugMode) this.debugLog("[V2.79.03] BASELINE MISS -> QUICK PROVEN-FRAME ROUTE");
     const quickSeed = {
       x: 0.011, y: 0.013, w: 0.954, h: 0.957,
       _tap: { x: relXImg, y: relYImg },
       _identitySource: 'geometry-rescue',
       _baselinePanelCount: Array.isArray(this.currentPanels) ? this.currentPanels.length : 0,
       _geometryOnlyRescue: true
     };
     const quick = await PanelGeometry.refineAdaptiveOnly(url, quickSeed, geometryLogger);
     if (!PanelTapRequest.current(request)) return;
     if (this.comic?.id === comicId && this.index === pageIndex && quick) {
       if (this.debugMode) this.debugLog("[V2.79.03] QUICK PROVEN-FRAME HIT -> ZOOM");
       this.zoomToPanel(quick, stageRect, imgRect);
       return;
     }
     if (this.debugMode) this.debugLog("[V2.79.03] QUICK PROVEN-FRAME MISS -> IDENTITY FALLBACKS");
   }

   // PASS 2A: V100 hybrid structural partitioner. It must prove a page region
   // from sustained frame/gutter structure; otherwise it defers to V99/V92.
   if (this.debugMode) this.debugLog("[V100] PASS 1 MISS -> hybrid structural partition");
   if (url && PanelDetect.detectTapHybrid) {
     const hybridLogger = this.debugMode
       ? (msg) => this.debugLog(`[V100 hybrid p${pageIndex}] ${msg}`)
       : null;
     const hybrid = await PanelDetect.detectTapHybrid(url, relXImg, relYImg, hybridLogger);
     if (!PanelTapRequest.current(request)) return;
     if (this.comic?.id === comicId && this.index === pageIndex && hybrid) {
       if (this.debugMode) this.debugLog("[V105] PASS 2A HIT (V100 identity) -> GEOMETRY ROUTER");
       const shaped = await refineGeometry(hybrid, 'v100');
       if (!PanelTapRequest.current(request)) return;
       if (this.comic?.id === comicId && this.index === pageIndex && shaped) this.zoomToPanel(shaped, stageRect, imgRect);
       return;
     }
     if (this.debugMode) this.debugLog("[V105] HYBRID MISS -> LEGACY IDENTITY FALLBACK");
   }

   // PASS 2B: unchanged V99/V92 fallback.
   if (url && PanelDetect.detectTapLocalFallback) {
     const logger = this.debugMode
       ? (msg) => this.debugLog(`[V92 fallback p${pageIndex}] ${msg}`)
       : null;
     const fallback = await PanelDetect.detectTapLocalFallback(url, relXImg, relYImg, logger);
     if (!PanelTapRequest.current(request)) return;
     if (this.comic?.id === comicId && this.index === pageIndex && fallback) {
       if (this.debugMode) this.debugLog(`[V105] LEGACY IDENTITY sides=${fallback._gutterSides || 0} -> GEOMETRY ROUTER`);
       const shaped = await refineGeometry(fallback, 'v99');
       if (!PanelTapRequest.current(request)) return;
       if (this.comic?.id === comicId && this.index === pageIndex && shaped) this.zoomToPanel(shaped, stageRect, imgRect);
       return;
     }
     if (this.debugMode) this.debugLog("[V92] PASS 2 MISS");
   }

   // The legacy identity passes can miss a valid skewed cell entirely. Give
   // geometry one final page-seed opportunity, but accept only a proven,
   // connected four-rail envelope. An orthogonal page fallback is never shown.
   if (url && this.comic?.id === comicId && this.index === pageIndex) {
     if (this.debugMode) this.debugLog("[V106] IDENTITY MISS -> CLOSED-FRAME RESCUE");
     const rescue = await refineGeometry(
       { x: 0.011, y: 0.013, w: 0.954, h: 0.957, _geometryOnlyRescue: true },
       'geometry-rescue'
     );
     if (!PanelTapRequest.current(request)) return;
     const provenQuad = rescue?._geometryType === 'tap-neighborhood-frame' &&
       Array.isArray(rescue?._quad) && rescue._quad.length === 4;
     const provenOrthogonalFrame = rescue?._geometryOwner === 'orthogonal-frame';
     const proven = rescue && rescue._frameEnvelope?.chainConnected === true &&
       (provenQuad || provenOrthogonalFrame);
     if (this.comic?.id === comicId && this.index === pageIndex && proven) {
       if (this.debugMode) this.debugLog("[V106] CLOSED-FRAME RESCUE HIT -> ZOOM");
       this.zoomToPanel(rescue, stageRect, imgRect);
       return;
     }
     if (this.debugMode) this.debugLog("[V106] CLOSED-FRAME RESCUE MISS");
   }

   // Source-supported parent contours are a final-miss opportunity only.
   // They never enter the owner/map banks or displace an accepted route above.
   const sourceMissRoutes = [];
   if (typeof PanelPanoramaOwnership !== 'undefined') sourceMissRoutes.push(PanelPanoramaOwnership);
   if (typeof PanelSupportedLandscape !== 'undefined') sourceMissRoutes.push(PanelSupportedLandscape);
   if (typeof PanelTerminalAppearance !== 'undefined') sourceMissRoutes.push(PanelTerminalAppearance);
   if (typeof PanelTerminalContext !== 'undefined') sourceMissRoutes.push(PanelTerminalContext);
   for (const sourceRoute of sourceMissRoutes) {
     // An available inset-excluding panorama must not reopen its excluded area
     // through the older contextual panorama, even when this tap misses it.
     if (typeof PanelSupportedLandscape !== 'undefined' && sourceRoute === PanelSupportedLandscape &&
         typeof PanelPanoramaOwnership !== 'undefined' && typeof PanelPanoramaOwnership.hasSourceCandidate === 'function') {
       try { if (PanelPanoramaOwnership.hasSourceCandidate(img)) continue; }
       catch (_) { /* Optional quality refinement unavailable: retain validated172 fallback. */ }
     }
     // A source-level compact refinement supersedes its broader context group,
     // including for taps outside the compact contour. Never enlarge a miss.
     if (typeof PanelTerminalContext !== 'undefined' && sourceRoute === PanelTerminalContext &&
         typeof PanelTerminalAppearance !== 'undefined' && typeof PanelTerminalAppearance.hasSourceCandidate === 'function') {
       try { if (PanelTerminalAppearance.hasSourceCandidate(img)) continue; }
       catch (_) { continue; }
     }
     if (typeof sourceRoute.findMissCandidate !== 'function') continue;
     let supported = null;
     try {
       supported = await sourceRoute.findMissCandidate(img, relXImg, relYImg);
     } catch (error) {
       if (this.debugMode) this.debugLog('[source-context] source analysis rejected');
     }
     if (!PanelTapRequest.current(request)) return;
     if (this.comic?.id === comicId && this.index === pageIndex &&
         this.getPanelImageContext()?.img === img && supported &&
         sourceRoute.validateImage(supported, img)) {
       const terminalRoute = this.terminalSourceRoute(supported);
       const contours = terminalRoute ? this.terminalSourceContours(supported) : this.panelContours(supported);
       const displayed = terminalRoute ? contours : contours && this.displayPanelContours(supported, contours);
       if (displayed && this.pointInContours(displayed, relXImg, relYImg)) {
         if (this.debugMode) this.debugLog('[source-context] SOURCE-CONTOUR MISS RECOVERY -> ZOOM');
         this.zoomToPanel(supported, stageRect, imgRect);
         return;
       }
     }
   }

   if (PanelTapRequest.current(request)) this.toggleChrome();
   } catch (error) {
     // A canceled request may still reject after its input has been retired.
     if (PanelTapRequest.current(request)) throw error;
   } finally {
     PanelTapSelection.finish(selection);
     PanelTapRequest.finish(request);
   }
 },

 async handleDeferredPanelDoubleTap(pos) {
   PanelTapRequest.cancel(this);
   const pending = this._deferredPanelTap;
   if (!pending) return false;

   this._deferredPanelTap = null;
   const token = ++this._bubbleRequestToken;
   const current = () => token === this._bubbleRequestToken && this.mode === "single" &&
     this.comic?.id === pending.comicId && this.index === pending.pageIndex;

   try {
     const result = await pending.promise;
     if (!current()) return true;
     if (!result || !result.bubble) {
       // No bubble: because this was a genuine double tap on an already
       // focused frame, dismiss the frame instead of sending the tap back
       // through handleSingleTap() (which would hit the same focused panel).
       if (this.focusMode === "panel") {
         this.resetZoom({ animate: true });
       } else {
         this.handleSingleTap(pending.pos);
       }
       return true;
     }

     if (this.comic?.id !== pending.comicId ||
         this.index !== pending.pageIndex) return true;

     const stageRect = this.els.stage.getBoundingClientRect();
     this.showBubbleOverlay(
       result.bubble,
       stageRect,
       this.getPanelImageContext()?.rect || result.imgRect
     );
     return true;
   } catch (_) {
     // If detection fails, preserve the normal frame interaction.
     if (current()) this.handleSingleTap(pending.pos);
     return true;
   }
 },

 async handleDoubleTap(pos) {
   PanelTapRequest.cancel(this);
   if (this.mode !== "single") return;
   if (this.bubbleOverlayActive) {
     this._deferredPanelTap = null;
     this.removeBubbleOverlay(true);
     return;
   }
   if (this._deferredPanelTap && await this.handleDeferredPanelDoubleTap(pos)) return;
   if (!this.bubbleAltZoomEnabled) {
     if (this.focusMode === "panel") this.resetZoom({ animate: true });
     return;
   }

   // Snapshot the gesture before any URL or detector work. A later result
   // cannot retarget a different crop or resurrect a dismissed focus.
   const token = ++this._bubbleRequestToken;
   const comicId = this.comic?.id, pageIndex = this.index;
   const focus = this.focusMode, overlay = this.els.panelOverlay, meta = this.panelFocusMeta;
   const stageRect = this.els.stage.getBoundingClientRect();
   const ctx = this.getPanelImageContext();
   const imgRect = ctx?.rect || stageRect;
   const sourceFocusCurrent = () => {
     const p = meta?.panel, img = this.getPanelImageContext()?.img;
     if (typeof PanelPanoramaOwnership !== 'undefined' && PanelPanoramaOwnership.isClaim(p))
       return PanelPanoramaOwnership.validateImage(p, img);
     if (typeof PanelHostBackgroundIslands !== 'undefined' && PanelHostBackgroundIslands.claims(p))
       return PanelHostBackgroundIslands.validateImage(p, img);
     if (typeof PanelSupportedLandscape !== 'undefined' && PanelSupportedLandscape.isClaim(p))
       return PanelSupportedLandscape.validateImage(p, img);
     if (typeof PanelTerminalContext !== 'undefined' && PanelTerminalContext.isClaim(p))
       return PanelTerminalContext.validateImage(p, img);
     if (typeof PanelTerminalAppearance !== 'undefined' && PanelTerminalAppearance.isClaim(p))
       return PanelTerminalAppearance.validateImage(p, img);
     return true;
   };
   const current = () => token === this._bubbleRequestToken && this.mode === "single" &&
     this.comic?.id === comicId && this.index === pageIndex && this.focusMode === focus &&
     (focus !== "panel" || (this.panelOverlayActive && this.els.panelOverlay === overlay && this.panelFocusMeta === meta && sourceFocusCurrent()));
   const logger = this.debugMode ? (msg) => this.debugLog(`[bubble-alt] ${msg}`) : null;
   let pageX, pageY;
   if (focus === "panel") {
     const bounds = overlay?.getBoundingClientRect();
     if (!this.panelOverlayActive || !meta || !bounds || bounds.width <= 1 || bounds.height <= 1) {
       this.resetZoom({ animate: true });
       return;
     }
     if (!sourceFocusCurrent()) {
       this.resetZoom({ animate: true });
       return;
     }
     const u = (pos.x-bounds.left)/bounds.width, v = (pos.y-bounds.top)/bounds.height;
     const panel = meta.panel;
     pageX = panel.x+u*panel.w; pageY = panel.y+v*panel.h;
     let inside = Number.isFinite(u) && Number.isFinite(v) && u >= 0 && u <= 1 && v >= 0 && v <= 1;
     // A clipped corner of a sloping frame is transparent, not a caption hit.
     const contours=meta.cropContours||(this.terminalSourceRoute(panel)?this.terminalSourceContours(panel):this.panelContours(panel));
     if(inside&&contours)inside=this.pointInContours(contours,pageX,pageY);
     const outline=panel._outline;
     if(inside&&Array.isArray(outline)&&outline.length>=4)inside=this.pointInPolygon(outline,pageX,pageY);
     const quad = panel._quad;
     if (inside && Array.isArray(quad) && quad.length === 4) {
       let sign = 0;
       for (let i = 0; i < 4; i++) {
         const a = quad[i], b = quad[(i+1)%4];
         const cross = (b.x-a.x)*(pageY-a.y)-(b.y-a.y)*(pageX-a.x);
         if (Math.abs(cross) <= 1e-10) continue;
         if (sign && Math.sign(cross) !== sign) { inside = false; break; }
         sign = Math.sign(cross);
       }
     }
     const spillFrame = panel._edgeSpillFrame;
     if (inside && spillFrame && !Array.isArray(outline) && !(Array.isArray(quad) && quad.length === 4)) {
       inside = pageX >= spillFrame.x && pageX <= spillFrame.x + spillFrame.w &&
         pageY >= spillFrame.y && pageY <= spillFrame.y + spillFrame.h;
     }
     if (!inside) {
       this.resetZoom({ animate: true });
       return;
     }
   } else {
     if (!imgRect.width || !imgRect.height) return;
     pageX = clamp((pos.x-imgRect.left)/imgRect.width, 0, 1);
     pageY = clamp((pos.y-imgRect.top)/imgRect.height, 0, 1);
   }

   const url = await this.getPageUrl(pageIndex);
   if (!url || !current()) return;
   if (logger) logger(`focus=${focus || 'page'} source=(${pageX.toFixed(5)},${pageY.toFixed(5)})`);
   const bubble = await BubbleDetect.extract(url, pageX, pageY, logger);
   if (!current()) return;
   if (bubble) {
     if (focus === "panel") {
       this.removePanelOverlay(false);
       this.focusMode = null;
       this.setFocusDim(false, false);
     }
     this.showBubbleOverlay(bubble, this.els.stage.getBoundingClientRect(),
       this.getPanelImageContext()?.rect || imgRect);
   } else if (focus === "panel") {
     this._deferredPanelTap = null;
     this.resetZoom({ animate: true });
   }
 },

 showBubbleOverlay(bubble, stageRect, imgRect, anchorPage = null) {
   this.removeBubbleOverlay();
   const canvas = bubble.canvas;
   if (!canvas) return;

   const bubbleW = bubble.w * imgRect.width;
   const bubbleH = bubble.h * imgRect.height;
   if (bubbleW < 8 || bubbleH < 8) return;

   const pagePadding = Math.max(8, Math.min(18, Math.round(Math.min(imgRect.width, imgRect.height) * 0.018)));
   const availableW = Math.max(1, imgRect.width - pagePadding * 2);
   const availableH = Math.max(1, imgRect.height - pagePadding * 2);

   const smallestDimension = Math.min(bubble.w, bubble.h);
   const sizeBoost =
     smallestDimension < 0.045 ? 1.28 :
     smallestDimension < 0.075 ? 1.16 :
     smallestDimension < 0.12 ? 1.08 : 1.0;

   const preferredScale = Math.min(
     stageRect.width / (bubbleW * 1.04),
     stageRect.height / (bubbleH * 1.04)
   ) * sizeBoost;
   const fitScale = Math.min(availableW / bubbleW, availableH / bubbleH);
   const targetScale = clamp(Math.min(preferredScale, fitScale), 1.35, 7);

   const displayW = bubbleW * targetScale;
   const displayH = bubbleH * targetScale;
   const naturalCenterX = imgRect.left + (bubble.x + bubble.w / 2) * imgRect.width;
   const naturalCenterY = imgRect.top + (bubble.y + bubble.h / 2) * imgRect.height;

   const minLeft = imgRect.left + pagePadding;
   const maxLeft = imgRect.right - pagePadding - displayW;
   const minTop = imgRect.top + pagePadding;
   const maxTop = imgRect.bottom - pagePadding - displayH;
   const left = clamp(naturalCenterX - displayW / 2, minLeft, Math.max(minLeft, maxLeft));
   const top = clamp(naturalCenterY - displayH / 2, minTop, Math.max(minTop, maxTop));

   const overlay = document.createElement("canvas");
   overlay.className = "bubble-zoom-alt-overlay";
   overlay.width = canvas.width;
   overlay.height = canvas.height;
   overlay.style.width = `${displayW}px`;
   overlay.style.height = `${displayH}px`;
   overlay.style.transformOrigin = "center center";
   overlay.style.willChange = "transform, opacity, filter";

   // Two Page needs the bubble overlay in the reader's top-level coordinate
   // space. The page viewport has its own stacking/transform context, and the
   // stage can change geometry when the device rotates. A fixed overlay using
   // client coordinates stays above the dim layer and remains correctly
   // positioned through portrait/landscape transitions. Continuous readers
   // keep their existing page-anchored behavior.
   const twoPageFixedOverlay = this.mode === "two-page";
   const continuousFixedOverlay =
     this.mode === "scroll" ||
     this.mode === "manga" ||
     this.mode === "webcomic";
   const topLevelFixedOverlay = twoPageFixedOverlay || continuousFixedOverlay;

   if (topLevelFixedOverlay) {
     overlay.style.position = "fixed";
     overlay.style.left = `${left}px`;
     overlay.style.top = `${top}px`;
     overlay.style.zIndex = "120";
     overlay.dataset.anchorPage = anchorPage?.dataset?.index ?? "";
   } else if (anchorPage) {
     const pageRect = anchorPage.getBoundingClientRect();
     overlay.style.left = `${left - pageRect.left}px`;
     overlay.style.top = `${top - pageRect.top}px`;
     overlay.dataset.anchorPage = anchorPage.dataset.index ?? "";
   } else {
     overlay.style.left = `${left - stageRect.left}px`;
     overlay.style.top = `${top - stageRect.top}px`;
   }

   overlay.setAttribute("aria-hidden", "true");
   const ctx = overlay.getContext("2d");
   ctx.imageSmoothingEnabled = true;
   ctx.imageSmoothingQuality = "high";
   ctx.drawImage(canvas, 0, 0);

   this.setFocusDim(true, true);
   // In Two Page the bubble uses fixed reader/screen coordinates. It must be
   // a direct child of the stage so it shares the same stacking context as
   // the focus dim. Appending it to a .two-page-page would trap the overlay
   // inside the page/viewport stacking context, allowing the dim layer to
   // cover it even with a higher z-index.
   if (topLevelFixedOverlay) {
     this.els.stage.appendChild(overlay);
   } else if (anchorPage) {
     anchorPage.appendChild(overlay);
   } else {
     this.els.stage.appendChild(overlay);
   }

   this.els.bubbleOverlay = overlay;
   this.bubbleOverlayActive = true;
   this.focusMode = "bubble";

   const zoomInDuration = 560;
   const animation = overlay.animate(
     [
       { transform: "scale(.82)", opacity: 0, filter: "brightness(.92)" },
       { transform: "scale(1.035)", opacity: 1, filter: "brightness(1.02)", offset: .72 },
       { transform: "scale(1)", opacity: 1, filter: "brightness(1)" }
     ],
     { duration: zoomInDuration, easing: "cubic-bezier(.16,1,.3,1)", fill: "forwards" }
   );
   overlay._bubbleZoomInAnimation = animation;

   animation.onfinish = () => {
     if (!overlay.parentNode) return;
     overlay.style.transform = "scale(1)";
     overlay.style.opacity = "1";
     overlay.style.filter = "brightness(1)";
     animation.cancel();
     overlay._bubbleZoomInAnimation = null;
   };
   animation.oncancel = () => { overlay._bubbleZoomInAnimation = null; };
 },

 zoomAtPoint(screenX, screenY, targetScale, stageRect = this.els.stage.getBoundingClientRect()) {
   const centerX = stageRect.left + stageRect.width / 2;
   const centerY = stageRect.top + stageRect.height / 2;
   const contentX = (screenX - centerX - this.tx) / this.scale;
   const contentY = (screenY - centerY - this.ty) / this.scale;

   this.scale = clamp(targetScale, 1, 5);
   this.tx = screenX - centerX - contentX * this.scale;
   this.ty = screenY - centerY - contentY * this.scale;
   this.constrainPan();
   this.applyTransform();
 },

 zoomToRect(rect, stageRect, imgRect, opts = {}) {
   const fillRatio = opts.fillRatio ?? 0.96;
   const maxScale = opts.maxScale ?? 5;
   const focusKind = opts.focusKind ?? "rect";

   const rectPxW = Math.max(1, rect.w * imgRect.width);
   const rectPxH = Math.max(1, rect.h * imgRect.height);
   const widthRatio = rect.w;
   const heightRatio = rect.h;
   const areaRatio = rect.w * rect.h;

   const sx = stageRect.width / rectPxW;
   const sy = stageRect.height / rectPxH;
   let targetScale = Math.min(sx, sy) * fillRatio;

   if (focusKind === "panel") {
     const pageSpanning = widthRatio >= 0.86 || heightRatio >= 0.86 || areaRatio >= 0.68;
     if (pageSpanning) {
       const coverage = Math.max(widthRatio, heightRatio);
       const focusScale = 1.14 - (coverage - 0.68) * 0.24;
       targetScale = clamp(focusScale, 1.035, 1.14);
     } else {
       targetScale *= 0.90;
       targetScale = clamp(targetScale, 1.08, maxScale);
     }
   } else {
     targetScale = clamp(targetScale, 1, maxScale);
   }

   const stageCenterX = stageRect.left + stageRect.width / 2;
   const stageCenterY = stageRect.top + stageRect.height / 2;
   const rectCenterX = imgRect.left + (rect.x + rect.w / 2) * imgRect.width;
   const rectCenterY = imgRect.top + (rect.y + rect.h / 2) * imgRect.height;
   const dx = rectCenterX - stageCenterX;
   const dy = rectCenterY - stageCenterY;

   this.scale = targetScale;
   this.tx = -dx * targetScale;
   this.ty = -dy * targetScale;
   this.constrainPan();
   this.applyTransform();
 },

 drawPanelEdgeSpill(context,img,geom,canvasW,canvasH,spill) {
   if(!spill||!Array.isArray(spill.box)||spill.box.length!==4||!Array.isArray(spill.matte)||spill.matte.length!==3)return;
   const b=spill.box,dx=(b[0]-geom.x)/geom.w*canvasW,dy=(b[1]-geom.y)/geom.h*canvasH,dw=(b[2]-b[0])/geom.w*canvasW,dh=(b[3]-b[1])/geom.h*canvasH;
   if(![dx,dy,dw,dh].every(Number.isFinite)||dw<.5||dh<.5)return;const tmp=document.createElement("canvas");tmp.width=Math.max(1,Math.ceil(dw));tmp.height=Math.max(1,Math.ceil(dh));const t=tmp.getContext("2d",{willReadFrequently:true});if(!t)return;t.imageSmoothingEnabled=true;t.imageSmoothingQuality="high";
   t.drawImage(img,b[0]*img.naturalWidth,b[1]*img.naturalHeight,(b[2]-b[0])*img.naturalWidth,(b[3]-b[1])*img.naturalHeight,0,0,tmp.width,tmp.height);const data=t.getImageData(0,0,tmp.width,tmp.height),a=data.data,matte=spill.matte,cut=Number.isFinite(spill.renderThreshold)?spill.renderThreshold:10;
   for(let i=0;i<a.length;i+=4){const d=Math.max(Math.abs(a[i]-matte[0]),Math.abs(a[i+1]-matte[1]),Math.abs(a[i+2]-matte[2]));if(d<=cut)a[i+3]=0;else if(d<cut+8)a[i+3]=Math.round(a[i+3]*(d-cut)/8);}t.putImageData(data,0,0);context.drawImage(tmp,dx,dy,dw,dh);
 },

 async zoomToPanel(panel, stageRect, imgRect) {
   if (this.focusMode) return;
   const terminalRoute=this.terminalSourceRoute(panel);
   const contours=terminalRoute?this.terminalSourceContours(panel):this.panelContours(panel);
   if(terminalRoute&&!contours)return;
   if(['source-layout-frame','composite-frame','rim-frame','inset-neighbor-frame','curved-rim-frame','matte-cell-frame'].includes(panel?._identitySource)&&!contours)return;
   if(['abutment-frame','bleed-strip-frame','terraced-frame','local-island-frame','matte-neighbor-frame','bordered-inset-frame','sloping-edge-frame','corner-rim-frame','terminal-rim-frame'].includes(panel?._identitySource)&&!this.panelPolygon(panel))return;
   const token = ++this.panelOverlayToken;
   const ctx = this.getPanelImageContext();
   const img = ctx?.img;
   if (!img || !img.naturalWidth || !img.naturalHeight) return;
   const sourceContourClaim =
     (typeof PanelPanoramaOwnership !== 'undefined' && PanelPanoramaOwnership.isClaim(panel)) ||
     (typeof PanelHostBackgroundIslands !== 'undefined' && PanelHostBackgroundIslands.claims(panel)) ||
     (typeof PanelSupportedLandscape !== 'undefined' && PanelSupportedLandscape.isClaim(panel)) ||
     (typeof PanelTerminalContext !== 'undefined' && PanelTerminalContext.isClaim(panel)) ||
     (typeof PanelTerminalAppearance !== 'undefined' && PanelTerminalAppearance.isClaim(panel));
   const heldSourceContour = contours && sourceContourClaim && (
     (typeof PanelPanoramaOwnership !== 'undefined' && PanelPanoramaOwnership.isClaim(panel) && PanelPanoramaOwnership.validateImage(panel, img)) ||
     (typeof PanelHostBackgroundIslands !== 'undefined' && PanelHostBackgroundIslands.claims(panel) && PanelHostBackgroundIslands.validateImage(panel, img)) ||
     (typeof PanelSupportedLandscape !== 'undefined' && PanelSupportedLandscape.isClaim(panel) && PanelSupportedLandscape.validateImage(panel, img)) ||
     (typeof PanelTerminalContext !== 'undefined' && PanelTerminalContext.isClaim(panel) && PanelTerminalContext.validateImage(panel, img)) ||
     (typeof PanelTerminalAppearance !== 'undefined' && PanelTerminalAppearance.isClaim(panel) && PanelTerminalAppearance.validateImage(panel, img)));
   if (sourceContourClaim && !heldSourceContour) return;
   // Only175 has a private, source-validated subtractive render contract.
   let panoramaRenderPlan = null;
   if (typeof PanelPanoramaOwnership !== 'undefined' && PanelPanoramaOwnership.isClaim(panel)) {
     try { panoramaRenderPlan = PanelPanoramaOwnership.renderPlan(panel, img); }
     catch (_) { return; }
     if (!panoramaRenderPlan || !Object.isFrozen(panoramaRenderPlan) ||
         !Array.isArray(panoramaRenderPlan.parentContours) || !panoramaRenderPlan.parentContours.length ||
         !Array.isArray(panoramaRenderPlan.exclusionContours) || !panoramaRenderPlan.exclusionContours.length) return;
   }
   // Optional179 adds independently revalidated source interior only after171 wins.
   // The issued owner, hit routing, crop box and original base rendering stay intact.
   let insetPositiveRenderPlan = null;
   const insetPositiveOwnerBank = this.currentPanels;
   if (heldSourceContour && typeof PanelInsetPositive179 !== 'undefined' &&
       typeof PanelHostBackgroundIslands !== 'undefined' && PanelHostBackgroundIslands.claims(panel)) {
     try {
       const candidate = PanelInsetPositive179.renderPlan(panel, img, insetPositiveOwnerBank);
       if (candidate && PanelInsetPositive179.validatePlan(candidate, panel, img, insetPositiveOwnerBank)) insetPositiveRenderPlan = candidate;
     } catch (_) { /* Optional failure preserves the exact original171 rendering. */ }
   }
   this._bubbleRequestToken++;

   // Live strict proofs supplement a partial background map. Non-frame V73,
   // V100 and V99 rectangles are rejected by PanelMapCore and remain session
   // behavior only.
   if (!terminalRoute && typeof PanelMap !== 'undefined' && PanelMap.remember) {
     PanelMap.remember(this.comic?.id, this.index, panel, {
       logger: this.debugMode ? (msg) => this.debugLog(`[V2.79.05 map] ${msg}`) : null
     });
   }

   this.focusMode = "panel";
   this.panelOverlayActive = false;
   this.setFocusDim(true, true);

   // V2.78.05 geometry router: skewed panels may carry a proven four-corner polygon.
   // Build the overlay from its bounding box, then clip the canvas to the
   // fitted frame. Legacy/V73/V92 rectangles continue unchanged.
   const polygon=terminalRoute?null:this.panelPolygon(panel);
   const quad=panel._outline?null:polygon;
   const outline=panel._outline?polygon:null;
   let geom = { x: panel.x, y: panel.y, w: panel.w, h: panel.h };
   let clipPolygon = null;
   if (polygon) {
     const xs = polygon.map(p => p.x), ys = polygon.map(p => p.y);
     const qx0 = Math.max(0, Math.min(...xs)), qx1 = Math.min(1, Math.max(...xs));
     const qy0 = Math.max(0, Math.min(...ys)), qy1 = Math.min(1, Math.max(...ys));
     if (qx1-qx0 > .01 && qy1-qy0 > .01) {
       geom = { x: qx0, y: qy0, w: qx1-qx0, h: qy1-qy0 };
       clipPolygon = polygon.map(p => ({
         x: ((p.x-qx0)/(qx1-qx0))*100,
         y: ((p.y-qy0)/(qy1-qy0))*100
       }));
     }
   }

   const frameGeom={...geom};
   // These complete contour proofs already account for their owned balloons
   // and frame edges. A second margin heuristic could add a neighboring rail.
   const completeContour=heldSourceContour||(contours&&((panel._identitySource==='source-layout-frame')||(panel._identitySource==='structural-grid-frame'&&[21,22,23,24,25,26,34,35,36,40,41,42,43,44,46,75,76,77,78].includes(panel._structuralGridProof?.version))||(typeof PanelTerminalNativeReader!=='undefined'&&PanelTerminalNativeReader.completeSourceContour(this,panel))));
   const edgeSpill=(!completeContour&&typeof PanelEdgeSpill!=="undefined"&&PanelEdgeSpill.analyzeImage)?PanelEdgeSpill.analyzeImage(img,panel,this.debugMode?(msg)=>this.debugLog(`[edge-spill] ${msg}`):null):null;
   if(edgeSpill?.spills?.length){let x0=geom.x,y0=geom.y,x1=geom.x+geom.w,y1=geom.y+geom.h;for(const s of edgeSpill.spills){x0=Math.min(x0,s.box[0]);y0=Math.min(y0,s.box[1]);x1=Math.max(x1,s.box[2]);y1=Math.max(y1,s.box[3]);}geom={x:x0,y:y0,w:x1-x0,h:y1-y0};clipPolygon=null;if(this.debugMode)this.debugLog(`[edge-spill] preserving ${edgeSpill.spills.length} owned margin component(s)`);}

   // Reader repairs may recover a proven caption just outside the discovered
   // box. Include display-mask bounds in the canvas while retaining its proof.
   const cropContours=(terminalRoute?contours:this.displayPanelContours(panel,contours))||(['abutment-frame','bleed-strip-frame','terraced-frame','local-island-frame','matte-neighbor-frame','bordered-inset-frame','sloping-edge-frame','corner-rim-frame','terminal-rim-frame'].includes(panel._identitySource)&&outline?[outline]:null);
   let captionExpanded=false;
   if(contours&&cropContours&&(this._cropRepairCache?.get(panel)?.captionAddedPixels||this._longTailSpeechDisplay?.cache.get(panel)?.extended||this._columnSpeechDisplay?.cache.get(panel)?.extended || this._lateralCellDisplay?.cache.get(panel)?.extended || this._shortPaperCellsDisplay?.extended?.has(panel) || this._gradientResidualDisplay?.extended?.has(panel) || this._shortRowSpeechDisplay?.extended?.has(panel) || this._atomicBoundarySpeech?.extended?.has(panel) || this._gutterInkCap?.extended?.has(panel) || this._gutterCaptionBoundary?.extended?.has(panel)||(typeof PanelDetachedCaptions!=='undefined'&&PanelDetachedCaptions.extendsDisplay(this,panel,img))||(typeof PanelMatteTailSpeech!=='undefined'&&PanelMatteTailSpeech.extendsDisplay(this,panel,img)))){let x0=geom.x,y0=geom.y,x1=geom.x+geom.w,y1=geom.y+geom.h;
     for(const ring of cropContours)for(const p of ring){x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y);}
     captionExpanded=x0<geom.x-1e-9||y0<geom.y-1e-9||x1>geom.x+geom.w+1e-9||y1>geom.y+geom.h+1e-9;
     if(captionExpanded){geom={x:x0,y:y0,w:x1-x0,h:y1-y0};clipPolygon=null;}
   }

   // A source-replayed upper cell can shrink a previously broad group.
   const upperState=this._upperPaperSeparation;
   const upperBounds=upperState?.owners===this.currentPanels&&upperState.img===img
     ?upperState.bounds.get(panel):null;
   if(upperBounds)geom={...upperBounds};

   const sourceLeft = imgRect.left + geom.x * imgRect.width;
   const sourceTop = imgRect.top + geom.y * imgRect.height;
   const sourceW = Math.max(8, geom.w * imgRect.width);
   const sourceH = Math.max(8, geom.h * imgRect.height);

   const naturalW = Math.max(1, Math.round(geom.w * img.naturalWidth));
   const naturalH = Math.max(1, Math.round(geom.h * img.naturalHeight));
   const renderScale = Math.min(1, 3000 / Math.max(naturalW, naturalH));
   const canvasW = Math.max(1, Math.round(naturalW * renderScale));
   const canvasH = Math.max(1, Math.round(naturalH * renderScale));
   const sx = geom.x * img.naturalWidth;
   const sy = geom.y * img.naturalHeight;
   const sw = geom.w * img.naturalWidth;
   const sh = geom.h * img.naturalHeight;

   this.panelFocusMeta = {
     panel: { ...geom, _quad: quad || undefined, _outline: outline || undefined, _overlapProof: outline?panel._overlapProof:undefined, _occlusionProof: outline?panel._occlusionProof:undefined, _partitionProof: outline?panel._partitionProof:undefined, _matteOutlineProof: outline?panel._matteOutlineProof:undefined, _edgeSpillProof:edgeSpill||undefined, _edgeSpillFrame:edgeSpill?frameGeom:undefined },
     pageIndex: this.index
   };
   if(panel._identitySource==='structural-grid-frame'&&panel._structuralGridProof)Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'structural-grid-frame',_geometryOwner:panel._geometryOwner,_geometryType:panel._geometryType,_structuralGridProof:panel._structuralGridProof
   });
   if(outline&&panel._identitySource==='terminal-rim-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'terminal-rim-frame',_terminalProof:panel._terminalProof
   });
   if(outline&&panel._identitySource==='corner-rim-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'corner-rim-frame',_cornerProof:panel._cornerProof
   });
   if(outline&&panel._identitySource==='sloping-edge-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'sloping-edge-frame',_edgeCellProof:panel._edgeCellProof
   });
   if(outline&&panel._identitySource==='bordered-inset-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'bordered-inset-frame',_insetRimProof:panel._insetRimProof
   });
   if(outline&&panel._identitySource==='matte-neighbor-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'matte-neighbor-frame',_neighborProof:panel._neighborProof
   });
   if(outline&&panel._identitySource==='local-island-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'local-island-frame',_islandProof:panel._islandProof
   });
   if(outline&&panel._identitySource==='terraced-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'terraced-frame',_terraceProof:panel._terraceProof
   });
   if(outline&&panel._identitySource==='bleed-strip-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'bleed-strip-frame',_bleedStripProof:panel._bleedStripProof
   });
   if(outline&&panel._identitySource==='abutment-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'abutment-frame',_abutmentProof:panel._abutmentProof
   });
   if(contours&&panel._identitySource==='matte-cell-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'matte-cell-frame',_geometryOwner:'matte-cell-contours',_geometryType:'edge-connected-matte-cell',_contours:contours,_matteCellProof:panel._matteCellProof
   });
   else if(contours&&panel._identitySource==='curved-rim-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'curved-rim-frame',_contours:contours,_curvedRimProof:panel._curvedRimProof
   });
   else if(contours&&panel._identitySource==='inset-neighbor-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'inset-neighbor-frame',_contours:contours,_insetNeighborProof:panel._insetNeighborProof
   });
   else if(contours&&panel._identitySource==='rim-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'rim-frame',_contours:contours,_rimFrameProof:panel._rimFrameProof
   });
   else if(contours&&panel._identitySource==='structural-grid-frame')Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'structural-grid-frame',_contours:contours,_structuralGridProof:panel._structuralGridProof
   });
   else if(contours)Object.assign(this.panelFocusMeta.panel,{
     _identitySource:'composite-frame',_contours:contours,_compositeFrameProof:panel._compositeFrameProof
   });

   // Keep the issued source owner, not a copied proof, for later focus actions.
   // This holds the extraction mask; it does not certify scene completeness.
   if (heldSourceContour) this.panelFocusMeta.panel = panel;

   const overlay = document.createElement("div");
   overlay.className = "panel-focus-overlay";
   overlay.setAttribute("aria-hidden", "true");
   overlay.style.left = `${sourceLeft - stageRect.left}px`;
   overlay.style.top = `${sourceTop - stageRect.top}px`;
   overlay.style.width = `${sourceW}px`;
   overlay.style.height = `${sourceH}px`;
   if (clipPolygon) {
     const clip = `polygon(${clipPolygon.map(p=>`${p.x.toFixed(3)}% ${p.y.toFixed(3)}%`).join(',')})`;
     overlay.style.clipPath = clip;
     overlay.style.webkitClipPath = clip;
     overlay.dataset.geometry = outline?'outline':'quad';
     if (this.debugMode) this.debugLog(`[V105 geometry ${panel._geometryType || 'quad'}] polygon clip ${clip}`);
   }

   const canvas = document.createElement("canvas");
   canvas.width = canvasW;
   canvas.height = canvasH;
   canvas.style.width = "100%";
   canvas.style.height = "100%";
   canvas.getContext("2d").imageSmoothingEnabled = true;
   canvas.getContext("2d").imageSmoothingQuality = "high";
   const context=canvas.getContext("2d");

   if(contours){if(captionExpanded)Object.assign(this.panelFocusMeta.panel,{x:panel.x,y:panel.y,w:panel.w,h:panel.h});this.panelFocusMeta.cropContours=cropContours;}
   const frameRect=[[frameGeom.x,frameGeom.y],[frameGeom.x+frameGeom.w,frameGeom.y],[frameGeom.x+frameGeom.w,frameGeom.y+frameGeom.h],[frameGeom.x,frameGeom.y+frameGeom.h]].map(([x,y])=>({x,y}));
   const baseContours=cropContours||(edgeSpill?(polygon?[polygon]:[frameRect]):null),drawBase=()=>context.drawImage(img,sx,sy,sw,sh,0,0,canvasW,canvasH);
   if (panoramaRenderPlan) {
     const trace = rings => { context.beginPath();for(const ring of rings){ring.forEach((p,i)=>{const x=(p.x-geom.x)/geom.w*canvasW,y=(p.y-geom.y)/geom.h*canvasH;if(i)context.lineTo(x,y);else context.moveTo(x,y);});context.closePath();} };
     context.save();trace(panoramaRenderPlan.parentContours);context.clip('evenodd');drawBase();context.restore();
     context.save();trace(panoramaRenderPlan.exclusionContours);context.clip('evenodd');context.globalCompositeOperation='destination-out';context.fillStyle='#fff';context.fillRect(0,0,canvasW,canvasH);context.restore();
     overlay.style.boxShadow='none';canvas.style.filter='drop-shadow(0 5px 12px rgba(0,0,0,.42))';overlay.dataset.geometry='contours';
   } else if(baseContours){context.save();context.beginPath();for(const ring of baseContours){ring.forEach((p,i)=>{const x=(p.x-geom.x)/geom.w*canvasW,y=(p.y-geom.y)/geom.h*canvasH;if(i)context.lineTo(x,y);else context.moveTo(x,y);});context.closePath();}context.clip(cropContours?'evenodd':'nonzero');drawBase();context.restore();overlay.style.boxShadow='none';canvas.style.filter='drop-shadow(0 5px 12px rgba(0,0,0,.42))';overlay.dataset.geometry=cropContours?'contours':'frame-plus-spill';}else drawBase();
   if (insetPositiveRenderPlan) {
     let additionCanvas = null;
     try {
       additionCanvas = document.createElement("canvas");additionCanvas.width=canvasW;additionCanvas.height=canvasH;
       const additionContext=additionCanvas.getContext("2d");
       if (!additionContext) throw new Error("Optional inset addition context unavailable");
       additionContext.imageSmoothingEnabled=true;additionContext.imageSmoothingQuality="high";
       additionContext.beginPath();
       for (const ring of insetPositiveRenderPlan.additionContours) {
         ring.forEach((p,i)=>{const x=(p.x-geom.x)/geom.w*canvasW,y=(p.y-geom.y)/geom.h*canvasH;if(i)additionContext.lineTo(x,y);else additionContext.moveTo(x,y);});
         additionContext.closePath();
       }
       additionContext.clip('evenodd');additionContext.drawImage(img,sx,sy,sw,sh,0,0,canvasW,canvasH);
       // Admit only fully opaque addition raster cells whose destination is empty.
       // Never roundtrip or repaint existing pixels, including fractional alpha edges.
       if(canvas.width!==canvasW||canvas.height!==canvasH||additionCanvas.width!==canvasW||additionCanvas.height!==canvasH)throw new Error("Optional inset raster dimension mismatch");
       const runs=PanelInsetPositive179.opaqueEmptyRuns(
         context.getImageData(0,0,canvasW,canvasH).data,
         additionContext.getImageData(0,0,canvasW,canvasH).data,canvasW,canvasH);
       const matrix=context.getTransform();
       const identityTransform=matrix.a===1&&matrix.b===0&&matrix.c===0&&matrix.d===1&&matrix.e===0&&matrix.f===0;
       if (runs && runs.pixels && identityTransform && this.currentPanels === insetPositiveOwnerBank &&
           PanelInsetPositive179.validatePlan(insetPositiveRenderPlan,panel,img,insetPositiveOwnerBank)) {
         const copyPath=new Path2D();
         for(const [x,y,length] of runs.runs)copyPath.rect(x,y,length,1);
         context.save();
         try {
           context.clip(copyPath);context.globalCompositeOperation='source-over';context.globalAlpha=1;context.imageSmoothingEnabled=false;
           context.shadowColor='rgba(0,0,0,0)';context.shadowBlur=0;context.shadowOffsetX=0;context.shadowOffsetY=0;context.filter='none';
           context.drawImage(additionCanvas,0,0);
           this.panelFocusMeta.insetPositiveRenderPlan=insetPositiveRenderPlan;
         } finally { context.restore(); }
       }
     } catch (_) { /* Optional preparation failure leaves the original171 canvas untouched. */ }
     finally { if(additionCanvas)additionCanvas.width=additionCanvas.height=1; }
   }
   if(edgeSpill?.spills?.length){for(const spill of edgeSpill.spills)this.drawPanelEdgeSpill(context,img,geom,canvasW,canvasH,spill);overlay.dataset.geometry='edge-spill';}
   overlay.appendChild(canvas);

   const pagePad = Math.max(8, Math.min(18, Math.round(Math.min(imgRect.width, imgRect.height) * 0.018)));
   const availableW = Math.max(1, imgRect.width - pagePad * 2);
   const availableH = Math.max(1, imgRect.height - pagePad * 2);
   const fitScale = Math.min(availableW / sourceW, availableH / sourceH);
   const areaRatio = geom.w * geom.h;
   const pageSpanning = geom.w >= 0.86 || geom.h >= 0.86 || areaRatio >= 0.68;

   const sourceViewportFit = heldSourceContour && typeof PanelSourceGroupViewport !== 'undefined'
     ? PanelSourceGroupViewport.layout(this, geom, stageRect, sourceW, sourceH) : null;
   let targetScale;
   if (sourceViewportFit) {
     targetScale = sourceViewportFit.scale;
   } else if (pageSpanning) {
     targetScale = clamp(Math.min(1.08, fitScale), 1, 1.08);
   } else {
     targetScale = clamp(Math.min(fitScale * 0.94, 4.5), 1.08, 4.5);
   }

   const targetW = sourceW * targetScale;
   const targetH = sourceH * targetScale;
   const pageLeft = sourceViewportFit?.left ?? (imgRect.left + pagePad);
   const pageTop = sourceViewportFit?.top ?? (imgRect.top + pagePad);
   const pageRight = sourceViewportFit?.right ?? (imgRect.right - pagePad);
   const pageBottom = sourceViewportFit?.bottom ?? (imgRect.bottom - pagePad);
   const targetCenterX = sourceViewportFit?.centerX ?? (imgRect.left + imgRect.width / 2);
   const targetCenterY = sourceViewportFit?.centerY ?? (imgRect.top + imgRect.height / 2);
   const targetLeft = clamp(targetCenterX - targetW / 2, pageLeft, Math.max(pageLeft, pageRight - targetW));
   const targetTop = clamp(targetCenterY - targetH / 2, pageTop, Math.max(pageTop, pageBottom - targetH));
   const dx = targetLeft - sourceLeft;
   const dy = targetTop - sourceTop;

   this.els.stage.appendChild(overlay);
   this.els.panelOverlay = overlay;
   this.panelOverlayActive = true;
   if (sourceViewportFit) {
     overlay.dataset.sourceViewportFit = 'true';
     PanelSourceGroupViewport.bind(this, overlay, img, token);
   }
   this.els.viewport.classList.add("panel-focus-page-dimmed");

   const startTransform = "translate3d(0,0,0) scale(1)";
   const endTransform = `translate3d(${dx}px, ${dy}px, 0) scale(${targetScale})`;
   const zoomInDuration = 680;

   overlay.style.transition = "none";
   overlay.style.transform = startTransform;
   overlay.style.opacity = "1";
   overlay.style.boxShadow = "0 5px 16px rgba(0,0,0,.22)";
   overlay.style.setProperty("--panel-dx", `${dx}px`);
   overlay.style.setProperty("--panel-dy", `${dy}px`);
   overlay.style.setProperty("--panel-scale", `${targetScale}`);

   requestAnimationFrame(() => {
     if (token !== this.panelOverlayToken || !overlay.parentNode) return;

     const animation = overlay.animate(
       [
         {
           transform: startTransform,
           opacity: 1,
           boxShadow: "0 5px 16px rgba(0,0,0,.22)"
         },
         {
           transform: endTransform,
           opacity: 1,
           boxShadow: "0 18px 44px rgba(0,0,0,.58)"
         }
       ],
       {
         duration: zoomInDuration,
         easing: sourceViewportFit ? "cubic-bezier(0.2,0.8,0.2,1)" : "cubic-bezier(0.12,1.24,0.24,1)",
         fill: "forwards"
       }
     );

     overlay._panelZoomInAnimation = animation;

     animation.onfinish = () => {
       if (!overlay.parentNode) return;
       overlay.style.transform = endTransform;
       overlay.style.opacity = "1";
       overlay.style.boxShadow = "0 18px 44px rgba(0,0,0,.58)";
       animation.cancel();
       overlay._panelZoomInAnimation = null;
     };

     animation.oncancel = () => {
       overlay._panelZoomInAnimation = null;
     };
   });
 }
};

// Global clamp helper check
function clamp(val, min, max) {
 return Math.min(Math.max(val, min), max);
}

if(typeof PanelTailSpeech!=='undefined')PanelTailSpeech.installReader(Reader);

if(typeof PanelLongTailSpeech!=='undefined')PanelLongTailSpeech.installReader(Reader);

if(typeof PanelColumnSpeech!=='undefined')PanelColumnSpeech.installReader(Reader);

if(typeof PanelSplitCellCompletion!=='undefined')PanelSplitCellCompletion.installReader(Reader);

if(typeof PanelLateralCellCompletion!=="undefined")PanelLateralCellCompletion.installReader(Reader);

if(typeof PanelLandscapeUpperGroups!=="undefined")PanelLandscapeUpperGroups.installReader(Reader);

if(typeof PanelPaperContinuationGroups!=="undefined")PanelPaperContinuationGroups.installReader(Reader);

if(typeof PanelWidePaperRows!=="undefined")PanelWidePaperRows.installReader(Reader);

if(typeof PanelPaperEdgeGroups!=="undefined")PanelPaperEdgeGroups.installReader(Reader);

if(typeof PanelTrailingEdgeGroups!=="undefined")PanelTrailingEdgeGroups.installReader(Reader);

if(typeof PanelStableFrontierCells!=="undefined")PanelStableFrontierCells.installReader(Reader);

if(typeof PanelNeutralMatteGroups!=="undefined")PanelNeutralMatteGroups.installReader(Reader);

if(typeof PanelCompactDarkCells!=="undefined")PanelCompactDarkCells.installReader(Reader);

if(typeof PanelShortPaperCells!=="undefined")PanelShortPaperCells.installReader(Reader);


if(typeof PanelGradientResidualGroups!=="undefined")PanelGradientResidualGroups.installReader(Reader);

if(typeof PanelColorEnclosureGroups!=="undefined")PanelColorEnclosureGroups.installReader(Reader);
if(typeof PanelShortRowSpeech!=="undefined")PanelShortRowSpeech.installReader(Reader);

if(typeof PanelDialogueRowGroups!=="undefined")PanelDialogueRowGroups.installReader(Reader);

if(typeof PanelContinuationEnclosureGroups!=="undefined")PanelContinuationEnclosureGroups.installReader(Reader);

if(typeof PanelFirmEnclosureGroups!=="undefined")PanelFirmEnclosureGroups.installReader(Reader);

if(typeof PanelStrongContinuationGroups!=="undefined")PanelStrongContinuationGroups.installReader(Reader);

if(typeof PanelHighContrastEnclosures!=="undefined")PanelHighContrastEnclosures.installReader(Reader);
if(typeof PanelFocusedPaperCell!=="undefined")PanelFocusedPaperCell.installReader(Reader);

if(typeof PanelFocusedPaperContinuation!=='undefined')PanelFocusedPaperContinuation.installReader(Reader);

if(typeof PanelSaturatedFrontierCell!=='undefined')PanelSaturatedFrontierCell.installReader(Reader);
if(typeof PanelSaturatedRailCell!=='undefined')PanelSaturatedRailCell.installReader(Reader);

if(typeof PanelSaturatedRoundInset!=='undefined')PanelSaturatedRoundInset.installReader(Reader);

if(typeof PanelSaturatedTerminalCell!=='undefined')PanelSaturatedTerminalCell.installReader(Reader);
if(typeof PanelDetachedCaptions!=='undefined')PanelDetachedCaptions.installReader(Reader);

if(typeof PanelAtomicBoundarySpeech!=='undefined')PanelAtomicBoundarySpeech.installReader(Reader);

if(typeof PanelOrnateInset!=='undefined')PanelOrnateInset.installReader(Reader);

if(typeof PanelOrnateOwnership!=='undefined')PanelOrnateOwnership.installReader(Reader);

if(typeof PanelEnclosureRemainder!=='undefined')PanelEnclosureRemainder.installReader(Reader);

if(typeof PanelExcludedSpeech!=='undefined')PanelExcludedSpeech.installReader(Reader);
if(typeof PanelGutterTailSpeech!=='undefined')PanelGutterTailSpeech.installReader(Reader);

if(typeof PanelGutterInkCap!=='undefined')PanelGutterInkCap.installReader(Reader);

if(typeof PanelGutterCaptionBoundary!=='undefined')PanelGutterCaptionBoundary.installReader(Reader);



if(typeof PanelUpperPaperSeparation!=='undefined')PanelUpperPaperSeparation.installReader(Reader);

if(typeof PanelRoundAtomicInset!=='undefined')PanelRoundAtomicInset.installReader(Reader);

if(typeof PanelChromaticInsetClosure!=='undefined')PanelChromaticInsetClosure.installReader(Reader);


if(typeof PanelChromaticOcclusionCell!=='undefined')PanelChromaticOcclusionCell.installReader(Reader);


if(typeof PanelChromaticTaperCell!=='undefined')PanelChromaticTaperCell.installReader(Reader);


if(typeof PanelChromaticCompositionRemainder!=='undefined')PanelChromaticCompositionRemainder.installReader(Reader);


if(typeof PanelSharedRimPair!=='undefined')PanelSharedRimPair.installReader(Reader);


if(typeof PanelPaperResidualStrips!=='undefined')PanelPaperResidualStrips.installReader(Reader);


if(typeof PanelRoundSpeechInset!=='undefined')PanelRoundSpeechInset.installReader(Reader);


if(typeof PanelChromaticDialoguePair!=='undefined')PanelChromaticDialoguePair.installReader(Reader);
if(typeof PanelPageEdgeRailCell!=='undefined')PanelPageEdgeRailCell.installReader(Reader);

if(typeof PanelCappedRimCell!=='undefined')PanelCappedRimCell.installReader(Reader);

if(typeof PanelRoundedCrowdReader!=='undefined')PanelRoundedCrowdReader.installReader(Reader);

if(typeof PanelSharedSeamReader!=='undefined')PanelSharedSeamReader.installReader(Reader);

if(typeof PanelChromaticSidePortrait!=='undefined')PanelChromaticSidePortrait.installReader(Reader);

if(typeof PanelChromaticOpenScene!=='undefined')PanelChromaticOpenScene.installReader(Reader);

if(typeof PanelInkCornerPartition!=='undefined')PanelInkCornerPartition.installReader(Reader);

if(typeof PanelArticulatedRimCell!=='undefined')PanelArticulatedRimCell.installReader(Reader);

if(typeof PanelGradientInsetReader!=='undefined')PanelGradientInsetReader.installReader(Reader);

if(typeof PanelConnectedBoundaryReader!=='undefined')PanelConnectedBoundaryReader.installReader(Reader);

if(typeof PanelArticulatedUpperCell!=='undefined')PanelArticulatedUpperCell.installReader(Reader);

if(typeof PanelArticulatedExteriorCell!=='undefined')PanelArticulatedExteriorCell.installReader(Reader);
