/* Live preview for the content editor (Sveltia CMS custom preview template).
 * Renders each post the way the site shows it: the Reddit-style feed card plus the post page body, links, tags and the seed comments,
 * using the site's own stylesheet (css/reddit.css, Reddit Sans). Registered for the "posts" file only; the other files use Sveltia's default preview.
 * Read-only: nothing here changes the data. Clicking a heading or field in the preview jumps to that field in the editor
 * (data-key-path), and Enter does the same from the keyboard (tabindex="0").
 */
(function () {
  "use strict";
  if (!window.CMS || !window.html) return;

  /* Scoped to the "posts" file only, so the other files keep Sveltia's own light/dark preview. */
  CMS.registerPreviewStyle("../css/reddit.css", { collection: "posts", file: "posts" });   // the site's real tokens, post card, post body and comment styles
  CMS.registerPreviewStyle("preview.css", { collection: "posts", file: "posts" });          // the preview-only layout, warnings and font loading

  /* The editor marks its light/dark choice on <html data-theme="...">; the preview iframe is same-origin, so follow it (also when the user flips the theme). */
  function themeOf(win) {
    try {
      var t = win.parent.document.documentElement.getAttribute("data-theme");
      if (t === "light" || t === "dark") return t;
    } catch (e) { /* no access to the editor page: fall through */ }
    return win.matchMedia && win.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  function followTheme(win, doc) {
    var apply = function () { doc.documentElement.setAttribute("data-theme", themeOf(win)); };
    apply();
    try {
      var mo = new MutationObserver(apply);
      mo.observe(win.parent.document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      return mo;
    } catch (e) { return null; }
  }

  /* Post bodies are trusted HTML written by the site owner, but the editor holds a GitHub token, so the preview still drops anything that can run code. */
  var BLOCKED = /^(script|style|iframe|object|embed|link|meta|base|form|svg|math)$/i;
  function clean(raw) {
    var doc = new DOMParser().parseFromString("<body>" + (raw || "") + "</body>", "text/html");
    doc.body.querySelectorAll("*").forEach(function (el) {
      if (BLOCKED.test(el.tagName)) { el.remove(); return; }
      Array.from(el.attributes).forEach(function (a) {
        if (/^on/i.test(a.name) || (/^(href|src|xlink:href|action|formaction)$/i.test(a.name) && /^\s*(javascript|data|vbscript):/i.test(a.value))) el.removeAttribute(a.name);
      });
      if (el.tagName === "A") { el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); el.setAttribute("tabindex", "-1"); }
    });
    return doc.body.innerHTML;
  }
  function plain(raw) {
    var d = new DOMParser().parseFromString("<body>" + (raw || "") + "</body>", "text/html");
    return (d.body.textContent || "").replace(/\s+/g, " ").trim();
  }
  function hue(name) { var n = 0, s = String(name || ""); for (var i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) % 360; return n; }
  function count(list) { return (list || []).reduce(function (n, c) { return n + 1 + count(c && c.r); }, 0); }
  function num(n) { return Number(n || 0).toLocaleString("en"); }

  /* Avatars, the same mapping as the site (js/data.js buildAvatarMap): made-up users get a picture from images/avatars/ (listed in data/avatars.json),
   * round-robin in order of first appearance (posts in file order, each post's author first, then its comments depth-first). The mod gets his GitHub picture.
   * The preview shows the whole posts file, so the order matches the site. If the list can't load, or a picture fails, the coloured initial is used. */
  var MOD = "8ven0m8", MOD_PIC = "https://avatars.githubusercontent.com/" + MOD;
  var avatarFiles = null;   // null = not loaded yet, [] = none / failed
  var avatarLoad = null;
  function loadAvatarFiles() {
    if (!avatarLoad) {
      avatarLoad = fetch("../data/avatars.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        var f = Array.isArray(j) ? j : (j && j.files) || [];
        avatarFiles = f.filter(function (x) { return /^[\w][\w .-]*\.(png|jpe?g|webp)$/i.test(x); }).map(encodeURI);
      }).catch(function () { avatarFiles = []; });
    }
    return avatarLoad;
  }
  function buildAvatarMap(posts, files) {
    var map = {}, n = 0;
    function see(a) {
      var k = String(a || "").replace(/^u\//i, "").toLowerCase();
      if (!k || k === MOD || map[k] || !files.length) return;
      map[k] = "../images/avatars/" + files[n++ % files.length];
    }
    function walk(list) { (list || []).forEach(function (c) { if (c) { see(c.a); walk(c.r); } }); }
    (posts || []).forEach(function (p) { if (p) { see(p.author); walk(p.comments); } });
    return map;
  }
  var avatarMap = {};

  function Avatar(p) {
    var n = String(p.name || "").replace(/^u\//i, "");
    var key = n.toLowerCase();
    var src = key === MOD ? MOD_PIC : avatarMap[key];
    var st = CMS.React.useState(false), failed = st[0], setFailed = st[1];
    CMS.React.useEffect(function () { setFailed(false); }, [src]);
    if (src && !failed) {
      return html`<img class="avatar" src=${src} alt="" aria-hidden="true" width=${p.size} height=${p.size} referrerpolicy="no-referrer" onError=${function () { setFailed(true); }} />`;
    }
    return html`<span class="avatar av" aria-hidden="true" style=${{ width: p.size, height: p.size, background: "hsl(" + hue(n) + " 45% 32%)" }}>${(n[0] || "?").toUpperCase()}</span>`;
  }

  function Comment(p) {
    var c = p.c || {}, key = p.path;
    var op = String(c.a || "").toLowerCase() === String(p.postAuthor || "").toLowerCase();
    return html`
      <div class="comment" data-key-path=${key}>
        <div class="c-side"><${Avatar} name=${c.a} size=${28} /></div>
        <div class="c-main">
          <div class="c-head"><span class="c-author" data-key-path=${key + ".a"}>${c.a || "(no author)"}</span>${op ? html`<span class="op-badge">OP</span>` : null}<span class="muted">${num(c.v)} points</span></div>
          <div class="c-body" data-key-path=${key + ".b"} dangerouslySetInnerHTML=${{ __html: clean(c.b) }}></div>
          <div class="c-kids">${(c.r || []).map(function (k, i) { return html`<${Comment} key=${i} c=${k} path=${key + ".r." + i} postAuthor=${p.postAuthor} />`; })}</div>
        </div>
      </div>`;
  }

  function Post(p) {
    var post = p.post, i = p.index, k = "posts." + i;
    var img = post.image ? (p.getAsset(post.image) && p.getAsset(post.image).url) || post.image : "";
    var gal = Array.isArray(post.gallery) ? post.gallery.filter(function (g) { return g && g.src; }) : [];
    var total = count(post.comments);
    var snippet = plain(post.body);
    return html`
      <section class="pv-post" aria-labelledby=${"pv-t-" + i} data-key-path=${k}>
        <p class="pv-meta muted">Post ${i + 1} of ${p.total} · id <code>${post.id || "(none yet)"}</code></p>
        <article class=${"post-card pv-card" + (post.pinned ? " is-pinned" : "")}>
          <div class="pc-head">
            <${Avatar} name=${post.author} size=${24} />
            <span class="pc-user" data-key-path=${k + ".author"}>${post.author || "u/(no author)"}</span>
            ${post.dateLabel ? html`<span class="sep">•</span><span class="muted" data-key-path=${k + ".dateLabel"}>${post.dateLabel}</span>` : null}
            ${post.pinned ? html`<span class="pin-badge" data-key-path=${k + ".pinned"}>📌 Pinned by moderators</span>` : null}
          </div>
          <h2 class="pc-title" id=${"pv-t-" + i} tabindex="0" data-key-path=${k + ".title"}>${post.title || "(untitled post)"}</h2>
          <span class="flair" data-f=${post.flair} data-key-path=${k + ".flair"}>${post.flair || "(no flair)"}</span>

          ${gal.length ? html`
            <div class="pv-gallery" data-key-path=${k + ".gallery"}>
              ${gal.map(function (g, j) {
                var u = (p.getAsset(g.src) && p.getAsset(g.src).url) || g.src;
                return html`<figure class="pv-slide" key=${j} data-key-path=${k + ".gallery." + j}>
                  <div class="media"><img class="media-bg" src=${u} alt="" aria-hidden="true" /><img src=${u} alt=${g.alt || ""} /></div>
                  ${g.alt ? null : html`<p class="pv-warn" role="note">⚠ Slide ${j + 1} has no alt text. Screen readers cannot describe this picture.</p>`}
                  ${g.caption ? html`<figcaption class="muted">${g.caption}</figcaption>` : null}
                </figure>`;
              })}
            </div>`
          : img ? html`
            <div data-key-path=${k + ".image"}>
              <div class="media"><img class="media-bg" src=${img} alt="" aria-hidden="true" /><img src=${img} alt=${post.imageAlt || ""} /></div>
              ${post.imageAlt ? html`<p class="pv-alt muted" data-key-path=${k + ".imageAlt"}>Alt text: ${post.imageAlt}</p>`
                : html`<p class="pv-warn" role="note" data-key-path=${k + ".imageAlt"}>⚠ This image has no alt text. Screen readers cannot describe it. Fill in "Image alt text".</p>`}
            </div>`
          : html`<p class="pc-snippet">${snippet.length > 260 ? snippet.slice(0, 257).replace(/\s+\S*$/, "") + "..." : snippet}</p>`}

          <div class="pc-actions" role="group" aria-label="Votes and comments (preview only)">
            <span class="pill" data-key-path=${k + ".votes"}>▲ ${num(post.votes)}</span>
            <span class="pill">💬 ${num(total)}</span>
          </div>
        </article>

        <div class="post-full pv-full">
          <h3 class="pv-h">On the post page</h3>
          <div class="post-body" data-key-path=${k + ".body"} dangerouslySetInnerHTML=${{ __html: clean(post.body) }}></div>
          ${post.links && post.links.length ? html`
            <div class="post-links" data-key-path=${k + ".links"}><h2>Links</h2>
              <ul>${post.links.map(function (l, j) { return html`<li key=${j}><span class="btn secondary">↗ ${l.label || "(no text)"}</span></li>`; })}</ul>
            </div>` : null}
          ${post.tags && post.tags.length ? html`
            <ul class="post-tags" aria-label="Tags" data-key-path=${k + ".tags"}>${post.tags.map(function (t, j) { return html`<li key=${j}><span class="tag">${t}</span></li>`; })}</ul>` : null}
        </div>

        ${total ? html`
          <details class="pv-comments" data-key-path=${k + ".comments"}>
            <summary>Seed comments (${total})</summary>
            <div class="comments">${(post.comments || []).map(function (c, j) { return html`<${Comment} key=${j} c=${c} path=${k + ".comments." + j} postAuthor=${post.author} />`; })}</div>
          </details>` : null}
      </section>`;
  }

  function PostsPreview(props) {
    var data = props.entry.get("data");
    data = data && data.toJS ? data.toJS() : (data || {});
    var posts = Array.isArray(data.posts) ? data.posts : [];
    var ld = CMS.React.useState(avatarFiles !== null), setLoaded = ld[1];
    CMS.React.useEffect(function () { if (avatarFiles === null) loadAvatarFiles().then(function () { setLoaded(true); }); }, []);
    avatarMap = buildAvatarMap(posts, avatarFiles || []);
    CMS.React.useEffect(function () {
      var mo = followTheme(props.window, props.document);
      return function () { if (mo) mo.disconnect(); };
    }, [props.window, props.document]);
    props.document.documentElement.setAttribute("data-theme", themeOf(props.window));
    props.document.documentElement.lang = "en";
    props.document.title = "Preview of all posts";
    return html`
      <main class="pv-main" aria-label="Preview of all posts, as the site shows them">
        <h1 class="pv-sr">Preview of all posts</h1>
        <p class="pv-intro muted">Preview: how each post looks on the feed and on its own page. Click a heading or a block to jump to its field.</p>
        ${posts.length ? posts.map(function (post, i) { return html`<${Post} key=${i} post=${post || {}} index=${i} total=${posts.length} getAsset=${props.getAsset} />`; })
          : html`<p class="pv-empty">No posts yet. Add one on the left and it shows up here.</p>`}
      </main>`;
  }

  CMS.registerPreviewTemplate("posts", PostsPreview);
})();
