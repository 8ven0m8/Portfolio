/* u/PranjalSapkota: content loader.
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

  window.RPS_DATA = Promise.all([load("data/posts.json"), load("data/sidebar.json")]).then(function (res) {
    window.POSTS = res[0].posts || [];
    window.SIDEBAR = res[1];
  });

  /* If the JSON can't load, say so instead of leaving a blank page. */
  window.RPS_DATA.catch(function () {
    document.addEventListener("DOMContentLoaded", function () {
      var m = document.getElementById("main");
      if (m) m.innerHTML = '<div class="empty"><h1>Couldn\'t load the posts</h1><p>Check your connection and <a href="">reload the page</a>.</p></div>';
    });
  });
})();
