/* r/PranjalSapkota: reusable Reddit-style image gallery.
 *
 * Data:   post.gallery = [{ src, alt, caption?, link? }, ...]
 *         link is a URL string, or { url, label } (label defaults to "Verify record").
 * Use:    RPS.gallery.html(items, { href, eager })  -> markup string (also registers the items)
 *         RPS.gallery.init(container)               -> wires every .gal inside container
 *         href  : when set (feed card), clicking the image itself opens that URL; arrows, dots and links never do.
 *         eager : load the first image right away instead of lazily.
 * Only the visible slide and its neighbours are fetched; the rest keep a data-src until needed.
 */
(function () {
  "use strict";
  var R = window.RPS, esc = R.esc, ico = R.ico;
  var I = window.RPS_I18N, T = I.t, TH = I.th;

  var uid = 0;
  var registry = {};

  function linkOf(it) {
    if (!it.link) return null;
    return typeof it.link === "string"
      ? { url: it.link, label: T("gallery.verify") }
      : { url: it.link.url, label: it.link.label || T("gallery.verify") };
  }

  function html(items, opts) {
    opts = opts || {};
    var n = items.length, id = "gal" + (++uid);
    registry[id] = items;
    var slides = items.map(function (it, i) {
      var img = i === 0
        ? '<img src="' + esc(it.src) + '" alt="' + esc(it.alt || "") + '" draggable="false" decoding="async"' + (opts.eager ? "" : ' loading="lazy"') + ">"
        : '<img data-src="' + esc(it.src) + '" alt="' + esc(it.alt || "") + '" draggable="false" decoding="async">';
      return '<li class="gal-slide" role="group" aria-roledescription="' + TH("gallery.slide") + '" aria-label="' + TH("gallery.slideOf", { i: i + 1, n: n }) + '"' + (i ? ' inert aria-hidden="true"' : "") + ">" + img + "</li>";
    }).join("");
    var dots = items.map(function () { return "<i></i>"; }).join("");
    return '<div class="gal' + (opts.href ? " gal--link" : "") + '" id="' + id + '" tabindex="0" role="group" aria-roledescription="' + TH("gallery.carousel") + '" aria-label="' + TH("gallery.label", { count: n }) + '"' +
      (opts.href ? ' data-href="' + esc(opts.href) + '"' : "") + ">" +
      '<div class="gal-frame">' +
      '<ul class="gal-track">' + slides + "</ul>" +
      '<button type="button" class="gal-nav gal-prev" aria-label="' + TH("gallery.prev") + '" tabindex="-1">' + ico("chevron", 22) + "</button>" +
      '<button type="button" class="gal-nav gal-next" aria-label="' + TH("gallery.next") + '" tabindex="-1">' + ico("chevron", 22) + "</button>" +
      '<span class="gal-count" aria-hidden="true"></span>' +
      '<div class="gal-dots" aria-hidden="true">' + dots + "</div>" +
      "</div>" +
      '<div class="gal-cap" hidden></div>' +
      '<span class="sr-only" aria-live="polite"></span>' +
      "</div>";
  }

  function init(root) {
    Array.prototype.forEach.call(root.querySelectorAll(".gal"), function (el) {
      if (!el.__gal) { el.__gal = true; setup(el, registry[el.id] || []); }
    });
  }

  function setup(el, data) {
    var frame = el.querySelector(".gal-frame");
    var track = el.querySelector(".gal-track");
    var slides = Array.prototype.slice.call(track.children);
    var prev = el.querySelector(".gal-prev"), next = el.querySelector(".gal-next");
    var count = el.querySelector(".gal-count"), cap = el.querySelector(".gal-cap"), live = el.querySelector(".sr-only");
    var dots = Array.prototype.slice.call(el.querySelectorAll(".gal-dots i"));
    var n = slides.length, cur = 0, href = el.getAttribute("data-href"), navHadFocus = false;

    function load(i) {
      var im = slides[i] && slides[i].querySelector("img[data-src]");
      if (im) { im.src = im.getAttribute("data-src"); im.removeAttribute("data-src"); }
    }
    function warm() { load(cur); load(cur + 1); load(cur - 1); }

    function setCaption(i) {
      var it = data[i] || {}, lk = linkOf(it), s = "";
      if (it.caption) s += '<span class="gal-cap-text">' + esc(it.caption) + "</span>";
      if (lk) s += '<a class="gal-cap-link" href="' + esc(lk.url) + '" target="_blank" rel="noopener noreferrer">' + esc(lk.label) + " " + ico("external", 13) + "</a>";
      cap.innerHTML = s;
      cap.hidden = !s;
    }

    function render(announce) {
      track.style.transform = "translate3d(" + (-cur * 100) + "%,0,0)";
      slides.forEach(function (s, i) {
        if (i === cur) { s.removeAttribute("inert"); s.removeAttribute("aria-hidden"); }
        else { s.setAttribute("inert", ""); s.setAttribute("aria-hidden", "true"); }
      });
      dots.forEach(function (d, i) { d.className = i === cur ? "on" : ""; });
      count.textContent = I.num(cur + 1) + "/" + I.num(n);
      prev.hidden = cur === 0;
      next.hidden = cur === n - 1;
      /* the arrow that had focus just disappeared: keep keyboard control on the gallery */
      if (navHadFocus && (document.activeElement === document.body || document.activeElement.hidden)) el.focus({ preventScroll: true });
      navHadFocus = false;
      setCaption(cur);
      warm();
      if (announce) live.textContent = T("gallery.live", { i: cur + 1, n: n }) + (data[cur] && data[cur].caption ? ": " + data[cur].caption : "");
    }

    function go(i) {
      i = Math.max(0, Math.min(n - 1, i));
      var changed = i !== cur;
      cur = i;
      render(changed);
    }

    function nav(d) {
      return function () {
        navHadFocus = document.activeElement === prev || document.activeElement === next;
        go(cur + d);
      };
    }
    prev.addEventListener("click", nav(-1));
    next.addEventListener("click", nav(1));

    el.addEventListener("keydown", function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.target.closest("a")) return;
      var k = e.key;
      if (k === "ArrowLeft") go(cur - 1);
      else if (k === "ArrowRight") go(cur + 1);
      else if (k === "Home") go(0);
      else if (k === "End") go(n - 1);
      else return;
      e.preventDefault();
    });

    /* Fetch the neighbours as soon as someone engages with the gallery. */
    ["pointerenter", "focusin", "pointerdown"].forEach(function (t) { el.addEventListener(t, warm, { passive: true }); });

    /* ---- swipe (touch / pen). Vertical movement stays native thanks to touch-action: pan-y. ---- */
    var st = null, suppress = false;
    frame.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" || !e.isPrimary || n < 2 || e.target.closest(".gal-nav")) return;
      st = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, drag: false };
    });
    frame.addEventListener("pointermove", function (e) {
      if (!st || e.pointerId !== st.id) return;
      var dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.drag) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx)) { st = null; return; } /* vertical intent: leave it to the page */
        st.drag = true;
        try { frame.setPointerCapture(e.pointerId); } catch (err) { /* not capturable: fine */ }
        track.classList.add("is-dragging");
      }
      var w = frame.clientWidth || 1;
      if ((cur === 0 && dx > 0) || (cur === n - 1 && dx < 0)) dx *= 0.3; /* rubber-band at the ends */
      st.dx = dx;
      track.style.transform = "translate3d(" + (-cur * w + dx) + "px,0,0)";
    });
    function endDrag(e, cancelled) {
      if (!st || e.pointerId !== st.id) return;
      var s = st; st = null;
      if (!s.drag) return;
      track.classList.remove("is-dragging");
      try { frame.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
      var w = frame.clientWidth || 1, dx = s.dx, v = Math.abs(dx) / Math.max(1, e.timeStamp - s.t), to = cur;
      if (!cancelled && (Math.abs(dx) > Math.max(40, w * 0.18) || (v > 0.5 && Math.abs(dx) > 20))) to = dx < 0 ? cur + 1 : cur - 1;
      suppress = true; /* a swipe must never count as a click on the image */
      setTimeout(function () { suppress = false; }, 350);
      go(to);
    }
    frame.addEventListener("pointerup", function (e) { endDrag(e, false); });
    frame.addEventListener("pointercancel", function (e) { endDrag(e, true); });

    /* ---- feed card: the image itself opens the post; arrows and links never do ---- */
    if (href) {
      frame.addEventListener("click", function (e) {
        if (suppress || e.target.closest(".gal-nav")) return;
        if (e.ctrlKey || e.metaKey || e.shiftKey) window.open(href, "_blank", "noopener");
        else location.href = href;
      });
    }
    el.addEventListener("dragstart", function (e) { e.preventDefault(); });

    render(false);
  }

  R.gallery = { html: html, init: init };
})();
