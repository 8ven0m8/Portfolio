/* r/PranjalSapkota: shared shell. Top bar, left rail, sidebar, theme, votes, modals, toast. */
(function () {
  "use strict";

  var SB; // window.SIDEBAR, assigned in boot() once data/sidebar.json has loaded

  var A = window.RPS_AUTH || { enabled: false, viewer: null, onChange: function () { }, boot: function () { } }; // js/auth.js
  var I = window.RPS_I18N, T = I.t, TH = I.th;   // js/i18n.js: T() = plain text, TH() = HTML-safe text for markup strings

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
    // Full numbers below 10k so a single vote is always visible; "12k" style above. Digits and the compact form follow the display language.
    return I.compact(n);
  }
  function stripTags(h) { var d = document.createElement("div"); d.innerHTML = h; return d.textContent || ""; }

  /* ---------- icons ---------- */
  var P = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    home: '<path d="M4 10.4a2 2 0 0 1 .7-1.5l6-5.1a2 2 0 0 1 2.6 0l6 5.1a2 2 0 0 1 .7 1.5V19a2 2 0 0 1-2 2h-3.5v-5.5h-5V21H6a2 2 0 0 1-2-2z"/>',
    popular: '<circle cx="12" cy="12" r="10"/><path d="M8 16l8-8M9 8h7v7"/>',
    news: '<path d="M7.5 21V4a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 21.5 4v15.5a1.5 1.5 0 0 1-1.5 1.5H4.5A2.5 2.5 0 0 1 2 18.5V9.5h5.5"/><rect x="10.5" y="5.5" width="4.5" height="4.5"/><path d="M17.5 6.5h1.5M17.5 9.5h1.5M10.5 13.5h8.5M10.5 17h8.5"/>',
    explore: '<circle cx="12" cy="6" r="3.6"/><circle cx="6" cy="17.5" r="3.6"/><circle cx="18" cy="17.5" r="3.6"/>',
    plus: '<path d="M12 3v18M3 12h18"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    up: '<path d="M12 3l9 10h-5.5v8h-7v-8H3z"/>',
    down: '<path d="M12 21L3 11h5.5V3h7v8H21z"/>',
    comment: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 20.5l1.3-4.4A8 8 0 1 1 21 12z"/>',
    /* chat + bell: Lucide "message-circle-more" and "bell" (https://lucide.dev, ISC licence, (c) Lucide Contributors; parts derive from
       Feather, MIT). Same 24px grid and 2px round stroke as every other icon here. */
    chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M8 12h.01"/><path d="M12 12h.01"/><path d="M16 12h.01"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    share: '<path d="M14 4l7 7-7 7M21 11H9a6 6 0 0 0-6 6v2"/>',
    pin: '<path d="M12 16v6M8 3h8l-1 7 3 3v3H6v-3l3-3z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    close: '<path d="M5 5l14 14M19 5L5 19"/>',
    pinloc: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    brief: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
    /* shield-check: Lucide (https://lucide.dev, ISC licence). Used by "Mod tools" in Settings. */
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    flame: '<path d="M12 2c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z"/>',
    sparkle: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/>',
    top: '<path d="M5 21V11M12 21V3M19 21v-7"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    chevronR: '<path d="M9 6l6 6-6 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    globe: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.7 2.6 4 5.8 4 9.5s-1.3 6.9-4 9.5c-2.7-2.6-4-5.8-4-9.5s1.3-6.9 4-9.5z"/>',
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
    var dm = $("#amDark");
    if (dm) dm.setAttribute("aria-checked", String(t === "dark"));
    var mt = $("#moreTheme");
    if (mt) mt.innerHTML = ico(t === "light" ? "moon" : "sun", 20) + "<span>" + TH(t === "light" ? "theme.dark" : "theme.light") + "</span>";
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
    var done = function () { toast(T("toast.linkCopied")); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { toast(url); });
    } else { toast(url); }
  });

  /* ---------- join ---------- */
  function paintJoin() {
    var j = joined();
    $$("[data-join]").forEach(function (b) {
      b.textContent = T(j ? "join.joined" : "join.join");
      b.classList.toggle("is-joined", j);
      b.setAttribute("aria-pressed", String(j));
    });
    $$("[data-members]").forEach(function (el) {
      el.textContent = I.num(SB.about.members + (j ? 1 : 0));
    });
  }
  document.addEventListener("click", function (e) {
    if (!e.target.closest("[data-join]")) return;
    if (A.enabled && !A.viewer) { openModal("login"); return; }   // logged out: Join asks you to log in first (same modal as Log In / Sign Up)
    LS.set("rps:joined", !joined());
    paintJoin();
    toast(T(joined() ? "toast.joined" : "toast.left"));
  });

  /* ---------- top bar ---------- */
  function renderTopbar() {
    $("#topbar").innerHTML =
      '<button type="button" class="icon-btn menu-btn" id="menuBtn" aria-label="' + TH("nav.open") + '" aria-expanded="false" aria-controls="rail">' + ico("menu", 22) + "</button>" +
      '<a class="logo" href="index.html" aria-label="' + TH("nav.home") + '">' +
      '<svg class="logo-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#ff4500"/><ellipse cx="16" cy="18.5" rx="8.2" ry="5.8" fill="#fff"/><circle cx="12.7" cy="17.6" r="1.7" fill="#ff4500"/><circle cx="19.3" cy="17.6" r="1.7" fill="#ff4500"/><path d="M13 21c1.9 1.3 4.1 1.3 6 0" stroke="#ff4500" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M16 12.7l1.2-4.6 3.8.9" stroke="#fff" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="22.2" cy="9.4" r="1.7" fill="#fff"/><circle cx="8.6" cy="14.6" r="2" fill="#fff"/><circle cx="23.4" cy="14.6" r="2" fill="#fff"/></svg>' +
      /* wordmark images: desktop only (>= 900px, rail inline). Below 900px the original round icon (+ the old text word at 600-899) shows, unchanged. alt is empty: the link's aria-label names it. */
      '<img class="logo-img logo-img-light" src="images/Reddit_wordmark_lightmode.svg" alt="" width="76" height="22">' +
      '<img class="logo-img logo-img-dark" src="images/reddit_wordmark_darkmode.svg" alt="" width="76" height="22">' +
      '<span class="logo-word">reddit</span></a>' +
      '<form class="search" id="searchForm" role="search" autocomplete="off">' +
      '<span class="search-ico">' + ico("search", 20) + "</span>" +
      '<input id="searchInput" type="search" name="q" placeholder="' + TH("search.placeholder") + '" aria-label="' + TH("search.label") + '" enterkeyhint="search">' +
      '<button type="button" class="search-clear" id="searchClear" aria-label="' + TH("search.clear") + '" hidden>' + ico("close", 16) + "</button></form>" +
      '<div class="top-actions">' +
      /* right side, like Reddit: [message the mods] [bell, logged in only] [avatar]. The theme switch lives in the menus only
         (account dropdown > Settings > Dark mode, and the logged-out "..." menu). On phones the message icon moves into the menu. */
      '<button type="button" class="icon-btn hide-phone" id="modsBtn" data-open="contact" aria-label="' + TH("mods.message") + '" title="' + TH("mods.message") + '">' + ico("chat", 22) + "</button>" +
      notifHTML() +
      authHTML() +
      '<div class="more" id="moreWrap"><button type="button" class="icon-btn" id="moreBtn" aria-label="' + TH("menu.more") + '" aria-haspopup="true" aria-expanded="false" aria-controls="moreMenu">' + ico("dots", 22) + "</button>" +
      /* Logged out: two views in one panel, like the account dropdown (main list, then the language picker). No "Site admin" here: the editor
         link lives in Settings for the logged-in admin only (the editor is still reachable at /admin/ by URL). */
      '<div class="menu" id="moreMenu" hidden>' +
      '<div class="am-view" id="moreMain">' +
      '<button type="button" class="nav-item only-xs" data-signup>' + ico("popular", 20) + "<span>" + TH("auth.signUp") + "</span></button>" +
      '<button type="button" class="nav-item" id="moreTheme"></button>' +
      '<button type="button" class="nav-item only-phone" data-open="contact">' + ico("chat", 20) + "<span>" + TH("mods.message") + "</span></button>" +
      '<button type="button" class="nav-item" data-open="resume">' + ico("file", 20) + "<span>" + TH("resume.title") + "</span></button>" +
      langRowHTML("moreLang") + "</div>" +
      langViewHTML("moreLang", "moreLangTitle", "menu.backToMenu") +
      "</div></div></div>";

    initMoreMenu();
    syncMore();
    syncNotif();
    $$("#moreMenu [data-signup]").forEach(function (b) { b.hidden = !!A.viewer || isDecapAdmin(); });
    var page = document.body.getAttribute("data-page");
    var input = $("#searchInput"), clear = $("#searchClear");
    /* phone (<= 599px): short placeholder "Search"; wider screens keep "Search r/PranjalSapkota". aria-label stays descriptive. */
    var phoneMQ = window.matchMedia("(max-width: 599px)");
    function syncPlaceholder() { input.placeholder = T(phoneMQ.matches ? "search.placeholderShort" : "search.placeholder"); }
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
    $("#moreTheme").addEventListener("click", toggleTheme);
    setTheme(getTheme());
  }

  /* ---------- auth (header buttons / account menu, login modal) ---------- */
  /* Visitor accounts are Supabase + GitHub (js/auth.js, config in js/supabase-config.js).
     While that config is still a placeholder (A.enabled === false) nothing changes: Sign Up shows a toast
     and Log In goes to the Decap CMS editor, exactly as before. */
  var AUTH = {
    loginUrl: "admin/",                       // Decap CMS: "Login with GitHub" (used while accounts are off)
    signUp: function () { toast(T("toast.signUpClosed")); }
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
    A.signOut().then(function () { toast(T("toast.loggedOut")); }, function () { toast(T("toast.logoutFailed")); });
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
  function adminLabel() { return T("account.adminLabel", { name: "8ven0m8" }); }
  function cmsLabel() { return T("account.cmsOnly"); }
  function menuItem(icon, label, href, attrs) {
    return (href ? '<a class="nav-item" href="' + href + '"' : '<button type="button" class="nav-item"') + (attrs || "") + ">" + ico(icon, 20) + "<span>" + esc(label) + "</span>" + (href ? "</a>" : "</button>");
  }
  /* Display language: the row (current language in its own script) opens a picker sub-panel inside the same dropdown, in both the account
     dropdown (Settings) and the logged-out "..." menu. Picking one saves rps:lang and reloads (js/i18n.js setLang). */
  function langName(code) { for (var i = 0; i < I.langs.length; i++) if (I.langs[i].code === code) return I.langs[i].name; return code; }
  function langRowHTML(controls) {
    return '<button type="button" class="nav-item am-lang" data-lang data-keep aria-expanded="false" aria-controls="' + controls + '">' + ico("globe", 20) + '<span class="am-grow">' + TH("lang.row") + '</span><span class="am-val" lang="' + I.lang + '">' + esc(langName(I.lang)) + "</span>" + ico("chevronR", 18) + "</button>";
  }
  function langViewHTML(id, titleId, backKey) {
    var h = '<div class="am-view" id="' + id + '" role="group" aria-labelledby="' + titleId + '" hidden>' +
      '<div class="am-subhead"><button type="button" class="icon-btn am-back" data-lang-back data-keep aria-label="' + TH(backKey) + '">' + ico("back", 20) + '</button><h2 class="am-title" id="' + titleId + '">' + TH("lang.row") + "</h2></div>" +
      '<hr class="am-sep"><div role="radiogroup" aria-labelledby="' + titleId + '">';
    I.langs.forEach(function (l) {
      var on = l.code === I.lang;
      h += '<button type="button" class="nav-item am-opt" role="radio" aria-checked="' + on + '" lang="' + l.code + '" data-keep data-set-lang="' + l.code + '"><span class="am-grow">' + esc(l.name) + "</span>" + (on ? ico("check", 18) : "") + "</button>";
    });
    return h + "</div></div>";
  }
  /* Logged-in dropdown: three views inside one panel. Main = View Profile row, Settings, Log out. Settings = back + title, then
     Dark mode switch, Resume, Site admin (admin only), Display language. Language = back + the picker. Switching is done by showView(). */
  function accountViewsHTML(v) {
    var badge = v.isAdmin ? '<span class="am-badge" title="' + TH("account.admin") + '">' + ico("check", 10) + '<span class="sr-only">' + TH("account.admin") + "</span></span>" : "";
    return '<div class="am-view" id="amMain">' +
      '<a class="am-profile" href="' + esc(userUrl(v.username)) + '"><span class="am-ava">' + userAvatar(v.username, v.avatar, 32) + badge + "</span>" +
      '<span class="am-who"><span class="am-who-main">' + TH("account.viewProfile") + '</span><span class="am-who-sub">u/' + esc(v.username) + "</span></span></a>" +
      '<hr class="am-sep">' +
      '<button type="button" class="nav-item" id="amSettingsBtn" data-keep aria-expanded="false" aria-controls="amSettings">' + ico("settings", 20) + '<span class="am-grow">' + TH("account.settings") + "</span>" + ico("chevronR", 18) + "</button>" +
      '<hr class="am-sep">' +
      menuItem("logout", T("account.logout"), "", " data-logout") + "</div>" +
      '<div class="am-view" id="amSettings" role="group" aria-labelledby="amSettingsTitle" hidden>' +
      '<div class="am-subhead"><button type="button" class="icon-btn am-back" id="amBack" data-keep aria-label="' + TH("account.backToMenu") + '">' + ico("back", 20) + '</button><h2 class="am-title" id="amSettingsTitle">' + TH("account.settings") + "</h2></div>" +
      '<hr class="am-sep">' +
      '<button type="button" class="nav-item" id="amDark" role="switch" aria-checked="' + (getTheme() === "dark") + '" data-keep>' + ico("moon", 20) + '<span class="am-grow">' + TH("account.darkMode") + '</span><span class="am-switch" aria-hidden="true"></span></button>' +
      '<button type="button" class="nav-item only-phone" data-open="contact">' + ico("chat", 20) + "<span>" + TH("mods.message") + "</span></button>" +
      '<button type="button" class="nav-item" data-open="resume">' + ico("file", 20) + "<span>" + TH("resume.title") + "</span></button>" +
      (v.isAdmin ? menuItem("shield", T("account.modTools"), "/admin/mod.html") : "") +
      (v.isAdmin ? menuItem("brief", T("account.siteAdmin"), "/admin/") : "") +
      langRowHTML("amLang") + "</div>" +
      langViewHTML("amLang", "amLangTitle", "account.backToSettings");
  }
  function accountMenu(avatarHTML, label, head, items, cls) {
    return '<div class="auth" id="auth"><div class="auth-wrap">' +
      '<button type="button" class="auth-user' + (cls || "") + '" id="authBtn" aria-expanded="false" aria-controls="authMenu" aria-label="' + esc(T("account.menuLabel", { label: label })) + '" title="' + esc(label) + '">' + avatarHTML + "</button>" +
      '<div class="menu auth-menu" id="authMenu" hidden>' + (head ? '<p class="menu-head">' + head + "</p>" : "") + items + "</div></div></div>";
  }
  function authHTML() {
    var v = A.viewer;
    if (v) {
      return accountMenu(userAvatar(v.username, v.avatar, 32),
        v.isAdmin ? adminLabel() : "u/" + v.username, "", accountViewsHTML(v));
    }
    if (isDecapAdmin()) {
      if (!A.enabled) {
        return '<div class="auth" id="auth"><a class="auth-user" href="' + AUTH.loginUrl + '" title="' + esc(adminLabel()) + '" aria-label="' + esc(adminLabel()) + '">' +
          userAvatar("8ven0m8", "", 32) + "</a></div>";
      }
      return accountMenu(userAvatar("8ven0m8", "", 32), cmsLabel(), TH("account.cmsHead"),
        menuItem("brief", T("account.admin"), AUTH.loginUrl) + menuItem("github", T("account.login"), "", " data-login"), " cms-only");
    }
    return '<div class="auth" id="auth">' +
      '<button type="button" class="btn grey hide-xs" data-signup>' + TH("auth.signUp") + "</button>" +
      '<a class="btn brand" href="' + AUTH.loginUrl + '" data-login>' + TH("auth.logIn") + "</a></div>";
  }
  /* Swap the header auth area when the viewer changes (SDK finished loading, logout, ...). */
  function paintAuth() {
    var cur = $("#auth");
    if (!cur) return;
    cur.outerHTML = authHTML();
    syncMore();
    syncNotif();
    var signedIn = !!A.viewer || isDecapAdmin();
    $$("#moreMenu [data-signup]").forEach(function (b) { b.hidden = signedIn; });
  }
  A.onChange(function () { paintAuth(); if (SB) paintJoin(); });

  /* Logged in: the account dropdown holds everything the "..." button held, so "..." is removed (hidden attribute: out of layout and
     out of the accessibility tree). Logged out, and in the CMS-only state (no Settings panel there), "..." stays. */
  function syncMore() {
    var w = $("#moreWrap");
    if (!w) return;
    var gone = !!A.viewer;
    w.hidden = gone;
    if (gone) { var mm = $("#moreMenu"), mb = $("#moreBtn"); if (mm) mm.hidden = true; if (mb) mb.setAttribute("aria-expanded", "false"); }
  }

  /* Account dropdown: disclosure pattern (button with aria-expanded + panel), closes on outside click / Escape / item click.
     Rows marked data-keep (Settings, back, dark switch, language) act inside the panel and do not close it.
     Handlers are on document so they survive repaints. */
  function showView(name, focus) {   // name: "main" | "settings" | "lang"
    var views = { main: $("#amMain"), settings: $("#amSettings"), lang: $("#amLang") }, row = $("#amSettingsBtn"), lrow = $("#amSettings .am-lang");
    if (!views.main || !views.settings || !row) return;
    Object.keys(views).forEach(function (k) { if (views[k]) views[k].hidden = k !== name; });
    row.setAttribute("aria-expanded", String(name !== "main"));
    if (lrow) lrow.setAttribute("aria-expanded", String(name === "lang"));
    if (focus === false) return;
    /* entering a view lands on its Back button; leaving it returns to the row that opened it */
    var target = name === "main" ? row : name === "settings" ? ($("#amBack") || row) : $("#amLang [data-lang-back]");
    if (focus === "row" && name === "settings") target = lrow;
    if (target) target.focus();
  }
  function setAuthMenu(open) {
    var b = $("#authBtn"), m = $("#authMenu");
    if (!b || !m) return;
    m.hidden = !open;
    b.setAttribute("aria-expanded", String(open));
    if (!open) showView("main", false);   // always reopen on the main view
  }
  function authItems() {
    return $$("#authMenu a[href], #authMenu button").filter(function (el) { return el.offsetParent !== null; });
  }
  document.addEventListener("click", function (e) {
    var m = $("#authMenu");
    if (!m) return;
    if (e.target.closest("#authBtn")) { setAuthMenu(m.hidden); return; }
    var item = e.target.closest("#authMenu a, #authMenu button");
    if (!m.hidden && (!e.target.closest(".auth-wrap") || (item && !item.hasAttribute("data-keep")))) setAuthMenu(false);
  }, true);
  document.addEventListener("click", function (e) {
    if (e.target.closest("#amSettingsBtn")) showView("settings");
    else if (e.target.closest("#amBack")) showView("main");
    else if (e.target.closest("#amDark")) toggleTheme();
    else if (e.target.closest("#amSettings [data-lang]")) showView("lang");
    else if (e.target.closest("#amLang [data-lang-back]")) showView("settings", "row");
    else if (e.target.closest("#moreMain [data-lang]")) showMoreView("lang");
    else if (e.target.closest("#moreLang [data-lang-back]")) showMoreView("main", "row");
    else {
      var o = e.target.closest("[data-set-lang]");
      if (o) pickLang(o.getAttribute("data-set-lang"));
    }
  });
  /* Choosing the language that is already active only closes the panel; any other choice is saved and the page reloads in it. */
  function pickLang(code) {
    if (code === I.lang) {
      var am = $("#authMenu"), mm = $("#moreMenu");
      if (am && !am.hidden) { setAuthMenu(false); $("#authBtn").focus(); }
      else if (mm && !mm.hidden) { setMore(false); $("#moreBtn").focus(); }
      return;
    }
    if (!I.setLang(code)) toast(T("lang.saveFailed"));
  }
  document.addEventListener("keydown", function (e) {
    var m = $("#authMenu");
    if (!m) return;
    if (e.key === "Escape" && !m.hidden) { setAuthMenu(false); $("#authBtn").focus(); return; }
    if (e.key === "ArrowDown" && document.activeElement === $("#authBtn")) {   // ArrowDown on the avatar opens (if needed) and enters the panel
      e.preventDefault(); if (m.hidden) setAuthMenu(true);
      var first = authItems()[0]; if (first) first.focus();
      return;
    }
    if (m.hidden || !m.contains(document.activeElement) || ["ArrowDown", "ArrowUp", "Home", "End"].indexOf(e.key) < 0) return;
    var els = authItems(), i = els.indexOf(document.activeElement);
    if (!els.length) return;
    e.preventDefault();
    i = e.key === "Home" ? 0 : e.key === "End" ? els.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length;
    els[i].focus();
  });
  document.addEventListener("focusout", function (e) {   // Tab past the panel closes it; focus stays where the user sent it
    var m = $("#authMenu");
    if (m && !m.hidden && e.relatedTarget && !e.relatedTarget.closest(".auth-wrap")) setAuthMenu(false);
  });

  /* "..." overflow menu (logged out): simple disclosure (button + panel), closes on outside click / Escape / item click.
     Rows marked data-keep (language row, back, the language options) act inside the panel and do not close it. */
  function showMoreView(name, focus) {   // name: "main" | "lang"
    var main = $("#moreMain"), lang = $("#moreLang"), row = $("#moreMain .am-lang");
    if (!main || !lang) return;
    main.hidden = name !== "main";
    lang.hidden = name !== "lang";
    if (row) row.setAttribute("aria-expanded", String(name === "lang"));
    if (focus === false) return;
    var target = name === "lang" ? $("#moreLang [data-lang-back]") : (focus === "row" ? row : null);
    if (target) target.focus();
  }
  function setMore(open) {
    var btn = $("#moreBtn"), menu = $("#moreMenu");
    if (!btn || !menu) return;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (!open) showMoreView("main", false);   // always reopen on the main list
  }
  function initMoreMenu() {
    var btn = $("#moreBtn"), menu = $("#moreMenu");
    btn.addEventListener("click", function (e) { e.stopPropagation(); setMore(menu.hidden); });
    menu.addEventListener("click", function (e) { var el = e.target.closest("a, button"); if (el && !el.hasAttribute("data-keep")) setMore(false); });
    document.addEventListener("click", function (e) { if (!menu.hidden && !e.target.closest(".more")) setMore(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) { setMore(false); btn.focus(); }
    });
  }
  function toggleTheme() { setTheme(getTheme() === "dark" ? "light" : "dark"); }

  /* ---------- notifications (bell + dropdown, logged in only) ---------- */
  /* The content comes from js/notifications.js, which plugs in with
       RPS_NOTIFS.setProvider(function (viewer) { return [ ...items ] | Promise<[ ...items ]>; })
       (it runs when a visitor logs in and each time the panel opens) or push a list yourself with RPS_NOTIFS.setItems([...]).
       RPS_NOTIFS.setHandlers({ open: fn(item, wasUnread) -> Promise?, markAll: fn() -> Promise? }) is called when a row is chosen
       (a plain click waits for the returned promise, at most 800 ms, before it navigates) and when "Mark all as read" is pressed.
     An item is { id, icon, avatar, text, time, link, unread }:
       id      opaque string handed back to the open handler
       icon    an icon name from the P table above ("comment", "up", "star", ...); anything else falls back to "bell"
       avatar  optional { user, url } (a visitor's round picture, an initial if it fails) or { sub: true } (the community icon); replaces the icon
       text    plain text (escaped here)
       time    ISO string or ms timestamp, shown relative in the display language; any other string is shown as given
       link    http(s) or relative URL; optional, a row without one is not a link
       unread  true shows the dot, and counts toward the badge on the bell (hidden at 0, "9+" above 9) */
  var NF = { provider: null, items: [], state: "ready", seq: 0, onOpen: null, onMarkAll: null };   // state: ready | loading | error
  function notifHTML() {
    return '<div class="notif" id="notif"' + (A.viewer ? "" : " hidden") + ">" +
      '<button type="button" class="icon-btn notif-btn" id="notifBtn" aria-expanded="false" aria-controls="notifMenu" aria-label="' + TH("notif.title") + '" title="' + TH("notif.title") + '">' +
      ico("bell", 22) + '<span class="notif-badge" id="notifBadge" aria-hidden="true" hidden></span></button>' +
      '<div class="menu notif-menu" id="notifMenu" role="region" aria-labelledby="notifTitle" hidden>' +
      '<div class="notif-head"><h2 class="notif-title" id="notifTitle">' + TH("notif.title") + '</h2>' +
      '<button type="button" class="notif-markall" id="notifMarkAll" hidden>' + TH("notif.markAll") + "</button></div>" +
      '<div class="notif-body" id="notifBody"></div></div></div>';
  }
  function notifItem(n) {
    n = n || {};
    var link = "";
    try { var u = new URL(String(n.link || ""), location.href); if (n.link && /^https?:$/.test(u.protocol)) link = u.href; } catch (e) { /* bad URL: not a link */ }
    var t = n.time, when = "";
    if (t !== undefined && t !== null && t !== "") when = I.ago(typeof t === "number" ? t : String(t)) || String(t);
    var av = n.avatar && typeof n.avatar === "object" ? (n.avatar.sub ? { sub: true } : n.avatar.user ? { user: String(n.avatar.user), url: String(n.avatar.url || "") } : null) : null;
    return { id: String(n.id || ""), icon: P[n.icon] ? n.icon : "bell", avatar: av, text: String(n.text || ""), time: when, link: link, unread: !!n.unread };
  }
  function notifIcon(it) {
    if (it.avatar && it.avatar.sub) return '<span class="notif-ico has-av">' + avatar("r/PranjalSapkota", 32) + "</span>";
    if (it.avatar) return '<span class="notif-ico has-av">' + userAvatar(it.avatar.user, it.avatar.url, 32) + "</span>";
    return '<span class="notif-ico">' + ico(it.icon, 20) + "</span>";
  }
  function notifUnread() { return NF.items.filter(function (n) { return n.unread; }).length; }
  function paintNotif() {
    var body = $("#notifBody"), btn = $("#notifBtn"), badge = $("#notifBadge");
    if (!body || !btn || !badge) return;
    var n = notifUnread(), all = $("#notifMarkAll");
    badge.hidden = !n;
    badge.textContent = n > 9 ? I.num(9) + "+" : I.num(n);
    if (all) { all.hidden = !NF.items.length; all.disabled = !n; }
    btn.setAttribute("aria-label", n ? T("notif.unreadLabel", { count: n }) : T("notif.title"));
    var h;
    if (NF.state === "loading" && !NF.items.length) h = '<p class="notif-state" role="status">' + TH("notif.loading") + "</p>";
    else if (NF.state === "error" && !NF.items.length) h = '<p class="notif-state" role="alert">' + TH("notif.error") + "</p>";
    else if (!NF.items.length) {
      h = '<div class="notif-empty">' + ico("bell", 40) + '<p class="notif-empty-title">' + TH("notif.emptyTitle") + '</p><p class="notif-empty-sub">' + TH("notif.emptySub") + "</p></div>";
    } else {
      h = '<ul class="notif-list">' + NF.items.map(function (it, i) {
        var inner = notifIcon(it) + '<span class="notif-main"><span class="notif-text">' + esc(it.text) + "</span>" +
          (it.time ? '<span class="notif-time">' + esc(it.time) + "</span>" : "") + "</span>" +
          (it.unread ? '<span class="notif-dot" aria-hidden="true"></span><span class="sr-only">' + TH("notif.unread") + "</span>" : "");
        var cls = "notif-item" + (it.unread ? " is-unread" : "");
        return "<li>" + (it.link ? '<a class="' + cls + '" href="' + esc(it.link) + '" data-ni="' + i + '">' + inner + "</a>" : '<div class="' + cls + '">' + inner + "</div>") + "</li>";
      }).join("") + "</ul>";
    }
    body.innerHTML = h;
  }
  function notifSetItems(list) {
    NF.items = (Array.isArray(list) ? list : []).map(notifItem);
    NF.state = "ready";
    paintNotif();
  }
  function notifRefresh() {
    if (!NF.provider || !A.viewer) return;
    var seq = ++NF.seq;
    NF.state = "loading"; paintNotif();
    var out;
    try { out = Promise.resolve(NF.provider(A.viewer)); } catch (e) { out = Promise.reject(e); }
    out.then(function (list) { if (seq === NF.seq) notifSetItems(list); },
      function () { if (seq === NF.seq) { NF.state = "error"; paintNotif(); } });
  }
  /* A row was chosen: drop its dot at once, tell the owner of the list, and (for a plain click) wait briefly for that to land before leaving
     the page, because a navigation can cancel a request that is still in flight. */
  function notifOpen(e, a) {
    var it = NF.items[Number(a.getAttribute("data-ni"))];
    if (!it) return;
    var was = it.unread, p;
    if (was) { it.unread = false; setTimeout(paintNotif, 0); }   // after this click has finished, so the link being activated is not replaced under it
    try { p = NF.onOpen ? NF.onOpen(it, was) : null; } catch (x) { p = null; }
    if (!p || typeof p.then !== "function" || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank") return;
    e.preventDefault();
    var done = false;
    function once() { if (!done) { done = true; location.href = it.link; } }
    p.then(once, once);
    setTimeout(once, 800);
  }
  function notifMarkAll() {
    if (!notifUnread()) return;
    NF.items.forEach(function (it) { it.unread = false; });
    paintNotif();
    var b = $("#notifBtn"); if (b) b.focus();
    var p;
    try { p = NF.onMarkAll ? NF.onMarkAll() : null; } catch (x) { p = null; }
    if (p && typeof p.then === "function") p.then(notifRefresh, notifRefresh);
  }
  window.RPS_NOTIFS = {
    setProvider: function (fn) { NF.provider = typeof fn === "function" ? fn : null; notifRefresh(); },
    setHandlers: function (h) { h = h || {}; NF.onOpen = typeof h.open === "function" ? h.open : null; NF.onMarkAll = typeof h.markAll === "function" ? h.markAll : null; },
    setItems: notifSetItems,
    refresh: notifRefresh,
    unread: notifUnread
  };
  function setNotif(open) {
    var b = $("#notifBtn"), m = $("#notifMenu");
    if (!b || !m) return;
    if (open) { var am = $("#authMenu"); if (am && !am.hidden) setAuthMenu(false); }   // one dropdown at a time
    m.hidden = !open;
    b.setAttribute("aria-expanded", String(open));
    if (open) notifRefresh();
  }
  /* The bell exists only for a logged-in visitor (no account, no notifications); called on every auth change. */
  function syncNotif() {
    var w = $("#notif");
    if (!w) return;
    var on = !!A.viewer;
    w.hidden = !on;
    if (!on) { setNotif(false); NF.items = []; NF.state = "ready"; }
    paintNotif();
    if (on) notifRefresh();
  }
  /* Disclosure pattern like the account dropdown: closes on outside click (capture, so stopPropagation elsewhere can't skip it),
     Escape, Tab past the panel, and when a row is chosen. */
  document.addEventListener("click", function (e) {
    var m = $("#notifMenu");
    if (!m) return;
    if (e.target.closest("#notifBtn")) { setNotif(m.hidden); return; }
    if (e.target.closest("#notifMarkAll")) { notifMarkAll(); return; }
    var row = e.target.closest("#notifMenu a[data-ni]");
    if (row) notifOpen(e, row);
    if (!m.hidden && (!e.target.closest("#notif") || e.target.closest("#notifMenu a"))) setNotif(false);
  }, true);
  document.addEventListener("keydown", function (e) {
    var m = $("#notifMenu");
    if (e.key === "Escape" && m && !m.hidden) { setNotif(false); $("#notifBtn").focus(); }
  });
  document.addEventListener("focusout", function (e) {
    var m = $("#notifMenu");
    if (m && !m.hidden && e.relatedTarget && !e.relatedTarget.closest("#notif")) setNotif(false);
  });

  /* ---------- left rail ---------- */
  /* RECENT: the last 5 subreddits the visitor opened from the rail, newest first, kept per browser in localStorage ("rps:recent", an array of names). Hidden entirely when empty or when storage is blocked. */
  var RECENT_KEY = "rps:recent", RECENT_MAX = 5;
  function subByName(n) {
    var l = window.SUBREDDITS || [];
    for (var i = 0; i < l.length; i++) if (l[i].name.toLowerCase() === String(n).toLowerCase()) return l[i];
    return null;
  }
  function readRecent() {
    try {
      var v = JSON.parse(localStorage.getItem(RECENT_KEY));
      if (!Array.isArray(v)) return [];
      var out = [];
      v.forEach(function (n) {
        var s = typeof n === "string" ? subByName(n) : null;   /* unknown names are ignored; canonical casing comes from the JSON */
        if (s && out.indexOf(s) < 0) out.push(s);
      });
      return out.slice(0, RECENT_MAX);
    } catch (e) { return []; }
  }
  function pushRecent(name) {   /* synchronous, so it lands before the same-tab navigation unloads the page */
    var s = subByName(name);
    if (!s) return;
    try {
      var names = readRecent().map(function (x) { return x.name; }).filter(function (n) { return n !== s.name; });
      names.unshift(s.name);
      localStorage.setItem(RECENT_KEY, JSON.stringify(names.slice(0, RECENT_MAX)));
    } catch (e) { /* storage blocked: nothing is shown */ }
  }
  /* An icon that is missing from the JSON or fails to load (404, blocked) shows the default community icon. */
  var SUB_DEFAULT = "images/subreddits/_default.png";
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (!img || img.tagName !== "IMG" || !img.hasAttribute("data-sub-fallback")) return;
    img.removeAttribute("data-sub-fallback");   // one try only, so a missing default can't loop
    img.src = SUB_DEFAULT;
  }, true);
  function subRowHtml(s, star) {
    return '<div class="sub-row"><a class="nav-item sub-link" href="https://www.reddit.com/r/' + encodeURIComponent(s.name) + '/" data-sub="' + esc(s.name) + '">' +
      '<img class="sub-ico" src="' + esc(s.icon || SUB_DEFAULT) + '" data-sub-fallback alt="" width="32" height="32" decoding="async">' +
      '<span class="sub-name">r/' + esc(s.name) + "</span></a>" +
      (star ? '<button type="button" class="sub-star" aria-pressed="false" aria-label="' + esc(T("rail.favorite", { name: "r/" + s.name })) + '">' + ico("star", 20) + "</button>" : "") + "</div>";
  }
  function renderRecent() {
    var box = $(".rail-recent");
    if (!box) return;
    var l = readRecent();
    $(".recent-list", box).innerHTML = l.map(function (s) { return subRowHtml(s, false); }).join("");
    box.hidden = !l.length;
  }
  function railLink(icon, label, href, extra) {
    return '<a class="nav-item" href="' + href + '"' + (extra || "") + ">" + ico(icon, 20) + "<span>" + label + "</span></a>";
  }
  function renderRail() {
    var subs = window.SUBREDDITS || [];
    var h = '<div class="rail-inner">' +
      '<a class="nav-item" href="index.html" data-nav="home">' + ico("home", 20) + "<span>" + TH("nav.home") + "</span></a>" +
      '<button type="button" class="nav-item" data-fake="nav.popular">' + ico("popular", 20) + "<span>" + TH("nav.popular") + "</span></button>" +
      '<button type="button" class="nav-item" data-fake="nav.news">' + ico("news", 20) + "<span>" + TH("nav.news") + "</span></button>" +
      '<button type="button" class="nav-item" data-fake="nav.explore">' + ico("explore", 20) + "<span>" + TH("nav.explore") + "</span></button>" +
      '<button type="button" class="nav-item" data-fake="nav.startCommunity">' + ico("plus", 20) + "<span>" + TH("nav.startCommunity") + "</span></button>" +
      '<hr class="rail-sep">' +
      '<div class="rail-recent" hidden><details class="rail-sec" open><summary><span>' + TH("rail.recent") + "</span>" + ico("chevron", 16) + "</summary>" +
      '<div class="recent-list"></div></details><hr class="rail-sep"></div>' +
      '<details class="rail-sec" open><summary><span>' + TH("rail.communities") + "</span>" + ico("chevron", 16) + "</summary>" +
      '<button type="button" class="nav-item" data-fake="nav.manageCommunities">' + ico("settings", 20) + "<span>" + TH("nav.manageCommunities") + "</span></button>";
    /* Real programming subreddits (data/subreddits.json). Plain same-tab links to reddit.com: no target attribute. The star is a sibling button (not nested in the link), visual only. */
    subs.forEach(function (s) { h += subRowHtml(s, true); });
    h += "</details><hr class=\"rail-sep\">" +
      '<details class="rail-sec" open><summary><span>' + TH("rail.resources") + "</span>" + ico("chevron", 16) + "</summary>" +
      '<button type="button" class="nav-item" data-open="resume">' + ico("file", 20) + "<span>" + TH("resume.title") + "</span></button>";
    SB.links.forEach(function (l) {
      if (l.icon === "mail") return;
      h += '<a class="nav-item" href="' + l.url + '" target="_blank" rel="noopener noreferrer">' + ico(l.icon, 20) + "<span>" + l.label + "</span></a>";
    });
    h += "</details>" +
      '<p class="rail-foot">r/PranjalSapkota &middot; ' + TH("footer.location") + "<br>&copy; 2026 Pranjal Sapkota<br><a href=\"privacy.html\">" + TH("footer.privacy") + "</a></p></div>";
    $("#rail").innerHTML = h;

    $$("[data-fake]", $("#rail")).forEach(function (b) {
      b.addEventListener("click", function () { toast(T("toast.justForShow", { name: T(b.getAttribute("data-fake")) })); });
    });
    renderRecent();
    /* One delegated listener for COMMUNITIES and RECENT rows: record first, then let the link navigate. */
    $("#rail").addEventListener("click", function (e) {
      var a = e.target.closest("a[data-sub]");
      if (a) pushRecent(a.getAttribute("data-sub"));
    });
    window.addEventListener("pageshow", renderRecent);   /* back/forward cache: current again when the visitor returns from reddit.com */
    window.addEventListener("storage", function (e) { if (e.key === RECENT_KEY || e.key === null) renderRecent(); });
    $$(".sub-star", $("#rail")).forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.preventDefault(); e.stopPropagation();   /* never navigates or closes the phone rail; the fill is local and not saved */
        b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      });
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
      rt.setAttribute("aria-label", T(c ? "nav.expand" : "nav.collapse"));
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
      menu.setAttribute("aria-label", T(o ? "nav.close" : "nav.open"));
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
      var on = !flair && document.body.getAttribute("data-page") === "feed";   /* only Home carries data-nav now; flair filters live in the feed's chips */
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
    h += widget(TH("sidebar.about"),
      '<p class="about-name">' + esc(SB.name) + "</p>" +
      '<p class="about-bio">' + esc(a.bio) + "</p>" +
      '<ul class="about-facts"><li>' + ico("pinloc", 18) + "<span>" + esc(a.location) + "</span></li><li>" + ico("brief", 18) + "<span>" + esc(a.status) + "</span></li></ul>" +
      '<div class="stats"><div><strong data-members>' + I.num(a.members) + "</strong><span>" + TH("sidebar.members") + "</span></div>" +
      "<div><strong>" + I.num(Number(a.online)) + '</strong><span><i class="online-dot"></i>' + TH("sidebar.online") + "</span></div>" +
      "<div><strong>" + esc(a.rank) + "</strong><span>" + esc(a.rankNote) + "</span></div></div>", "about");

    var rules = '<ol class="rules">';
    SB.rules.forEach(function (r, i) {
      rules += "<li><details><summary><span class=\"rule-n\">" + I.num(i + 1) + '.</span><span class="rule-t">' + esc(r.t) + "</span>" + ico("chevron", 16) + "</summary><p>" + esc(r.d) + "</p></details></li>";
    });
    h += widget(TH("sidebar.rules"), rules + "</ol>");

    var mods = "";
    SB.mods.forEach(function (m) {
      mods += '<div class="mod">' + avatar(m.name, 32) + '<a href="post.html?id=welcome">' + esc(m.name) + "</a></div>";
    });
    h += widget(TH("sidebar.mods"), '<button type="button" class="btn secondary block" data-open="contact">' + ico("comment", 18) + "<span>" + TH("mods.message") + "</span></button>" + mods);

    var stack = '<dl class="stack">';
    SB.stack.forEach(function (s) {
      stack += "<dt>" + esc(s.cat) + "</dt><dd>" + s.items.map(function (i) { return '<a class="tag" href="index.html?q=' + encodeURIComponent(i) + '">' + esc(i) + "</a>"; }).join("") + "</dd>";
    });
    h += widget(TH("sidebar.stack"), stack + "</dl>");

    var certs = '<ul class="certs">';
    SB.certs.forEach(function (c) {
      certs += '<li><a href="' + c.url + '" target="_blank" rel="noopener noreferrer"><span>' + esc(c.label) + "</span>" + ico("external", 14) + "</a></li>";
    });
    h += widget(TH("sidebar.certs"), certs + "</ul>");

    var links = '<ul class="links">';
    SB.links.forEach(function (l) {
      links += '<li><a href="' + l.url + '" target="_blank" rel="noopener noreferrer">' + ico(l.icon, 18) + "<span>" + l.label + "</span></a></li>";
    });
    links += "</ul>" +
      '<div class="resume-row"><button type="button" class="btn secondary" data-open="resume">' + ico("file", 18) + "<span>" + TH("sidebar.viewResume") + "</span></button>" +
      '<a class="btn secondary" href="resume.pdf" download>' + ico("download", 18) + "<span>" + TH("sidebar.download") + "</span></a></div>";
    h += widget(TH("sidebar.links"), links);
    h += '<p class="side-foot"><a href="privacy.html">' + TH("footer.privacy") + '</a><span class="sep">&bull;</span><span>&copy; 2026 Pranjal Sapkota</span></p>';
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
    var close = '<button type="button" class="icon-btn" data-close aria-label="' + TH("modal.close") + '">' + ico("close", 20) + "</button>";
    var emailLink = '<a href="' + SB.links[SB.links.length - 1].url + '" target="_blank" rel="noopener noreferrer">' + esc(SB.email) + "</a>";
    $("#modals").innerHTML =
      '<dialog id="contactModal" class="modal" aria-labelledby="contactTitle"><div class="modal-box">' +
      '<header class="modal-head"><h2 id="contactTitle">' + TH("mods.message") + "</h2>" + close + "</header>" +
      '<p class="modal-sub">' + TH("contact.intro") + "</p>" +
      '<form id="contactForm">' +
      '<input type="hidden" name="access_key" id="web3AccessKey" value="' + SB.web3.accessKey + '">' +
      /* The two hidden fields below and the "[r/PranjalSapkota]" subject prefix in initContactForm go into the email Pranjal reads: they stay English on purpose. */
      '<input type="hidden" name="from_name" value="r/PranjalSapkota Mod Mail">' +
      '<input type="hidden" name="subject" value="New message from r/PranjalSapkota">' +
      '<div class="field-row"><div class="field"><label for="contactName">' + TH("contact.name") + '</label><input type="text" name="name" id="contactName" placeholder="' + TH("contact.namePh") + '" autocomplete="name" required></div>' +
      '<div class="field"><label for="contactEmail">' + TH("contact.email") + '</label><input type="email" name="email" id="contactEmail" placeholder="ada@example.com" autocomplete="email" required></div></div>' +
      '<div class="field"><label for="contactSubject">' + TH("contact.subject") + '</label><input type="text" name="custom_subject" id="contactSubject" placeholder="' + TH("contact.subjectPh") + '"></div>' +
      '<div class="field"><label for="contactStory">' + TH("contact.message") + '</label><textarea name="message" id="contactStory" rows="5" placeholder="' + TH("contact.messagePh") + '" required></textarea></div>' +
      '<div class="modal-foot"><span id="formStatusMsg" role="status" aria-live="polite" class="form-status">' + TH("contact.orEmail", { emailHtml: emailLink }) + "</span>" +
      '<button type="submit" id="contactSubmitBtn" class="btn primary">' + TH("contact.send") + "</button></div></form></div></dialog>" +

      '<dialog id="loginModal" class="modal modal-sm" aria-labelledby="loginTitle"><div class="modal-box login-box">' +
      '<header class="modal-head"><h2 id="loginTitle">' + TH("login.title") + "</h2>" + close + "</header>" +
      '<p class="modal-sub">' + TH("login.intro") + "</p>" +
      '<button type="button" class="btn github block" id="githubLogin">' + ico("github", 20) + "<span>" + TH("login.continue") + "</span></button>" +
      '<p class="form-status login-status" id="loginStatus" role="status" aria-live="polite"></p>' +
      '<p class="modal-sub small">' + TH("login.privacy", { linkHtml: '<a href="privacy.html">' + TH("footer.privacy") + "</a>" }) + "</p></div></dialog>" +

      '<dialog id="resumeModal" class="modal modal-wide" aria-labelledby="resumeTitle"><div class="modal-box">' +
      '<header class="modal-head"><h2 id="resumeTitle">' + TH("resume.title") + '</h2><div class="modal-tools">' +
      '<a class="btn secondary" href="resume.pdf" download>' + ico("download", 18) + "<span>" + TH("resume.download") + "</span></a>" +
      '<a class="btn secondary hide-sm" href="resume.pdf" target="_blank" rel="noopener noreferrer">' + ico("external", 18) + "<span>" + TH("resume.newTab") + "</span></a>" +
      close + "</div></header>" +
      '<iframe id="resumeFrame" title="' + TH("resume.frameTitle") + '"></iframe>' +
      '<p class="modal-sub small">' + TH("resume.noPreview", { linkHtml: '<a href="resume.pdf" target="_blank" rel="noopener noreferrer">' + TH("resume.openPdf") + "</a>" }) + "</p></div></dialog>";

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
    function reset() { btn.disabled = false; $("span", btn).textContent = T("login.continue"); status.textContent = ""; }
    $("#loginModal")._reset = reset; // reopening (or coming back with the browser's Back button) starts clean
    window.addEventListener("pageshow", function (e) { if (e.persisted) reset(); });
    btn.addEventListener("click", function () {
      var label = $("span", btn);
      btn.disabled = true;
      label.textContent = T("login.opening");
      status.textContent = "";
      A.signIn().then(function () {
        status.textContent = T("login.redirecting");
      }, function (err) {
        btn.disabled = false;
        label.textContent = T("login.continue");
        status.textContent = T(err && err.message ? "login.unreachableWith" : "login.unreachable", { message: err && err.message });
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
      fd.set("subject", "[r/PranjalSapkota] " + (subject || "New message"));   // goes to Pranjal's inbox: stays English
      btn.disabled = true;
      btn.textContent = T("contact.sending");
      status.textContent = T("contact.sendingStatus");
      fetch(SB.web3.endpoint, { method: "POST", body: fd })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.status === 200 && j.success, j: j }; }); })
        .then(function (res) {
          if (res.ok) {
            btn.textContent = T("contact.sent");
            status.textContent = T("contact.received");
            form.reset();
            setTimeout(function () { btn.disabled = false; btn.textContent = T("contact.send"); }, 3000);
          } else {
            btn.disabled = false;
            btn.textContent = T("contact.send");
            status.textContent = (res.j && res.j.message) || T("contact.failed");   // res.j.message is the form service's own English text
          }
        })
        .catch(function () {
          btn.disabled = false;
          btn.textContent = T("contact.send");
          status.textContent = T("contact.network", { email: SB.email });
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
      if (r.ok) toast(T("toast.loggedIn", { name: "u/" + (r.viewer ? r.viewer.username : T("toast.you")) }));
      else toast(T("toast.loginFailed", { reason: r.reason }), 9000);
    });
    A.boot();
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-about-toggle]")) {
        var on = document.body.classList.toggle("about-open");
        $$("[data-about-toggle]").forEach(function (b) { b.setAttribute("aria-expanded", String(on)); });
      }
    });
  }

  /* Post flair is a fixed set (js/data.js FLAIRS); the stored value stays English for filtering and colours, only the shown label is translated.
     A flair the tables don't know yet is shown as written. */
  function flairLabel(f) { var k = "flair." + f, s = T(k); return s === k ? f : s; }
  /* A post's free-text date label from the CMS ("Dec 2026", "In progress", "2025 – now"): month-year and the two known phrases are localised, anything else is shown as written. */
  var MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  function dateLabel(s) {
    s = String(s || "");
    var m = /^([A-Za-z]{3}) (\d{4})$/.exec(s), i = m ? MON.indexOf(m[1].toLowerCase()) : -1;
    if (i > -1) return I.date(new Date(Date.UTC(+m[2], i, 1)), { month: "short", year: "numeric", timeZone: "UTC" });
    if (/^in progress$/i.test(s)) return T("date.inProgress");
    var r = /^(\d{4})\s*[\u2013-]\s*now$/i.exec(s);
    if (r) return T("date.sinceNow", { from: I.year(+r[1]) });
    var r2 = /^(\d{4})\s*[\u2013-]\s*(\d{4})$/.exec(s);
    if (r2) return T("date.range", { from: I.year(+r2[1]), to: I.year(+r2[2]) });
    return s;
  }

  window.RPS = {
    $: $, $$: $$, esc: esc, fmt: fmt, ico: ico, avatar: avatar, userAvatar: userAvatar, userUrl: userUrl, authorHTML: authorHTML, bareName: bareName, isMod: isMod, auth: A, stripTags: stripTags,
    setAdminAvatar: setAdminAvatar, voteHTML: voteHTML, toast: toast, paintJoin: paintJoin, setRailActive: setRailActive, openModal: openModal,
    flairLabel: flairLabel, dateLabel: dateLabel,
    boot: boot
  };
})();
