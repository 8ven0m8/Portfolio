/* r/PranjalSapkota: single post page (/p/<slug>/, or post.html?id=<slug>). */
window.RPS_DATA.then(function () {
  "use strict";
  var R = window.RPS, $ = R.$, esc = R.esc, ico = R.ico;
  var T = window.RPS_I18N.t, TH = window.RPS_I18N.th, NUM = window.RPS_I18N.num;
  var POSTS = window.POSTS;

  R.boot();
  R.setRailActive("");

  var id = window.RPS_POST.current();
  var post = POSTS.filter(function (p) { return p.id === id; })[0];
  var main = $("#main");

  function countComments(list) {
    return (list || []).reduce(function (n, c) { return n + 1 + countComments(c.r); }, 0);
  }

  if (!post) {
    if ($(".prerender", main)) return;   // a /p/ page newer or older than posts.json: its own copy of the post beats "not found"
    document.title = T("post.notFoundTitle");
    main.innerHTML = '<div class="empty"><div class="empty-ico">' + ico("search", 40) + "</div><h1>" + TH("post.notFound") + "</h1><p>" + TH("post.notFoundHint") + '</p><a class="btn primary" href="index.html">' + TH("nav.backToSub") + "</a></div>";
    return;
  }

  function isExternal(u) { return /^https?:/.test(u) || /\.pdf$/i.test(u); }

  function commentHTML(c, path) {
    var key = "s:" + post.id + ":" + path;
    var kids = (c.r || []).map(function (k, i) { return commentHTML(k, path + "." + i); }).join("");
    var n = countComments(c.r);
    var op = R.bareName(c.a).toLowerCase() === R.bareName(post.author).toLowerCase();   // OP = the post's author (the data's "op" flag is no longer needed)
    var mod = R.isMod(c.a);
    return '<div class="comment" id="c-' + path.replace(/\./g, "-") + '" data-seed="' + key.slice(2) + '">' +
      '<div class="c-side">' + R.avatar(c.a, 28) + '<button type="button" class="c-line" data-collapse aria-label="' + TH("comment.collapse") + '" aria-expanded="true"></button></div>' +
      '<div class="c-main">' +
      '<div class="c-head"><span class="c-author' + (op ? " is-op" : "") + '">' + esc(c.a) + "</span>" + (op ? '<span class="op-badge" title="' + TH("comment.opTitle") + '">' + TH("comment.op") + "</span>" : "") + (mod ? '<span class="mod-badge" title="' + TH("comment.modTitle") + '">' + TH("comment.mod") + "</span>" : "") +
      '<button type="button" class="c-expand" data-collapse aria-label="' + TH("comment.expand") + '">' + ico("chevron", 14) + (n ? "<span>" + TH("comment.replies", { count: n }) + "</span>" : "") + "</button></div>" +
      '<div class="c-body">' + window.RPS_POST.relink(c.b) + "</div>" +
      '<div class="c-actions">' + R.voteHTML(key, c.v) +
      (R.auth.enabled ? '<button type="button" class="pill" data-act="reply" data-ref="s:' + key.slice(2) + '">' + ico("comment", 18) + "<span>" + TH("comment.reply") + "</span></button>" : "") +
      '<button type="button" class="pill" data-share="' + post.id + '">' + ico("share", 18) + "<span>" + TH("share.label") + "</span></button></div>" +
      '<div class="c-kids">' + kids + "</div></div></div>";
  }

  var total = countComments(post.comments);
  var h = '<header class="post-head">' +
    '<a class="ph-back" href="index.html" aria-label="' + TH("nav.backToSub") + '">' + ico("back", 20) + "</a>" +
    '<a class="ph-icon" href="index.html" tabindex="-1" aria-hidden="true">' + R.avatar("r/PranjalSapkota", 32) + "</a>" +
    '<div class="ph-meta"><p class="ph-l1"><a class="pc-sub" href="index.html">r/PranjalSapkota</a>' +
    (post.dateLabel ? '<span class="sep">&bull;</span><span class="muted ph-date">' + esc(R.dateLabel(post.dateLabel)) + "</span>" : "") +
    (post.pinned ? '<span class="pin-badge" title="' + TH("post.pinned") + '">' + ico("pin", 14) + '<span class="pin-txt">' + TH("post.pinned") + "</span></span>" : "") + "</p>" +
    R.authorHTML(post.author, "ph-user") + "</div>" +
    '<div class="more ph-more"><button type="button" class="ph-dots" id="postMoreBtn" aria-label="' + TH("menu.more") + '" aria-haspopup="true" aria-expanded="false" aria-controls="postMoreMenu">' + ico("dots", 20) + "</button>" +
    '<div class="menu" id="postMoreMenu" hidden>' +
    '<button type="button" class="nav-item" data-share="' + post.id + '">' + ico("share", 20) + "<span>" + TH("post.copyLink") + "</span></button>" +
    '<button type="button" class="nav-item only-narrow" data-about-toggle aria-expanded="false" aria-controls="sidebar">' + ico("explore", 20) + "<span>" + TH("post.aboutSub") + "</span></button>" +
    "</div></div></header>";

  h += '<article class="post-full">' +
    "<h1>" + esc(post.title) + "</h1>" +
    '<a class="flair" data-f="' + post.flair + '" href="index.html?flair=' + post.flair + '">' + esc(R.flairLabel(post.flair)) + "</a>" +
    '<div class="post-body">' + window.RPS_POST.relink(post.body) + "</div>";

  if (post.gallery && post.gallery.length) {
    h += '<div class="media-gal">' + R.gallery.html(post.gallery, { eager: true }) + "</div>";
  } else if (post.image) {
    h += '<div class="media full"><img class="media-bg" src="' + post.image + '" alt="" aria-hidden="true"><img src="' + post.image + '" alt="' + esc(post.imageAlt || "") + '"></div>';
  }

  if (post.links && post.links.length) {
    h += '<div class="post-links"><h2>' + TH("post.links") + "</h2><ul>" + post.links.map(function (l) {
      return '<li><a class="btn secondary" href="' + l.url + '"' + (isExternal(l.url) ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + ico("external", 16) + "<span>" + esc(l.label) + "</span></a></li>";
    }).join("") + "</ul></div>";
  }
  if (post.tags && post.tags.length) {
    h += '<ul class="post-tags" aria-label="' + TH("post.tags") + '">' + post.tags.map(function (t) {
      return '<li><a class="tag" href="index.html?q=' + encodeURIComponent(t) + '">' + esc(t) + "</a></li>";
    }).join("") + "</ul>";
  }
  h += '<div class="pc-actions">' + R.voteHTML("p:" + post.id, post.votes) +
    '<a class="pill" href="' + location.pathname + location.search + '#comments" aria-label="' + esc(T("comments.count", { count: total })) + '">' + ico("comment", 18) + '<span id="postCommentCount">' + NUM(total) + "</span></a>" +
    '<button type="button" class="pill" data-share="' + post.id + '">' + ico("share", 18) + "<span>" + TH("share.label") + "</span></button></div></article>";

  h += '<section id="comments" class="comments" aria-labelledby="commentsTitle">' +
    '<div id="composerSlot"></div>' +
    '<h2 id="commentsTitle" class="comments-title">' + TH("comments.count", { count: total }) + "</h2>" +
    (post.comments || []).map(function (c, i) { return commentHTML(c, String(i)); }).join("") +
    '<div class="real-kids" id="realTop"></div></section>';

  main.innerHTML = h;
  R.gallery.init(main);
  window.RPS_COMMENTS.mountThread(post, total);   // js/comments.js: composer + real comments + vote totals, on top of the seed ones above

  document.title = T("post.title", { title: post.title });
  /* The /p/ pages ship these tags already; post.html?id= gets them here, with the /p/ page as canonical. */
  if (!document.body.hasAttribute("data-post-id")) {
    var desc = R.stripTags(post.body).replace(/\s+/g, " ").trim().slice(0, 155);
    var md = document.querySelector('meta[name="description"]');
    if (md) md.setAttribute("content", desc);
    var og = document.querySelector('meta[property="og:title"]');
    if (og) og.setAttribute("content", post.title);
    var canon = document.createElement("link");
    canon.rel = "canonical";
    canon.href = "https://pranjalsapkota.com.np" + window.RPS_POST.url(post.id);
    document.head.appendChild(canon);
  }

  /* "..." post menu: same disclosure pattern as the top bar's "..." (closes on outside click / Escape / item click). */
  (function () {
    var btn = $("#postMoreBtn"), menu = $("#postMoreMenu");
    function set(open) { menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); }
    btn.addEventListener("click", function (e) { e.stopPropagation(); set(menu.hidden); });
    menu.addEventListener("click", function (e) { if (e.target.closest("a, button")) set(false); });
    document.addEventListener("click", function (e) { if (!menu.hidden && !e.target.closest(".ph-more")) set(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !menu.hidden) { set(false); btn.focus(); } });
  })();

  main.addEventListener("click", function (e) {
    var b = e.target.closest("[data-collapse]");
    if (!b) return;
    var c = b.closest(".comment");
    var collapsed = c.classList.toggle("collapsed");
    $(".c-line", c).setAttribute("aria-expanded", String(!collapsed));
  });
});
