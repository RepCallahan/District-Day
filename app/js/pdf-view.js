/* v28.5: shows a PDF inside the app's document viewer (used for Dropbox links; v28.6: also signed copies, handed over as bytes).
   The file goes straight from Dropbox to the phone; nothing is stored.
   Pages are drawn with PDF.js (js/pdfjs), loaded only when a PDF is opened.
   Pinch, double tap, or the − and + buttons to zoom. Same idea as js/pdf-view.js in the Office Hub, made for touch. */
(function () {
  'use strict';
  var LIB = document.currentScript.src.replace(/[^\/]*$/, '') + 'pdfjs/';
  var MAX_WIDTH = 1000;     // widest a page is shown before zooming (iPad)
  var GAP = 8;              // space around pages; it grows with the zoom, so a zoom keeps its place exactly
  var MAX_ZOOM = 4, TAP_ZOOM = 2.5;
  var MAX_PIXELS = 8000000; // per page: iPhone runs out of drawing memory above this with several pages near
  var current = null;

  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt) n.textContent = txt;
    return n;
  }
  function button(cls, txt, fn) {
    var b = el('button', cls, txt);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }

  function close() {
    var v = current;
    current = null;
    if (!v) return;
    v.abort.abort();
    if (v.seen) v.seen.disconnect();
    (v.sheets || []).forEach(release);
    if (v.task) v.task.destroy();
    v.box.hidden = true;
    v.box.textContent = '';
  }

  function fail(v, url, link, why) {
    if (current !== v) return;
    var m = el('div', 'pdf-note');
    if (why === 'connection') {
      m.appendChild(el('strong', null, 'This document didn’t load.'));
      m.appendChild(el('p', null, 'Check your connection and try again.'));
      m.appendChild(button('btn primary', 'Try again', function () { open(v.box, url, link); }));
    } else {
      m.appendChild(el('strong', null, 'This document can’t be shown here.'));
      if (!link) {   // v28.6: a signed copy
        m.appendChild(el('p', null, 'You can still open it with Save or share.'));
        v.box.textContent = '';
        v.box.appendChild(m);
        return;
      }
      m.appendChild(el('p', null, why === 'link' ? 'The Dropbox link may be limited to certain people, or it may have been removed.' : 'You can still read it in Dropbox.'));
      var a = el('a', 'btn primary', 'Open in Dropbox');
      a.href = link; a.target = '_blank'; a.rel = 'noopener noreferrer';
      m.appendChild(a);
    }
    v.box.textContent = '';
    v.box.appendChild(m);
  }

  function isPdf(bytes) {
    return String.fromCharCode.apply(null, bytes.subarray(0, 1024)).indexOf('%PDF-') >= 0;
  }

  /* url: an address to read the PDF from, or the PDF itself (bytes) */
  function open(box, url, link) {
    close();
    var v = current = { box: box, abort: new AbortController(), zoom: 1 }, why = 'connection';
    box.hidden = false;
    box.textContent = '';
    box.appendChild(el('div', 'pdf-note', 'Opening document…'));
    var lib = import(LIB + 'pdf.min.mjs');
    var file = url instanceof Uint8Array ? Promise.resolve(url.slice()) : fetch(url, { signal: v.abort.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (r) {
      if (!r.ok) { why = r.status >= 500 ? 'connection' : 'link'; throw new Error('HTTP ' + r.status); }
      return r.arrayBuffer();
    });
    return Promise.all([lib, file]).then(function (got) {
      if (current !== v) return;
      var bytes = new Uint8Array(got[1]);
      why = 'link';
      if (!isPdf(bytes)) throw new Error('not a PDF');   // a sign-in or password page
      why = 'file';
      got[0].GlobalWorkerOptions.workerSrc = LIB + 'pdf.worker.min.mjs';
      v.task = got[0].getDocument({ data: bytes, standardFontDataUrl: LIB + 'standard_fonts/', wasmUrl: LIB + 'wasm/' });
      return v.task.promise.then(function (doc) { return show(v, doc); });
    }).catch(function () { fail(v, url, link, why); });
  }

  function draw(v, s) {
    if (!s.near || s.drawn === s.width) return;
    if (s.job) s.job.cancel();
    var base = s.page.getViewport({ scale: 1 });
    var scale = Math.min(s.width / base.width * (window.devicePixelRatio || 1), Math.sqrt(MAX_PIXELS / (base.width * base.height)));
    var view = s.page.getViewport({ scale: scale });
    var fresh = document.createElement('canvas');   // drawn aside, so the page never flashes blank
    fresh.width = Math.floor(view.width);
    fresh.height = Math.floor(view.height);
    var width = s.width, job = s.job = s.page.render({ canvas: fresh, viewport: view });
    job.promise.then(function () {
      if (current === v && s.job === job) {
        s.job = null;
        s.canvas.width = fresh.width;
        s.canvas.height = fresh.height;
        s.canvas.getContext('2d').drawImage(fresh, 0, 0);
        s.drawn = width;
      }
      fresh.width = fresh.height = 0;   // iPhone frees the memory right away
    }).catch(function () { if (s.job === job) s.job = null; });
  }
  function release(s) {   // free the memory of pages far from view
    if (s.job) { s.job.cancel(); s.job = null; }
    s.drawn = 0;
    s.canvas.width = s.canvas.height = 1;
  }

  function show(v, doc) {
    var jobs = [];
    for (var i = 1; i <= doc.numPages; i++) jobs.push(doc.getPage(i));
    return Promise.all(jobs).then(function (pages) {
      if (current !== v) return;
      var view = el('div', 'pdf-scroll'), inner = el('div', 'pdf-pages');
      view.tabIndex = 0;
      view.appendChild(inner);
      v.sheets = pages.map(function (page, n) {
        var c = el('canvas', 'pdf-page');
        c.setAttribute('role', 'img');
        c.setAttribute('aria-label', 'Page ' + (n + 1) + ' of ' + pages.length);
        inner.appendChild(c);
        return { page: page, canvas: c, near: false, drawn: 0, job: null };
      });
      var bar = el('div', 'pdf-zoom');
      [['−', 'Zoom out', 1 / 1.5], ['+', 'Zoom in', 1.5]].forEach(function (z) {
        var b = button('', z[0], function () { zoomAt(v.zoom * z[2], view.clientWidth / 2, view.clientHeight / 2); });
        b.setAttribute('aria-label', z[1]);
        bar.appendChild(b);
      });
      bar.addEventListener('touchend', function (e) { e.stopPropagation(); });   // quick taps on + and − all count (index.html drops the second of two fast taps)
      v.box.textContent = '';
      v.box.appendChild(view);
      v.box.appendChild(bar);

      function layout() {
        var fit = Math.min(MAX_WIDTH, view.clientWidth - 2 * GAP), z = v.zoom;
        inner.style.width = view.clientWidth * z + 'px';
        inner.style.paddingTop = GAP * z + 'px';
        v.sheets.forEach(function (s) {
          var base = s.page.getViewport({ scale: 1 });
          s.width = Math.max(100, fit * z);
          s.canvas.style.width = s.width + 'px';
          s.canvas.style.height = s.width * base.height / base.width + 'px';
          s.canvas.style.marginBottom = GAP * z + 'px';
          draw(v, s);
        });
      }
      function limit(z) { return Math.min(MAX_ZOOM, Math.max(1, z)); }
      /* zoom so that the content point (px, py) ends up at (x, y) on the screen */
      function place(z, px, py, x, y) {
        var k = z / v.zoom;
        v.zoom = z;
        inner.style.transform = '';
        layout();
        view.scrollLeft = px * k - x;
        view.scrollTop = py * k - y;
      }
      function zoomAt(z, x, y) { place(limit(z), view.scrollLeft + x, view.scrollTop + y, x, y); }

      /* two fingers: stretch the drawn pages while pinching, redraw them sharp at the end */
      var pinch = null, tap = null, down = null;
      function spread(e) {
        var a = e.touches[0], b = e.touches[1], r = view.getBoundingClientRect();
        return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top };
      }
      view.addEventListener('touchstart', function (e) {
        if (e.touches.length === 2) {
          if (e.cancelable) e.preventDefault();
          var p = spread(e);
          pinch = { d: p.d, px: view.scrollLeft + p.x, py: view.scrollTop + p.y, x: p.x, y: p.y, z: v.zoom };
          down = tap = null;
        } else if (e.touches.length === 1) {
          down = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
        }
      }, { passive: false });
      view.addEventListener('touchmove', function (e) {
        if (!pinch || e.touches.length < 2) return;
        if (e.cancelable) e.preventDefault();
        var p = spread(e), z = limit(v.zoom * p.d / pinch.d), k = z / v.zoom;
        pinch.z = z; pinch.x = p.x; pinch.y = p.y;
        inner.style.transform = 'translate(' + (p.x + view.scrollLeft - pinch.px * k) + 'px,' + (p.y + view.scrollTop - pinch.py * k) + 'px) scale(' + k + ')';
      }, { passive: false });
      function lift(e) {
        if (pinch) {
          if (e.touches.length < 2) { var q = pinch; pinch = null; place(q.z, q.px, q.py, q.x, q.y); }
          return;
        }
        var t = e.changedTouches[0], now = Date.now();
        var still = e.type === 'touchend' && down && now - down.t < 300 && Math.hypot(t.clientX - down.x, t.clientY - down.y) < 10;
        down = null;
        if (!still) { tap = null; return; }
        if (tap && now - tap.t < 350 && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) < 40) {
          var r = view.getBoundingClientRect();
          tap = null;
          zoomAt(v.zoom > 1.05 ? 1 : TAP_ZOOM, t.clientX - r.left, t.clientY - r.top);
        } else tap = { x: t.clientX, y: t.clientY, t: now };
      }
      view.addEventListener('touchend', lift);
      view.addEventListener('touchcancel', lift);

      layout();
      v.seen = new IntersectionObserver(function (list) {
        list.forEach(function (e) {
          var s = v.sheets.filter(function (x) { return x.canvas === e.target; })[0];
          s.near = e.isIntersecting;
          if (s.near) draw(v, s); else release(s);
        });
      }, { root: view, rootMargin: '600px 0px' });
      v.sheets.forEach(function (s) { v.seen.observe(s.canvas); });
      v.resize = function () {   // phone turned: stay at the same place
        var part = view.scrollTop / view.scrollHeight;
        layout();
        view.scrollTop = part * view.scrollHeight;
      };
    });
  }

  var timer = null;
  window.addEventListener('resize', function () {
    clearTimeout(timer);
    timer = setTimeout(function () { if (current && current.resize) current.resize(); }, 150);
  });

  window.PdfView = { open: open, close: close };
})();
