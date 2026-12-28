/* r/PranjalSapkota: content loader.
 * Posts and sidebar live in JSON so Decap CMS (/admin/) can edit them:
 *   data/posts.json    { posts: [...] }   field reference: admin/config.yml
 *   data/sidebar.json  About, rules, mods, tech stack, certifications, links
 *   data/subreddits.json  left-rail COMMUNITIES list (name + icon path); hand-edited, not in the CMS
 * window.RPS_DATA is a promise that resolves once window.POSTS, window.SIDEBAR
 * and window.FLAIRS are set. Page scripts wait on it before rendering.
 * FLAIRS stays here (not in the CMS) because each flair also needs a colour in css/reddit.css.
 */
(function () {
  "use strict";
  window.FLAIRS = ["Project", "Research", "Experience", "Certification", "Meta"];

  function load(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " returned " + r.status);
      return r.json();
    });
  }

  /* Post addresses. /p/<slug>/ is the canonical page of a post (built by tools/build-sitemap.mjs); post.html?id=<slug> still works. */
  window.RPS_POST = {
    url: function (id) { return "/p/" + encodeURIComponent(id) + "/"; },
    current: function () {   // the id of the post page being read, or null
      return document.body.getAttribute("data-post-id") || new URLSearchParams(location.search).get("id");
    },
    relink: function (html) {   // links written as post.html?id=x inside post and comment text
      return String(html || "").replace(/href="post\.html\?id=([A-Za-z0-9_-]+)(#[^"]*)?"/g,
        function (all, id, hash) { return 'href="/p/' + id + "/" + (hash || "") + '"'; });
    }
  };

  /* Made-up users (post authors and seed commenters) get a picture from images/avatars/, listed in data/avatars.json.
   * Round-robin in order of first appearance (posts in file order, each post's author first, then its comments depth-first),
   * so a name always maps to the same picture on every page. window.AVATAR_MAP: lowercase name -> image path.
   * The mod is not made-up (he has his GitHub picture), so he is skipped. If the manifest can't load the map stays empty
   * and the coloured initial is used. */
  function buildAvatarMap(posts, files, modName) {
    var map = {}, n = 0;
    function see(a) {
      var k = String(a || "").replace(/^u\//i, "").toLowerCase();
      if (!k || k === modName || map[k] || !files.length) return;
      map[k] = "images/avatars/" + files[n++ % files.length];
    }
    function walk(list) { (list || []).forEach(function (c) { see(c.a); walk(c.r); }); }
    posts.forEach(function (p) { see(p.author); walk(p.comments); });
    return map;
  }
  function loadAvatars() {
    return load("data/avatars.json").then(function (j) {
      var f = Array.isArray(j) ? j : (j && j.files) || [];
      return f.filter(function (x) { return /^[\w][\w .-]*\.(png|jpe?g|webp)$/i.test(x); }).map(encodeURI);
    }).catch(function () { return []; });
  }

  /* Left-rail COMMUNITIES list (data/subreddits.json). Only well-formed rows are kept; if the file can't load the section just shows "Manage Communities". */
  function loadSubreddits() {
    return load("data/subreddits.json").then(function (j) {
      var l = Array.isArray(j) ? j : (j && j.subreddits) || [];
      return l.filter(function (s) { return s && /^\w{1,21}$/.test(s.name || ""); }).map(function (s) {
        /* a missing or malformed icon path becomes the default community icon */
        return { name: s.name, icon: /^[\w\/.-]+\.(png|webp|jpe?g)$/i.test(s.icon || "") ? s.icon : "images/subreddits/_default.png" };
      });
    }).catch(function () { return []; });
  }

  /* The interface strings (js/i18n.js) load in parallel with the content, and every page script waits on both. */
  var I18N_READY = (window.RPS_I18N && window.RPS_I18N.ready) || Promise.resolve();

  window.RPS_DATA = Promise.all([load("data/posts.json"), load("data/sidebar.json"), loadAvatars(), loadSubreddits(), I18N_READY]).then(function (res) {
    window.POSTS = (res[0].posts || []).map(function (p) {
      /* Every post has an author ("u/name"). Fall back to the mod if the CMS entry has none, and add the "u/" if it was left off. */
      var a = String(p.author || "").trim().replace(/^u\//i, "");
      p.author = "u/" + (a || "8ven0m8");
      return p;
    });
    window.SIDEBAR = res[1];
    window.AVATARS = res[2];
    window.SUBREDDITS = res[3];
    window.AVATAR_MAP = buildAvatarMap(window.POSTS, res[2], String((window.RPS_AUTH && window.RPS_AUTH.adminLogin) || "8ven0m8").toLowerCase());
  });

  /* If the JSON can't load, say so instead of leaving a blank page. */
  window.RPS_DATA.catch(function () {
    I18N_READY.then(function () {   // resolves after DOMContentLoaded and after the strings are in
      var m = document.getElementById("main");
      var I = window.RPS_I18N;
      if (m && !m.querySelector(".prerender")) m.innerHTML = '<div class="empty"><h1>' + I.th("data.loadFailTitle") + "</h1><p>" + I.th("data.loadFailText", { linkHtml: '<a href="">' + I.th("data.reload") + "</a>" }) + "</p></div>";
    });
  });
})();
