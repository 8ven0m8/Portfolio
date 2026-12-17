/* r/PranjalSapkota: feed page. Sort tabs, flair chips, search filter, post cards. */
window.RPS_DATA.then(function () {
  "use strict";
  var R = window.RPS, $ = R.$, esc = R.esc, ico = R.ico;
  var POSTS = window.POSTS, FLAIRS = window.FLAIRS;
  var SORTS = [["hot", "Hot", "flame"], ["new", "New", "sparkle"], ["top", "Top", "top"]];

  R.boot();

  var params = new URLSearchParams(location.search);
  var state = {
    sort: SORTS.some(function (s) { return s[0] === params.get("sort"); }) ? params.get("sort") : "hot",
    flair: FLAIRS.indexOf(params.get("flair")) > -1 ? params.get("flair") : "",
    q: params.get("q") || ""
  };

  function countComments(list) {
    return (list || []).reduce(function (n, c) { return n + 1 + countComments(c.r); }, 0);
  }
  function haystack(p) {
    if (!p._hay) p._hay = [p.title, p.flair, (p.tags || []).join(" "), R.stripTags(p.body)].join(" ").toLowerCase();
    return p._hay;
  }
  var V = window.RPS_VOTES;
  function commentTotal(p) { return countComments(p.comments) + V.realComments(p.id); }

  function visiblePosts() {
    var tokens = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    var list = POSTS.filter(function (p) {
      if (state.flair && p.flair !== state.flair) return false;
      var h = haystack(p);
      return tokens.every(function (t) { return h.indexOf(t) > -1; });
    });
    list.sort(function (a, b) {
      if (!tokens.length && a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (state.sort === "new") return b.date.localeCompare(a.date);
      if (state.sort === "top") return V.score("p:" + b.id, b.votes) - V.score("p:" + a.id, a.votes);
      return a.hotRank - b.hotRank;
    });
    return list;
  }

  function cardHTML(p) {
    var href = "post.html?id=" + encodeURIComponent(p.id);
    var h = '<article class="post-card' + (p.pinned ? " is-pinned" : "") + '">' +
      '<div class="pc-head">' + R.avatar("u/8ven0m8", 24) +
      '<a class="pc-sub" href="index.html">u/8ven0m8</a>' +
      (p.dateLabel ? '<span class="sep">&bull;</span><span class="muted">' + esc(p.dateLabel) + "</span>" : "") +
      (p.pinned ? '<span class="pin-badge">' + ico("pin", 14) + "Pinned by moderators</span>" : "") +
      "</div>" +
      '<h2 class="pc-title"><a class="stretched" href="' + href + '">' + esc(p.title) + "</a></h2>" +
      '<button type="button" class="flair" data-f="' + p.flair + '" data-flair-filter="' + p.flair + '" aria-label="Show only ' + p.flair + ' posts">' + esc(p.flair) + "</button>";
    if (p.gallery && p.gallery.length) {
      h += '<div class="media-gal">' + R.gallery.html(p.gallery, { href: href }) + "</div>";
    } else if (p.image) {
      h += '<div class="media"><img class="media-bg" src="' + p.image + '" alt="" aria-hidden="true" loading="lazy"><img src="' + p.image + '" alt="' + esc(p.imageAlt || "") + '" loading="lazy"></div>';
    } else {
      var snip = R.stripTags(p.body).replace(/\s+/g, " ").trim();
      h += '<p class="pc-snippet">' + esc(snip.length > 260 ? snip.slice(0, 257).replace(/\s+\S*$/, "") + "..." : snip) + "</p>";
    }
    var cc = commentTotal(p);
    h += '<div class="pc-actions">' + R.voteHTML("p:" + p.id, p.votes) +
      '<a class="pill" href="' + href + '#comments" aria-label="' + cc + ' comments">' + ico("comment", 18) + '<span data-cc="' + esc(p.id) + '">' + cc + "</span></a>" +
      '<button type="button" class="pill" data-share="' + p.id + '" aria-label="Share: copy link">' + ico("share", 18) + "<span>Share</span></button></div></article>";
    return "<li>" + h + "</li>";
  }

  function renderControls() {
    $("#sorts").innerHTML = SORTS.map(function (s) {
      return '<button type="button" class="sort-btn" data-sort="' + s[0] + '" aria-pressed="' + (state.sort === s[0]) + '">' + ico(s[2], 18) + "<span>" + s[1] + "</span></button>";
    }).join("");
    $("#chips").innerHTML = FLAIRS.map(function (f) {
      return '<button type="button" class="chip" data-f="' + f + '" data-chip="' + f + '" aria-pressed="' + (state.flair === f) + '"><span class="flair-dot" data-f="' + f + '"></span>' + f + "</button>";
    }).join("");
  }

  function render() {
    var list = visiblePosts();
    $("#feed").innerHTML = list.map(cardHTML).join("");
    R.gallery.init($("#feed"));
    renderControls();
    R.setRailActive(state.flair);

    var note = $("#resultNote"), parts = [];
    if (state.q) parts.push("\u201C" + esc(state.q) + "\u201D");
    if (state.flair) parts.push("flair " + esc(state.flair));
    if (parts.length && list.length) {
      note.innerHTML = '<span>Showing ' + list.length + (list.length === 1 ? " post" : " posts") + " for " + parts.join(" in ") + '</span><button type="button" class="link-btn" data-clear>Clear filters</button>';
      note.hidden = false;
    } else { note.hidden = true; note.textContent = ""; }

    var empty = $("#empty");
    empty.hidden = list.length > 0;
    if (!list.length) {
      empty.innerHTML = '<div class="empty-ico">' + ico("search", 40) + '</div><h2>No posts match' + (state.q ? " \u201C" + esc(state.q) + "\u201D" : "") + '</h2><p>Try a different search, or clear the filters.</p><button type="button" class="btn primary" data-clear>Clear filters</button>';
    }

    var u = new URLSearchParams();
    if (state.sort !== "hot") u.set("sort", state.sort);
    if (state.flair) u.set("flair", state.flair);
    if (state.q) u.set("q", state.q);
    var qs = u.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
    document.title = state.flair ? state.flair + " posts · r/PranjalSapkota" : "r/PranjalSapkota";
  }

  function setSearchBox(v) {
    var i = $("#searchInput");
    i.value = v;
    $("#searchClear").hidden = !v;
  }

  document.addEventListener("click", function (e) {
    var s = e.target.closest("[data-sort]");
    if (s) { state.sort = s.getAttribute("data-sort"); render(); return; }
    var c = e.target.closest("[data-chip], [data-flair-filter]");
    if (c) {
      var f = c.getAttribute("data-chip") || c.getAttribute("data-flair-filter");
      state.flair = state.flair === f && c.hasAttribute("data-chip") ? "" : f;
      render(); return;
    }
    if (e.target.closest("[data-clear]")) { state.q = ""; state.flair = ""; setSearchBox(""); render(); return; }
    var n = e.target.closest("#rail [data-nav]");
    if (n) {
      e.preventDefault();
      state.flair = n.getAttribute("data-flair") || "";
      state.q = ""; setSearchBox("");
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    var logo = e.target.closest("a.logo, a.pc-sub");
    if (logo) { e.preventDefault(); state.q = ""; state.flair = ""; state.sort = "hot"; setSearchBox(""); render(); window.scrollTo({ top: 0, behavior: "smooth" }); }
  });
  document.addEventListener("rps:search", function (e) { state.q = e.detail.trim(); render(); });
  document.addEventListener("rps:setsearch", function (e) { state.q = e.detail; setSearchBox(e.detail); render(); });

  setSearchBox(state.q);
  render();

  /* Real scores and comment counts: ONE request for the whole feed (RPC feed_stats), then patch the cards in place. */
  function paintCounts() {
    POSTS.forEach(function (p) {
      var el = document.querySelector('[data-cc="' + p.id + '"]');
      if (!el) return;
      var n = commentTotal(p);
      el.textContent = n;
      el.parentNode.setAttribute("aria-label", n + " comments");
    });
  }
  function loadStats() {
    V.loadFeed().then(function (ok) {
      if (!ok) return;
      paintCounts();
      if (state.sort === "top") render();   // Top is ordered by the combined score
    });
  }
  loadStats();
  V.watch(loadStats);
});
