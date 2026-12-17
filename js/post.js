/* r/PranjalSapkota: single post page (post.html?id=<slug>). */
window.RPS_DATA.then(function () {
  "use strict";
  var R = window.RPS, $ = R.$, esc = R.esc, ico = R.ico;
  var POSTS = window.POSTS;

  R.boot();
  R.setRailActive("");

  var id = new URLSearchParams(location.search).get("id");
  var post = POSTS.filter(function (p) { return p.id === id; })[0];
  var main = $("#main");

  function countComments(list) {
    return (list || []).reduce(function (n, c) { return n + 1 + countComments(c.r); }, 0);
  }

  if (!post) {
    document.title = "Post not found · r/PranjalSapkota";
    main.innerHTML = '<div class="empty"><div class="empty-ico">' + ico("search", 40) + '</div><h1>That post doesn\'t exist</h1><p>It may have been removed, or the link is wrong.</p><a class="btn primary" href="index.html">Back to r/PranjalSapkota</a></div>';
    return;
  }

  function isExternal(u) { return /^https?:/.test(u) || /\.pdf$/i.test(u); }

  function commentHTML(c, path) {
    var key = "s:" + post.id + ":" + path;
    var kids = (c.r || []).map(function (k, i) { return commentHTML(k, path + "." + i); }).join("");
    var n = countComments(c.r);
    return '<div class="comment" id="c-' + path.replace(/\./g, "-") + '" data-seed="' + key.slice(2) + '">' +
      '<div class="c-side">' + R.avatar(c.a, 28) + '<button type="button" class="c-line" data-collapse aria-label="Collapse thread" aria-expanded="true"></button></div>' +
      '<div class="c-main">' +
      '<div class="c-head"><span class="c-author' + (c.op ? " is-op" : "") + '">' + esc(c.a) + "</span>" + (c.op ? '<span class="op-badge" title="Original poster">OP</span>' : "") +
      '<button type="button" class="c-expand" data-collapse aria-label="Expand thread">' + ico("chevron", 14) + (n ? "<span>" + n + (n === 1 ? " reply" : " replies") + "</span>" : "") + "</button></div>" +
      '<div class="c-body">' + c.b + "</div>" +
      '<div class="c-actions">' + R.voteHTML(key, c.v) +
      (R.auth.enabled ? '<button type="button" class="pill" data-act="reply" data-ref="s:' + key.slice(2) + '">' + ico("comment", 18) + "<span>Reply</span></button>" : "") +
      '<button type="button" class="pill" data-share="' + post.id + '">' + ico("share", 18) + "<span>Share</span></button></div>" +
      '<div class="c-kids">' + kids + "</div></div></div>";
  }

  var total = countComments(post.comments);
  var h = '<nav class="crumbs" aria-label="Breadcrumb"><a class="icon-btn" href="index.html" aria-label="Back to r/PranjalSapkota">' + ico("back", 20) + "</a>" +
    R.avatar("r/PranjalSapkota", 28) + '<a class="pc-sub" href="index.html">r/PranjalSapkota</a>' +
    (post.dateLabel ? '<span class="sep">&bull;</span><span class="muted">' + esc(post.dateLabel) + "</span>" : "") +
    (post.pinned ? '<span class="pin-badge">' + ico("pin", 14) + "Pinned by moderators</span>" : "") +
    '<button type="button" class="btn secondary only-narrow" data-about-toggle aria-expanded="false" aria-controls="sidebar">About</button></nav>';

  h += '<article class="post-full"><p class="byline muted">' + R.avatar("u/8ven0m8", 20) + 'Posted by <a href="post.html?id=welcome">u/8ven0m8</a></p>' +
    "<h1>" + esc(post.title) + "</h1>" +
    '<a class="flair" data-f="' + post.flair + '" href="index.html?flair=' + post.flair + '">' + esc(post.flair) + "</a>" +
    '<div class="post-body">' + post.body + "</div>";

  if (post.gallery && post.gallery.length) {
    h += '<div class="media-gal">' + R.gallery.html(post.gallery, { eager: true }) + "</div>";
  } else if (post.image) {
    h += '<div class="media full"><img class="media-bg" src="' + post.image + '" alt="" aria-hidden="true"><img src="' + post.image + '" alt="' + esc(post.imageAlt || "") + '"></div>';
  }

  if (post.links && post.links.length) {
    h += '<div class="post-links"><h2>Links</h2><ul>' + post.links.map(function (l) {
      return '<li><a class="btn secondary" href="' + l.url + '"' + (isExternal(l.url) ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + ico("external", 16) + "<span>" + esc(l.label) + "</span></a></li>";
    }).join("") + "</ul></div>";
  }
  if (post.tags && post.tags.length) {
    h += '<ul class="post-tags" aria-label="Tags">' + post.tags.map(function (t) {
      return '<li><a class="tag" href="index.html?q=' + encodeURIComponent(t) + '">' + esc(t) + "</a></li>";
    }).join("") + "</ul>";
  }
  h += '<div class="pc-actions">' + R.voteHTML("p:" + post.id, post.votes) +
    '<a class="pill" href="#comments" aria-label="' + total + ' comments">' + ico("comment", 18) + '<span id="postCommentCount">' + total + "</span></a>" +
    '<button type="button" class="pill" data-share="' + post.id + '">' + ico("share", 18) + "<span>Share</span></button></div></article>";

  h += '<section id="comments" class="comments" aria-labelledby="commentsTitle">' +
    '<div id="composerSlot"></div>' +
    '<h2 id="commentsTitle" class="comments-title">' + total + (total === 1 ? " comment" : " comments") + "</h2>" +
    (post.comments || []).map(function (c, i) { return commentHTML(c, String(i)); }).join("") +
    '<div class="real-kids" id="realTop"></div></section>';

  main.innerHTML = h;
  R.gallery.init(main);
  window.RPS_COMMENTS.mountThread(post, total);   // js/comments.js: composer + real comments + vote totals, on top of the seed ones above

  document.title = post.title + " : r/PranjalSapkota";
  var desc = R.stripTags(post.body).replace(/\s+/g, " ").trim().slice(0, 200);
  var md = document.querySelector('meta[name="description"]');
  if (md) md.setAttribute("content", desc);
  var og = document.querySelector('meta[property="og:title"]');
  if (og) og.setAttribute("content", post.title);

  main.addEventListener("click", function (e) {
    var b = e.target.closest("[data-collapse]");
    if (!b) return;
    var c = b.closest(".comment");
    var collapsed = c.classList.toggle("collapsed");
    $(".c-line", c).setAttribute("aria-expanded", String(!collapsed));
  });
});
