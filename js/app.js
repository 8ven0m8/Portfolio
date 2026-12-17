/* r/PranjalSapkota: shared shell. Top bar, left rail, sidebar, theme, votes, modals, toast. */
(function () {
  "use strict";

  var SB; // window.SIDEBAR, assigned in boot() once data/sidebar.json has loaded

  var A = window.RPS_AUTH || { enabled: false, viewer: null, onChange: function () { }, boot: function () { } }; // js/auth.js

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var LS = {
    get: function (k, d) {
      try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked: stay in memory */ } }
  };
  function fmt(n) {
    // Full numbers below 10k so a single vote is always visible; "12k" style above.
    if (Math.abs(n) >= 10000) return Math.round(n / 1000) + "k";
    return n.toLocaleString("en-US");
  }
  function stripTags(h) { var d = document.createElement("div"); d.innerHTML = h; return d.textContent || ""; }

  /* ---------- icons ---------- */
  var P = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    home: '<path d="M3 11l9-8 9 8M5 9.5V20h5v-6h4v6h5V9.5"/>',
    popular: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
    explore: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    up: '<path d="M12 3l9 10h-5.5v8h-7v-8H3z"/>',
    down: '<path d="M12 21L3 11h5.5V3h7v8H21z"/>',
    comment: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 20.5l1.3-4.4A8 8 0 1 1 21 12z"/>',
    share: '<path d="M14 4l7 7-7 7M21 11H9a6 6 0 0 0-6 6v2"/>',
    pin: '<path d="M12 16v6M8 3h8l-1 7 3 3v3H6v-3l3-3z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    close: '<path d="M5 5l14 14M19 5L5 19"/>',
    pinloc: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    brief: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
    flame: '<path d="M12 2c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z"/>',
    sparkle: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/>',
    top: '<path d="M5 21V11M12 21V3M19 21v-7"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    gallery: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.3 1 2.1h5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    github: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
    linkedin: '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/>'
  };
  var FILLED = {
    dots: '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>',
    kaggle: '<path d="M18.825 23.859h-3.416l-5.751-7.784-2.614 2.474v5.31H3.644V.141h3.4v13.567l7.747-8.848h4.281l-7.072 7.876 7.825 11.283z"/>',
    hf: '<path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm-3 7a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm6 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm-6.75 6.5c0-.414.336-.75.75-.75h6c.414 0 .75.336.75.75-.75 2-2.25 3-3.75 3s-3-1-3.75-3z"/>',
    x: '<path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>'
  };
  function ico(name, size, fillShape) {
    size = size || 20;
    var attrs = 'class="i i-' + name + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"';
    if (FILLED[name]) return "<svg " + attrs + ' fill="currentColor">' + FILLED[name] + "</svg>";
    return "<svg " + attrs + ' fill="' + (fillShape ? "currentColor" : "none") + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + P[name] + "</svg>";
  }

  /* Avatars. Four kinds of user:
   *   r/PranjalSapkota   the face photo (the community icon only, never a user)
   *   u/8ven0m8 (mod)    his GitHub picture, like any real visitor (see adminAvatarUrl)
   *   made-up users      a picture from images/avatars/, round-robin (window.AVATAR_MAP, built in js/data.js)
   *   real visitors      their own GitHub picture (userAvatar)
   * Anything whose image is missing or fails to load falls back to the coloured initial. */
  var ADMIN_GH_AVATAR = "https://avatars.githubusercontent.com/8ven0m8"; // used until his profile row's avatar_url is known
  var adminPic = "";
  function okAvatarUrl(u) { return /^https:\/\/\S+$/.test(u || ""); }
  function adminAvatarUrl() {
    var v = A.viewer;
    if (v && v.isAdmin && okAvatarUrl(v.avatar)) return v.avatar;   // he is logged in: his own session picture
    return adminPic || ADMIN_GH_AVATAR;
  }
  /* js/comments.js calls this when a profiles row of the admin comes back, so everyone sees the same stored picture. */
  function setAdminAvatar(url) {
    if (!okAvatarUrl(url) || url === adminPic) return;
    adminPic = url;
    if (A.viewer && A.viewer.isAdmin) return;
    $$("img[data-admin]").forEach(function (img) { img.src = url; });
  }
  function initialAvatar(name, size) {
    var h = 0, n = String(name);
    for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 360;
    return '<span class="avatar av" style="width:' + size + "px;height:" + size + "px;background:hsl(" + h + ' 42% 36%)" aria-hidden="true">' + esc(n.charAt(0).toUpperCase()) + "</span>";
  }
  function avatar(author, size) {
    size = size || 24;
    if (author === "r/PranjalSapkota") {
      return '<img class="avatar" src="images/photo.webp" alt="" width="' + size + '" height="' + size + '">';
    }
    var n = String(author).slice(2);
    if (isMod(n)) return userAvatar(n, "", size);
    var src = window.AVATAR_MAP && window.AVATAR_MAP[n.toLowerCase()];
    if (src) return '<img class="avatar" src="' + esc(src) + '" alt="" width="' + size + '" height="' + size + '" data-fallback="' + esc(n) + '">';
    return initialAvatar(n, size);
  }

  /* A real user's GitHub avatar (round). Falls back to the coloured initial if there is no https URL or it fails to load.
     For the mod a missing url means his GitHub picture, never an initial. */
  function userAvatar(username, url, size) {
    size = size || 32;
    var mod = isMod(username);
    if (mod && !okAvatarUrl(url)) url = adminAvatarUrl();
    if (mod && A.viewer && A.viewer.isAdmin) url = adminAvatarUrl();
    if (okAvatarUrl(url)) {
      return '<img class="avatar gh" src="' + esc(url) + '" alt="" width="' + size + '" height="' + size + '" referrerpolicy="no-referrer" data-fallback="' + esc(username) + '"' + (mod ? " data-admin" : "") + ">";
    }
    return initialAvatar(username, size);
  }
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (!img || img.tagName !== "IMG" || !img.hasAttribute("data-fallback")) return;
    var size = img.getAttribute("width") || 32, tmp = document.createElement("div");
    tmp.innerHTML = initialAvatar(img.getAttribute("data-fallback"), Number(size));
    var span = tmp.firstChild;
    img.classList.forEach(function (c) { if (c !== "gh" && c !== "avatar") span.classList.add(c); }); // keep layout classes
    img.replaceWith(span);
  }, true);
  /* Profile page of a visitor. GitHub Pages has no URL rewrites, so it is a query string. */
  function userUrl(username) { return A.profileUrl ? A.profileUrl(username) : "u.html?name=" + encodeURIComponent(username); }

  /* Post authors in data/posts.json are made-up users with no profile. Only the mod (u/8ven0m8) has a u.html page, so
   * only he gets a link; everyone else is plain text (a link would land on "No one here by that name"). */
  function adminName() { return String(A.adminLogin || "8ven0m8").toLowerCase(); }
  function bareName(author) { return String(author || "").replace(/^u\//, ""); }
  function isMod(name) { return bareName(name).toLowerCase() === adminName(); }
  function authorHTML(author, cls) {
    var n = bareName(author);
    return isMod(n) ? '<a class="' + cls + '" href="' + esc(userUrl(n)) + '">u/' + esc(n) + "</a>" : '<span class="' + cls + '">u/' + esc(n) + "</span>";
  }

  /* ---------- state ---------- */
  /* With accounts on, only a logged-in visitor can be a member: logged out always reads "Join" (the saved flag is kept). */
  function joined() { return !(A.enabled && !A.viewer) && !!LS.get("rps:joined", false); }

  /* ---------- theme ---------- */
  function getTheme() { return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark"; }
  function setTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("rps:theme", t); } catch (e) { /* ignore */ }
    var m = $('meta[name="theme-color"]');
    if (m) m.setAttribute("content", t === "light" ? "#ffffff" : "#0b1416");
    var b = $("#themeBtn");
    if (b) {
      b.innerHTML = ico(t === "light" ? "moon" : "sun", 22);
      b.setAttribute("aria-label", t === "light" ? "Switch to dark theme" : "Switch to light theme");
      b.setAttribute("title", t === "light" ? "Dark theme" : "Light theme");
    }
    var mt = $("#moreTheme");
    if (mt) mt.innerHTML = ico(t === "light" ? "moon" : "sun", 20) + "<span>" + (t === "light" ? "Dark theme" : "Light theme") + "</span>";
  }

  /* ---------- toast ---------- */
  var toastTimer;
  function toast(msg, ms) {
    var t = $("#toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, ms || 2200);
  }

  /* ---------- votes ---------- */
  /* Real up/down votes (and the seed score from posts.json) live in js/votes.js. */
  function voteHTML(key, base) { return window.RPS_VOTES.html(key, base); }

  /* ---------- share ---------- */
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-share]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    var url = new URL("post.html?id=" + b.getAttribute("data-share"), location.href).href;
    var done = function () { toast("Link copied"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { toast(url); });
    } else { toast(url); }
  });

  /* ---------- join ---------- */
  function paintJoin() {
    var j = joined();
    $$("[data-join]").forEach(function (b) {
      b.textContent = j ? "Joined" : "Join";
      b.classList.toggle("is-joined", j);
      b.setAttribute("aria-pressed", String(j));
    });
    $$("[data-members]").forEach(function (el) {
      el.textContent = (SB.about.members + (j ? 1 : 0)).toLocaleString("en-US");
    });
  }
  document.addEventListener("click", function (e) {
    if (!e.target.closest("[data-join]")) return;
    if (A.enabled && !A.viewer) { openModal("login"); return; }   // logged out: Join asks you to log in first (same modal as Log In / Sign Up)
    LS.set("rps:joined", !joined());
    paintJoin();
    toast(joined() ? "Welcome to r/PranjalSapkota" : "You left r/PranjalSapkota");
  });

  /* ---------- top bar ---------- */
  function renderTopbar() {
    $("#topbar").innerHTML =
      '<button type="button" class="icon-btn menu-btn" id="menuBtn" aria-label="Open navigation" aria-expanded="false" aria-controls="rail">' + ico("menu", 22) + "</button>" +
      '<a class="logo" href="index.html" aria-label="Home">' +
      '<svg class="logo-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#ff4500"/><ellipse cx="16" cy="18.5" rx="8.2" ry="5.8" fill="#fff"/><circle cx="12.7" cy="17.6" r="1.7" fill="#ff4500"/><circle cx="19.3" cy="17.6" r="1.7" fill="#ff4500"/><path d="M13 21c1.9 1.3 4.1 1.3 6 0" stroke="#ff4500" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M16 12.7l1.2-4.6 3.8.9" stroke="#fff" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="22.2" cy="9.4" r="1.7" fill="#fff"/><circle cx="8.6" cy="14.6" r="2" fill="#fff"/><circle cx="23.4" cy="14.6" r="2" fill="#fff"/></svg>' +
      /* wordmark images: desktop only (>= 900px, rail inline). Below 900px the original round icon (+ the old text word at 600-899) shows, unchanged. alt is empty: the link's aria-label="Home" names it. */
      '<img class="logo-img logo-img-light" src="images/Reddit_wordmark_lightmode.svg" alt="" width="76" height="22">' +
      '<img class="logo-img logo-img-dark" src="images/reddit_wordmark_darkmode.svg" alt="" width="76" height="22">' +
      '<span class="logo-word">reddit</span></a>' +
      '<form class="search" id="searchForm" role="search" autocomplete="off">' +
      '<span class="search-ico">' + ico("search", 20) + "</span>" +
      '<input id="searchInput" type="search" name="q" placeholder="Search r/PranjalSapkota" aria-label="Search posts in r/PranjalSapkota" enterkeyhint="search">' +
      '<button type="button" class="search-clear" id="searchClear" aria-label="Clear search" hidden>' + ico("close", 16) + "</button></form>" +
      '<div class="top-actions">' +
      '<button type="button" class="icon-btn hide-xs" id="themeBtn"></button>' +
      '<button type="button" class="icon-btn hide-xs" data-open="contact" aria-label="Message the mods" title="Message the mods">' + ico("comment", 22) + "</button>" +
      authHTML() +
      '<div class="more"><button type="button" class="icon-btn" id="moreBtn" aria-label="More options" aria-haspopup="true" aria-expanded="false" aria-controls="moreMenu">' + ico("dots", 22) + "</button>" +
      '<div class="menu" id="moreMenu" hidden>' +
      '<button type="button" class="nav-item only-xs" data-signup>' + ico("popular", 20) + "<span>Sign Up</span></button>" +
      '<button type="button" class="nav-item only-xs" id="moreTheme"></button>' +
      '<button type="button" class="nav-item only-xs" data-open="contact">' + ico("comment", 20) + "<span>Message the mods</span></button>" +
      '<button type="button" class="nav-item" data-open="resume">' + ico("file", 20) + "<span>Resume</span></button>" +
      '<a class="nav-item" href="admin/">' + ico("brief", 20) + "<span>Site admin</span></a>" +
      "</div></div></div>";

    initMoreMenu();
    $$("#moreMenu [data-signup]").forEach(function (b) { b.hidden = !!A.viewer || isDecapAdmin(); });
    var page = document.body.getAttribute("data-page");
    var input = $("#searchInput"), clear = $("#searchClear");
    /* phone (<= 599px): short placeholder "Search"; wider screens keep "Search r/PranjalSapkota". aria-label stays descriptive. */
    var phoneMQ = window.matchMedia("(max-width: 599px)");
    function syncPlaceholder() { input.placeholder = phoneMQ.matches ? "Search" : "Search r/PranjalSapkota"; }
    syncPlaceholder();
    if (phoneMQ.addEventListener) phoneMQ.addEventListener("change", syncPlaceholder); else if (phoneMQ.addListener) phoneMQ.addListener(syncPlaceholder);
    function sync() { clear.hidden = !input.value; }
    input.addEventListener("input", function () {
      sync();
      document.dispatchEvent(new CustomEvent("rps:search", { detail: input.value }));
    });
    clear.addEventListener("click", function () {
      input.value = ""; sync(); input.focus();
      document.dispatchEvent(new CustomEvent("rps:search", { detail: "" }));
    });
    $("#searchForm").addEventListener("submit", function (e) {
      e.preventDefault();
      if (page !== "feed" && input.value.trim()) location.href = "index.html?q=" + encodeURIComponent(input.value.trim());
    });
    $("#themeBtn").addEventListener("click", toggleTheme);
    $("#moreTheme").addEventListener("click", toggleTheme);
    setTheme(getTheme());
  }

  /* ---------- auth (header buttons / account menu, login modal) ---------- */
  /* Visitor accounts are Supabase + GitHub (js/auth.js, config in js/supabase-config.js).
     While that config is still a placeholder (A.enabled === false) nothing changes: Sign Up shows a toast
     and Log In goes to the Decap CMS editor, exactly as before. */
  var AUTH = {
    loginUrl: "admin/",                       // Decap CMS: "Login with GitHub" (used while accounts are off)
    signUpMessage: "Sign-ups aren't open yet.",
    signUp: function () { toast(AUTH.signUpMessage); }
  };
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-signup], [data-login]");
    if (!t) return;
    if (A.enabled) { e.preventDefault(); openModal("login"); return; }
    if (t.hasAttribute("data-signup")) { e.preventDefault(); AUTH.signUp(); }
    /* data-login without accounts: let the link go to /admin/ as before */
  });
  document.addEventListener("click", function (e) {
    if (!e.target.closest("[data-logout]")) return;
    e.preventDefault();
    A.signOut().then(function () { toast("Logged out"); }, function () { toast("Couldn't log out. Please try again."); });
  });

  /* Display-only: Decap keeps the signed-in GitHub user under "decap-cms-user" after /admin/ login.
     Only its presence is checked here (the token is never read for anything else). GitHub itself decides who may edit.
     Kept so the owner still reaches /admin/ after a Decap-only login, but it must never pass for a site login:
     the real Supabase state always wins (see authHTML), accounts-on shows it as "CMS only", and a login that
     just failed on this page view hides it so the failure is visible. */
  function isDecapAdmin() {
    if (A.enabled && A.loginFailed) return false;
    try {
      var u = JSON.parse(localStorage.getItem("decap-cms-user"));
      return !!(u && (u.token || u.login));
    } catch (e) { return false; }
  }
  var ADMIN_LABEL = "u/8ven0m8 (admin)";
  var CMS_LABEL = "Admin: CMS only, not logged in to the site";
  function menuItem(icon, label, href, attrs) {
    return (href ? '<a class="nav-item" href="' + href + '"' : '<button type="button" class="nav-item"') + (attrs || "") + ">" + ico(icon, 20) + "<span>" + label + "</span>" + (href ? "</a>" : "</button>");
  }
  function accountMenu(avatarHTML, label, head, items, cls) {
    return '<div class="auth" id="auth"><div class="auth-wrap">' +
      '<button type="button" class="auth-user' + (cls || "") + '" id="authBtn" aria-haspopup="true" aria-expanded="false" aria-controls="authMenu" aria-label="Account menu, ' + esc(label) + '" title="' + esc(label) + '">' + avatarHTML + "</button>" +
      '<div class="menu auth-menu" id="authMenu" hidden>' + (head ? '<p class="menu-head">' + head + "</p>" : "") + items + "</div></div></div>";
  }
  function authHTML() {
    var v = A.viewer;
    if (v) {
      return accountMenu(userAvatar(v.username, v.avatar, 32),
        v.isAdmin ? ADMIN_LABEL : "u/" + v.username,
        "u/" + esc(v.username) + (v.isAdmin ? ' <span class="menu-tag">admin</span>' : ""),
        menuItem("user", "My profile", userUrl(v.username)) +
        (v.isAdmin ? menuItem("brief", "Admin", AUTH.loginUrl) : "") +
        menuItem("logout", "Log out", "", " data-logout"));
    }
    if (isDecapAdmin()) {
      if (!A.enabled) {
        return '<div class="auth" id="auth"><a class="auth-user" href="' + AUTH.loginUrl + '" title="' + ADMIN_LABEL + '" aria-label="' + ADMIN_LABEL + '">' +
          userAvatar("8ven0m8", "", 32) + "</a></div>";
      }
      return accountMenu(userAvatar("8ven0m8", "", 32), CMS_LABEL, "Signed in to the CMS only. Log in to the site to comment and vote.",
        menuItem("brief", "Admin", AUTH.loginUrl) + menuItem("github", "Log in", "", " data-login"), " cms-only");
    }
    return '<div class="auth" id="auth">' +
      '<button type="button" class="btn grey hide-xs" data-signup>Sign Up</button>' +
      '<a class="btn brand" href="' + AUTH.loginUrl + '" data-login>Log In</a></div>';
  }
  /* Swap the header auth area when the viewer changes (SDK finished loading, logout, ...). */
  function paintAuth() {
    var cur = $("#auth");
    if (!cur) return;
    cur.outerHTML = authHTML();
    var signedIn = !!A.viewer || isDecapAdmin();
    $$("#moreMenu [data-signup]").forEach(function (b) { b.hidden = signedIn; });
  }
  A.onChange(function () { paintAuth(); if (SB) paintJoin(); });

  /* Account dropdown: same disclosure behaviour as the "..." menu. Handlers are on document so they survive repaints. */
  function setAuthMenu(open) {
    var b = $("#authBtn"), m = $("#authMenu");
    if (!b || !m) return;
    m.hidden = !open;
    b.setAttribute("aria-expanded", String(open));
  }
  document.addEventListener("click", function (e) {
    var m = $("#authMenu");
    if (!m) return;
    if (e.target.closest("#authBtn")) { setAuthMenu(m.hidden); return; }
    if (!m.hidden && (!e.target.closest(".auth-wrap") || e.target.closest("#authMenu a, #authMenu button"))) setAuthMenu(false);
  }, true);
  document.addEventListener("keydown", function (e) {
    var m = $("#authMenu");
    if (e.key === "Escape" && m && !m.hidden) { setAuthMenu(false); $("#authBtn").focus(); }
  });

  /* "..." overflow menu: simple disclosure (button + panel), closes on outside click / Escape / item click. */
  function initMoreMenu() {
    var btn = $("#moreBtn"), menu = $("#moreMenu");
    function set(open) {
      menu.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
    }
    btn.addEventListener("click", function (e) { e.stopPropagation(); set(menu.hidden); });
    menu.addEventListener("click", function (e) { if (e.target.closest("a, button")) set(false); });
    document.addEventListener("click", function (e) { if (!menu.hidden && !e.target.closest(".more")) set(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) { set(false); btn.focus(); }
    });
  }
  function toggleTheme() { setTheme(getTheme() === "dark" ? "light" : "dark"); }

  /* ---------- left rail ---------- */
  function railLink(icon, label, href, extra) {
    return '<a class="nav-item" href="' + href + '"' + (extra || "") + ">" + ico(icon, 20) + "<span>" + label + "</span></a>";
  }
  function renderRail() {
    var flairs = [["Project", "Projects"], ["Research", "Research"], ["Experience", "Experience"], ["Certification", "Certifications"]];
    var h = '<div class="rail-inner">' +
      '<a class="nav-item" href="index.html" data-nav="home">' + ico("home", 20) + "<span>Home</span></a>" +
      '<button type="button" class="nav-item" data-fake="Popular">' + ico("popular", 20) + "<span>Popular</span></button>" +
      '<button type="button" class="nav-item" data-fake="Explore">' + ico("explore", 20) + "<span>Explore</span></button>" +
      '<hr class="rail-sep">' +
      '<details class="rail-sec" open><summary><span>Community</span>' + ico("chevron", 16) + "</summary>";
    flairs.forEach(function (f) {
      h += '<a class="nav-item" href="index.html?flair=' + f[0] + '" data-nav="flair" data-flair="' + f[0] + '"><span class="flair-dot" data-f="' + f[0] + '"></span><span>' + f[1] + "</span></a>";
    });
    h += "</details><hr class=\"rail-sep\">" +
      '<details class="rail-sec" open><summary><span>Resources</span>' + ico("chevron", 16) + "</summary>" +
      '<button type="button" class="nav-item" data-open="resume">' + ico("file", 20) + "<span>Resume</span></button>";
    SB.links.forEach(function (l) {
      if (l.icon === "mail") return;
      h += '<a class="nav-item" href="' + l.url + '" target="_blank" rel="noopener noreferrer">' + ico(l.icon, 20) + "<span>" + l.label + "</span></a>";
    });
    h += "</details>" +
      '<p class="rail-foot">r/PranjalSapkota &middot; Kathmandu, Nepal<br>&copy; 2026 Pranjal Sapkota<br><a href="privacy.html">Privacy note</a></p></div>';
    $("#rail").innerHTML = h;

    $$("[data-fake]", $("#rail")).forEach(function (b) {
      b.addEventListener("click", function () { toast(b.getAttribute("data-fake") + " is just for show here."); });
    });
    /* Desktop collapse toggle: sits on the rail's right border (a sibling of the rail, so the rail's scroll area does not clip it). Hidden below 900px, where the hamburger + overlay rail apply. */
    var rt = document.createElement("button");
    rt.type = "button"; rt.className = "rail-toggle"; rt.id = "railToggle"; rt.setAttribute("aria-controls", "rail");
    rt.innerHTML = ico("menu", 18);
    $("#rail").insertAdjacentElement("afterend", rt);
    var root = document.documentElement;
    function paintRailToggle() {
      var c = root.getAttribute("data-rail") === "collapsed";
      rt.setAttribute("aria-expanded", String(!c));
      rt.setAttribute("aria-label", c ? "Expand navigation" : "Collapse navigation");
    }
    paintRailToggle();
    rt.addEventListener("click", function () {
      var c = root.getAttribute("data-rail") !== "collapsed";
      if (c) root.setAttribute("data-rail", "collapsed"); else root.removeAttribute("data-rail");
      try { localStorage.setItem("rps:rail", c ? "collapsed" : "expanded"); } catch (e) { /* storage blocked: stays for this page only */ }
      paintRailToggle();
    });
    var menu = $("#menuBtn");
    function setOpen(o) {
      document.body.classList.toggle("rail-open", o);
      menu.setAttribute("aria-expanded", String(o));
      menu.setAttribute("aria-label", o ? "Close navigation" : "Open navigation");
    }
    menu.addEventListener("click", function () { setOpen(!document.body.classList.contains("rail-open")); });
    $("#railOverlay").addEventListener("click", function () { setOpen(false); });
    $("#rail").addEventListener("click", function (e) {
      if (e.target.closest("a, [data-open], [data-fake]")) setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && document.body.classList.contains("rail-open")) { setOpen(false); menu.focus(); }
    });
  }
  function setRailActive(flair) {
    $$("#rail [data-nav]").forEach(function (a) {
      var on = a.getAttribute("data-nav") === "home" ? !flair && document.body.getAttribute("data-page") === "feed" : a.getAttribute("data-flair") === flair;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  /* ---------- sidebar ---------- */
  function widget(title, inner, cls) {
    return '<section class="widget ' + (cls || "") + '"><h2 class="widget-title">' + title + "</h2>" + inner + "</section>";
  }
  function renderSidebar() {
    var a = SB.about, h = "";
    h += widget("About community",
      '<p class="about-name">' + esc(SB.name) + "</p>" +
      '<p class="about-bio">' + esc(a.bio) + "</p>" +
      '<ul class="about-facts"><li>' + ico("pinloc", 18) + "<span>" + esc(a.location) + "</span></li><li>" + ico("brief", 18) + "<span>" + esc(a.status) + "</span></li></ul>" +
      '<div class="stats"><div><strong data-members>' + a.members.toLocaleString("en-US") + '</strong><span>Members</span></div>' +
      "<div><strong>" + a.online + '</strong><span><i class="online-dot"></i>Online</span></div>' +
      "<div><strong>" + esc(a.rank) + "</strong><span>" + esc(a.rankNote) + "</span></div></div>", "about");

    var rules = '<ol class="rules">';
    SB.rules.forEach(function (r, i) {
      rules += "<li><details><summary><span class=\"rule-n\">" + (i + 1) + '.</span><span class="rule-t">' + esc(r.t) + "</span>" + ico("chevron", 16) + "</summary><p>" + esc(r.d) + "</p></details></li>";
    });
    h += widget("Community rules", rules + "</ol>");

    var mods = "";
    SB.mods.forEach(function (m) {
      mods += '<div class="mod">' + avatar(m.name, 32) + '<a href="post.html?id=welcome">' + esc(m.name) + "</a></div>";
    });
    h += widget("Moderators", '<button type="button" class="btn secondary block" data-open="contact">' + ico("comment", 18) + "<span>Message the mods</span></button>" + mods);

    var stack = '<dl class="stack">';
    SB.stack.forEach(function (s) {
      stack += "<dt>" + esc(s.cat) + "</dt><dd>" + s.items.map(function (i) { return '<a class="tag" href="index.html?q=' + encodeURIComponent(i) + '">' + esc(i) + "</a>"; }).join("") + "</dd>";
    });
    h += widget("Tech stack", stack + "</dl>");

    var certs = '<ul class="certs">';
    SB.certs.forEach(function (c) {
      certs += '<li><a href="' + c.url + '" target="_blank" rel="noopener noreferrer"><span>' + esc(c.label) + "</span>" + ico("external", 14) + "</a></li>";
    });
    h += widget("Certifications", certs + "</ul>");

    var links = '<ul class="links">';
    SB.links.forEach(function (l) {
      links += '<li><a href="' + l.url + '" target="_blank" rel="noopener noreferrer">' + ico(l.icon, 18) + "<span>" + l.label + "</span></a></li>";
    });
    links += "</ul>" +
      '<div class="resume-row"><button type="button" class="btn secondary" data-open="resume">' + ico("file", 18) + "<span>View resume</span></button>" +
      '<a class="btn secondary" href="resume.pdf" download>' + ico("download", 18) + "<span>Download</span></a></div>";
    h += widget("Links &amp; resume", links);
    h += '<p class="side-foot"><a href="privacy.html">Privacy note</a><span class="sep">&bull;</span><span>&copy; 2026 Pranjal Sapkota</span></p>';
    $("#sidebar").innerHTML = h;

    $("#sidebar").addEventListener("click", function (e) {
      var t = e.target.closest("a.tag");
      if (t && document.body.getAttribute("data-page") === "feed") {
        e.preventDefault();
        document.dispatchEvent(new CustomEvent("rps:setsearch", { detail: t.textContent }));
        document.body.classList.remove("about-open");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }

  /* ---------- modals ---------- */
  function renderModals() {
    $("#modals").innerHTML =
      '<dialog id="contactModal" class="modal" aria-labelledby="contactTitle"><div class="modal-box">' +
      '<header class="modal-head"><h2 id="contactTitle">Message the mods</h2><button type="button" class="icon-btn" data-close aria-label="Close">' + ico("close", 20) + "</button></header>" +
      '<p class="modal-sub">Collaborations, questions about agentic systems or anything in the posts: send it here and I will reply by email.</p>' +
      '<form id="contactForm">' +
      '<input type="hidden" name="access_key" id="web3AccessKey" value="' + SB.web3.accessKey + '">' +
      '<input type="hidden" name="from_name" value="r/PranjalSapkota Mod Mail">' +
      '<input type="hidden" name="subject" value="New message from r/PranjalSapkota">' +
      '<div class="field-row"><div class="field"><label for="contactName">Your name</label><input type="text" name="name" id="contactName" placeholder="Ada Lovelace" autocomplete="name" required></div>' +
      '<div class="field"><label for="contactEmail">Email</label><input type="email" name="email" id="contactEmail" placeholder="ada@example.com" autocomplete="email" required></div></div>' +
      '<div class="field"><label for="contactSubject">Subject</label><input type="text" name="custom_subject" id="contactSubject" placeholder="Collab idea, question, hello..."></div>' +
      '<div class="field"><label for="contactStory">Message</label><textarea name="message" id="contactStory" rows="5" placeholder="What would you like to say?" required></textarea></div>' +
      '<div class="modal-foot"><span id="formStatusMsg" role="status" aria-live="polite" class="form-status">Or email <a href="' + SB.links[SB.links.length - 1].url + '" target="_blank" rel="noopener noreferrer">' + SB.email + "</a></span>" +
      '<button type="submit" id="contactSubmitBtn" class="btn primary">Send message</button></div></form></div></dialog>' +

      '<dialog id="loginModal" class="modal modal-sm" aria-labelledby="loginTitle"><div class="modal-box login-box">' +
      '<header class="modal-head"><h2 id="loginTitle">Log in or sign up</h2><button type="button" class="icon-btn" data-close aria-label="Close">' + ico("close", 20) + "</button></header>" +
      '<p class="modal-sub">One click with GitHub. Your account is created the first time you continue, so there is no separate sign-up form.</p>' +
      '<button type="button" class="btn github block" id="githubLogin">' + ico("github", 20) + "<span>Continue with GitHub</span></button>" +
      '<p class="form-status login-status" id="loginStatus" role="status" aria-live="polite"></p>' +
      '<p class="modal-sub small">We only read your public GitHub profile and email. <a href="privacy.html">Privacy note</a></p></div></dialog>' +

      '<dialog id="resumeModal" class="modal modal-wide" aria-labelledby="resumeTitle"><div class="modal-box">' +
      '<header class="modal-head"><h2 id="resumeTitle">Resume</h2><div class="modal-tools">' +
      '<a class="btn secondary" href="resume.pdf" download>' + ico("download", 18) + "<span>Download PDF</span></a>" +
      '<a class="btn secondary hide-sm" href="resume.pdf" target="_blank" rel="noopener noreferrer">' + ico("external", 18) + "<span>Open in new tab</span></a>" +
      '<button type="button" class="icon-btn" data-close aria-label="Close">' + ico("close", 20) + "</button></div></header>" +
      '<iframe id="resumeFrame" title="Resume PDF preview"></iframe>' +
      '<p class="modal-sub small">Can\'t see the preview? <a href="resume.pdf" target="_blank" rel="noopener noreferrer">Open the PDF</a>.</p></div></dialog>';

    document.addEventListener("click", function (e) {
      var o = e.target.closest("[data-open]");
      if (o) {
        e.preventDefault();
        openModal(o.getAttribute("data-open"));
        return;
      }
      if (e.target.closest("[data-close]")) { var d = e.target.closest("dialog"); if (d) d.close(); return; }
      if (e.target.tagName === "DIALOG") e.target.close(); // backdrop click
    });
    $$("dialog").forEach(function (d) {
      d.addEventListener("close", function () {
        document.body.classList.remove("modal-open");
        if (d.id === "resumeModal") $("#resumeFrame").removeAttribute("src");
        if (d._opener && document.contains(d._opener)) d._opener.focus();
      });
    });
    initContactForm();
    initLogin();
  }
  function initLogin() {
    var btn = $("#githubLogin"), status = $("#loginStatus");
    function reset() { btn.disabled = false; $("span", btn).textContent = "Continue with GitHub"; status.textContent = ""; }
    $("#loginModal")._reset = reset; // reopening (or coming back with the browser's Back button) starts clean
    window.addEventListener("pageshow", function (e) { if (e.persisted) reset(); });
    btn.addEventListener("click", function () {
      var label = $("span", btn);
      btn.disabled = true;
      label.textContent = "Opening GitHub...";
      status.textContent = "";
      A.signIn().then(function () {
        status.textContent = "Redirecting you to GitHub...";
      }, function (err) {
        btn.disabled = false;
        label.textContent = "Continue with GitHub";
        status.textContent = "Couldn't reach the login service" + (err && err.message ? " (" + err.message + ")" : "") + ". Please try again.";
      });
    });
  }
  function openModal(kind) {
    var d = $({ resume: "#resumeModal", login: "#loginModal" }[kind] || "#contactModal");
    if (!d || d.open) return;
    d._opener = document.activeElement;
    document.body.classList.add("modal-open");
    if (kind === "resume") $("#resumeFrame").setAttribute("src", "resume.pdf");
    d.showModal();
    if (kind === "login") { d._reset(); $("#githubLogin").focus(); }
    else if (kind !== "resume") { var f = $("#contactName"); if (f) f.focus(); }
  }

  function initContactForm() {
    var form = $("#contactForm");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = $("#contactSubmitBtn"), status = $("#formStatusMsg");
      var subject = $("#contactSubject").value.trim();
      var fd = new FormData(form);
      fd.set("subject", "[r/PranjalSapkota] " + (subject || "New message"));
      btn.disabled = true;
      btn.textContent = "Sending...";
      status.textContent = "Sending your message to the mods...";
      fetch(SB.web3.endpoint, { method: "POST", body: fd })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.status === 200 && j.success, j: j }; }); })
        .then(function (res) {
          if (res.ok) {
            btn.textContent = "Sent \u2713";
            status.textContent = "Message received. Thank you!";
            form.reset();
            setTimeout(function () { btn.disabled = false; btn.textContent = "Send message"; }, 3000);
          } else {
            btn.disabled = false;
            btn.textContent = "Send message";
            status.textContent = (res.j && res.j.message) || "That didn't go through. Please try again.";
          }
        })
        .catch(function () {
          btn.disabled = false;
          btn.textContent = "Send message";
          status.textContent = "Network issue. Please try again, or email " + SB.email + ".";
        });
    });
  }

  /* ---------- boot ---------- */
  function boot() {
    SB = window.SIDEBAR;
    renderTopbar();
    renderRail();
    renderSidebar();
    renderModals();
    paintJoin();
    A.onLoginResult(function (r) {
      if (r.ok) toast("Logged in as u/" + (r.viewer ? r.viewer.username : "you"));
      else toast("Login didn't complete: " + r.reason, 9000);
    });
    A.boot();
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-about-toggle]")) {
        var on = document.body.classList.toggle("about-open");
        $$("[data-about-toggle]").forEach(function (b) { b.setAttribute("aria-expanded", String(on)); });
      }
    });
  }

  window.RPS = {
    $: $, $$: $$, esc: esc, fmt: fmt, ico: ico, avatar: avatar, userAvatar: userAvatar, userUrl: userUrl, authorHTML: authorHTML, bareName: bareName, isMod: isMod, auth: A, stripTags: stripTags,
    setAdminAvatar: setAdminAvatar, voteHTML: voteHTML, toast: toast, paintJoin: paintJoin, setRailActive: setRailActive, openModal: openModal,
    boot: boot
  };
})();
