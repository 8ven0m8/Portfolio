/* r/PranjalSapkota: content loader.
 * Posts and sidebar live in JSON so Decap CMS (/admin/) can edit them:
 *   data/posts.json    { posts: [...] }   field reference: admin/config.yml
 *   data/sidebar.json  About, rules, mods, tech stack, certifications, links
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

  window.RPS_DATA = Promise.all([load("data/posts.json"), load("data/sidebar.json"), loadAvatars()]).then(function (res) {
    window.POSTS = (res[0].posts || []).map(function (p) {
      /* Every post has an author ("u/name"). Fall back to the mod if the CMS entry has none, and add the "u/" if it was left off. */
      var a = String(p.author || "").trim().replace(/^u\//i, "");
      p.author = "u/" + (a || "8ven0m8");
      return p;
    });
    window.SIDEBAR = res[1];
    window.AVATARS = res[2];
    window.AVATAR_MAP = buildAvatarMap(window.POSTS, res[2], String((window.RPS_AUTH && window.RPS_AUTH.adminLogin) || "8ven0m8").toLowerCase());
  });

  /* If the JSON can't load, say so instead of leaving a blank page. */
  window.RPS_DATA.catch(function () {
    document.addEventListener("DOMContentLoaded", function () {
      var m = document.getElementById("main");
      if (m) m.innerHTML = '<div class="empty"><h1>Couldn\'t load the posts</h1><p>Check your connection and <a href="">reload the page</a>.</p></div>';
    });
  });
})();
