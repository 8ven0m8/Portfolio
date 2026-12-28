/* r/PranjalSapkota: moderation dashboard (admin/mod.html). English only on purpose (a moderator tool).
 *
 * Needs supabase/step4.sql (plus step 2 and 3); the Visitors tab and the Overview "Visitors (7d)" card also need supabase/step5.sql. Every call below is an RPC that checks is_admin() inside the database, so this
 * page is only a convenience: hiding it from other people is cosmetic, Row Level Security + those checks are the real gate.
 *
 *   Gate        loading | off (accounts not configured) | login | denied (logged in, not a moderator) | missing (step4.sql not run) | error
 *   Views       #overview  #comments  #users  #activity  #visitors   (hash routing; real links, aria-current, focus moves to the view's h1)
 *   Comments    admin_comments(filter, search, post, limit, offset) / admin_remove_comments(ids) / admin_restore_comment(id)
 *   Users       admin_users(search, limit, offset) / set_banned(user, banned)   (step 2's function; false lifts a ban)
 *   Activity    admin_banned_activity(limit) + the newest rows of admin_users()
 *   Visitors    admin_visitor_stats(days) / admin_top_pages / admin_top_referrers / admin_devices / admin_countries (step 5; anonymous, daily-hash uniques)
 *
 * Accessibility notes: real tables with <caption> and scope; every button has a text name that says what it acts on; confirm dialogs are
 * native <dialog> (focus trap, Esc, inert page) and return focus; results and toasts are announced through aria-live regions; the chart has a
 * text summary and a data table; nothing relies on colour alone (status is always text).
 */
(function () {
  "use strict";

  var A = window.RPS_AUTH;
  var PAGE = 25;
  var NF = new Intl.NumberFormat("en");
  var DTF = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
  var DF = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
  var RTF = typeof Intl.RelativeTimeFormat === "function" ? new Intl.RelativeTimeFormat("en", { numeric: "auto" }) : null;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(n) { return NF.format(Number(n) || 0); }
  function plural(n, one, many) { return num(n) + " " + (Number(n) === 1 ? one : (many || one + "s")); }

  /* ---------- time ---------- */
  function ago(iso) {
    var d = new Date(iso), s = (d.getTime() - Date.now()) / 1000;
    if (isNaN(s)) return "";
    var a = Math.abs(s);
    if (a < 45) return "just now";
    if (!RTF) return DTF.format(d);
    if (a < 3600) return RTF.format(Math.round(s / 60), "minute");
    if (a < 86400) return RTF.format(Math.round(s / 3600), "hour");
    if (a < 86400 * 30) return RTF.format(Math.round(s / 86400), "day");
    return DF.format(d) + ", " + d.getFullYear();
  }
  function timeEl(iso) {
    if (!iso) return '<span class="muted">unknown</span>';
    var d = new Date(iso);
    return '<time datetime="' + esc(d.toISOString()) + '" title="' + esc(DTF.format(d)) + '">' + esc(ago(iso)) + "</time>";
  }

  /* ---------- avatars (GitHub picture, or a coloured initial like the rest of the site) ---------- */
  function initialAvatar(name, size) {
    var h = 0, n = String(name || "?");
    for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 360;
    return '<span class="avatar av" style="width:' + size + "px;height:" + size + "px;background:hsl(" + h + ' 42% 30%)" aria-hidden="true">' + esc(n.charAt(0).toUpperCase()) + "</span>";
  }
  function ava(name, url, size) {
    size = size || 32;
    if (/^https:\/\/\S+$/.test(url || "")) {
      return '<img class="avatar gh" src="' + esc(url) + '" alt="" width="' + size + '" height="' + size + '" referrerpolicy="no-referrer" loading="lazy" data-fallback="' + esc(name) + '">';
    }
    return initialAvatar(name, size);
  }
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (!img || img.tagName !== "IMG" || !img.hasAttribute("data-fallback")) return;
    var tmp = document.createElement("div");
    tmp.innerHTML = initialAvatar(img.getAttribute("data-fallback"), Number(img.getAttribute("width")) || 32);
    img.replaceWith(tmp.firstChild);
  }, true);

  /* ---------- icons (same set and stroke as the site) ---------- */
  var ICO = {
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
    spinner: '<path d="M12 3a9 9 0 1 0 9 9"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    up: '<path d="M12 19V5M5 12l7-7 7 7"/>'
  };
  function ico(name, size) {
    size = size || 20;
    return '<svg class="i" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + ICO[name] + "</svg>";
  }

  /* ---------- state ---------- */
  var S = {
    gate: "loading", view: "overview", booted: false,
    posts: [], postTitle: {},
    stats: null, statsAt: null,
    c: { filter: "all", q: "", post: "", page: 0, rows: [], total: 0, sel: {}, req: 0, loaded: false },
    u: { q: "", page: 0, rows: [], total: 0, req: 0, loaded: false },
    act: { loaded: false, req: 0 },
    v: { days: 30, loaded: false, req: 0, res: null, at: null, kind: "human" },      // Visitors tab (step 5; kind: step 6)
    vc: null,                                                          // Overview "Visitors (7d)" card: { state: loading|ready|missing|error, data }
    opener: null
  };

  /* ---------- Supabase ---------- */
  function rpc(name, args) {
    return A.client().then(function (sb) {
      if (!sb) throw { message: "Supabase is not configured.", code: "OFF" };
      return sb.rpc(name, args || {});
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }
  function kindOf(err) {
    var c = String(err && err.code || ""), m = String(err && err.message || "");
    if (c === "OFF") return "off";
    if (/^(PGRST20[25]|42883|42P01)$/.test(c) || /could not find the function|schema cache|does not exist/i.test(m)) return "missing";
    if (c === "42501" || /only an admin|permission denied|not authorized|jwt/i.test(m)) return "denied";
    return "error";
  }
  function errText(err) {
    var m = String(err && (err.message || err.error_description) || err || "Something went wrong.");
    if (kindOf(err) === "denied") return "Only a moderator can do that.";
    if (kindOf(err) === "missing") return "The moderation functions are missing. Run supabase/step4.sql in Supabase, then reload.";
    return m;
  }

  /* ---------- toasts (polite for results, assertive for errors) ---------- */
  function toast(msg, o) {
    o = o || {};
    var host = o.error ? $("#toastsAlert") : $("#toastsLive");
    var el = document.createElement("div");
    el.className = "toast-item" + (o.error ? " is-error" : "");
    var txt = document.createElement("span");
    txt.className = "toast-text";
    txt.textContent = msg;
    el.appendChild(txt);
    var timer = 0, left = o.ms || (o.action ? 10000 : o.error ? 9000 : 5500);
    function kill() { clearTimeout(timer); if (el.parentNode) el.parentNode.removeChild(el); }
    function arm() { clearTimeout(timer); timer = setTimeout(kill, left); }
    if (o.action) {
      var ab = document.createElement("button");
      ab.type = "button"; ab.className = "toast-btn"; ab.textContent = o.action.label;
      ab.addEventListener("click", function () { kill(); o.action.run(); });
      el.appendChild(ab);
    }
    var x = document.createElement("button");
    x.type = "button"; x.className = "toast-x"; x.setAttribute("aria-label", "Dismiss notification"); x.innerHTML = '<svg class="i" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M5 5l14 14M19 5L5 19"/></svg>';
    x.addEventListener("click", kill);
    el.appendChild(x);
    el.addEventListener("mouseenter", function () { clearTimeout(timer); });
    el.addEventListener("mouseleave", arm);
    el.addEventListener("focusin", function () { clearTimeout(timer); });
    el.addEventListener("focusout", arm);
    host.appendChild(el);
    while (host.children.length > 4) host.removeChild(host.firstChild);
    arm();
  }

  /* ---------- confirm dialog ---------- */
  var dlg = $("#confirm"), dlgBusy = false, dlgOpts = null;
  function openConfirm(o) {
    dlgOpts = o;
    S.opener = document.activeElement;
    $("#cfTitle").textContent = o.title;
    $("#cfText").innerHTML = o.html;
    $("#cfError").hidden = true; $("#cfError").textContent = "";
    var ok = $("#cfOk");
    ok.textContent = o.ok;
    ok.className = "btn " + (o.danger === false ? "primary" : "danger");
    ok.disabled = false; $("#cfCancel").disabled = false;
    ok.removeAttribute("aria-busy");
    dlgBusy = false;
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    $("#cfCancel").focus();            // the safe choice has focus; Enter does not destroy anything by accident
  }
  function closeConfirm() { if (dlg.open) { if (typeof dlg.close === "function") dlg.close(); else dlg.removeAttribute("open"); } }
  $("#cfOk").addEventListener("click", function () {
    if (dlgBusy || !dlgOpts) return;
    var o = dlgOpts, ok = $("#cfOk"), label = ok.textContent;
    dlgBusy = true; ok.disabled = true; $("#cfCancel").disabled = true; ok.setAttribute("aria-busy", "true"); ok.textContent = "Working…";
    $("#cfError").hidden = true;
    Promise.resolve().then(o.run).then(function () { dlgBusy = false; closeConfirm(); }, function (err) {
      dlgBusy = false; ok.disabled = false; $("#cfCancel").disabled = false; ok.removeAttribute("aria-busy"); ok.textContent = label;
      $("#cfError").textContent = errText(err); $("#cfError").hidden = false;
      ok.focus();
    });
  });
  $("#cfCancel").addEventListener("click", function () { if (!dlgBusy) closeConfirm(); });
  dlg.addEventListener("cancel", function (e) { if (dlgBusy) e.preventDefault(); });          // Esc is ignored only while a request is running
  dlg.addEventListener("keydown", function (e) {                                                // keep Tab inside the dialog (the browser would otherwise leave for its own toolbar)
    if (e.key !== "Tab") return;
    var f = $$("button:not(:disabled)", dlg);
    if (!f.length) { e.preventDefault(); return; }
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  dlg.addEventListener("click", function (e) { if (e.target === dlg && !dlgBusy) closeConfirm(); });   // click on the backdrop
  dlg.addEventListener("close", function () {
    var o = dlgOpts; dlgOpts = null;
    var back = S.opener; S.opener = null;
    if (back && document.contains(back) && back.offsetParent !== null && !back.disabled) { back.focus(); return; }
    var next = o && o.focusAfter && o.focusAfter();
    if (!next) next = $("#view-" + S.view + " h1");
    if (next) next.focus();
  });

  /* ---------- gate ---------- */
  var GATES = {
    loading: { ico: "spinner", title: "Checking your access…", text: "One moment." },
    off: { ico: "lock", title: "Moderators only", text: "Visitor accounts are not switched on for this site, so there are no moderation tools to show." },
    login: { ico: "lock", title: "Moderators only", text: "These tools are for the site's moderator. Log in with the moderator's GitHub account to continue." },
    denied: { ico: "lock", title: "Moderators only", text: "You are logged in, but this account is not a moderator, so there is nothing for you here." },
    missing: { ico: "wrench", title: "Moderation tools are not set up yet", text: "Run supabase/step4.sql once in the Supabase SQL editor, then reload this page. The steps are in SUPABASE_SETUP.txt under “Step 4: moderation dashboard”." },
    error: { ico: "alert", title: "Couldn't load the moderation tools", text: "Supabase could not be reached." }
  };
  function setGate(kind, extra) {
    S.gate = kind;
    var g = GATES[kind], v = A && A.viewer;
    var text = g.text;
    if (kind === "denied" && v) text = "You are logged in as u/" + v.username + ", but this account is not a moderator, so there is nothing for you here.";
    if (extra) text = text + " " + extra;
    $("#gate").hidden = false; $("#app").hidden = true;
    $("#gate").setAttribute("aria-busy", kind === "loading" ? "true" : "false");
    $("#gateIco").className = "gate-ico" + (kind === "loading" ? " is-spin" : "");
    $("#gateIco").innerHTML = ico(g.ico, 28);
    $("#gateTitle").textContent = g.title;
    $("#gateText").textContent = text;
    var acts = "";
    if (kind === "login") acts += '<button type="button" class="btn brand big" id="gLogin">Log in with GitHub</button>';
    if (kind === "denied") acts += '<button type="button" class="btn secondary big" id="gLogout">Log out</button>';
    if (kind === "missing" || kind === "error") acts += '<button type="button" class="btn primary big" id="gRetry">' + (kind === "missing" ? "I ran it, check again" : "Try again") + "</button>";
    if (kind !== "loading") acts += '<a class="btn ' + (kind === "login" ? "secondary" : "grey") + ' big" href="../index.html">Back to the site</a>';
    $("#gateActions").innerHTML = acts;
    document.title = (kind === "loading" ? "Mod tools" : g.title) + " · r/PranjalSapkota";
    paintWho();
    if (kind !== "loading" && S.booted) $("#gateTitle").focus();
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("#gLogin, #gLogout, #gRetry, #whoLogin, #logoutBtn");
    if (!t) return;
    if (t.id === "gLogin" || t.id === "whoLogin") {
      t.disabled = true;
      A.signIn().catch(function (err) { t.disabled = false; toast("Couldn't start the login: " + errText(err), { error: true }); });
    } else if (t.id === "gLogout" || t.id === "logoutBtn") {
      A.signOut().then(function () { S.stats = null; resetData(); setGate("login"); toast("Logged out."); }, function (err) { toast("Couldn't log out: " + errText(err), { error: true }); });
    } else if (t.id === "gRetry") {
      check();
    }
  });

  function paintWho() {
    var w = $("#who"), v = A && A.viewer;
    if (!A || !A.enabled) { w.hidden = true; return; }
    w.hidden = false;
    if (v) {
      w.innerHTML = '<span class="mod-who-id">' + ava(v.username, v.avatar, 28) + '<span class="mod-who-name">u/' + esc(v.username) + "</span></span>" +
        '<button type="button" class="icon-btn" id="logoutBtn" aria-label="Log out" title="Log out">' + ico("logout", 20) + "</button>";
    } else {
      w.innerHTML = '<button type="button" class="btn brand" id="whoLogin">Log in</button>';
    }
  }

  /* ---------- access check ---------- */
  function check() {
    setGate("loading");
    rpc("admin_stats").then(function (stats) {
      S.stats = stats; S.statsAt = new Date();
      showApp();
    }, function (err) {
      var k = kindOf(err);
      if (k === "denied") setGate(A.viewer ? "denied" : "login");
      else if (k === "missing") setGate("missing");
      else if (k === "off") setGate("off");
      else setGate("error", errText(err) + ".");
    });
  }
  function resetData() {
    S.c.loaded = S.u.loaded = S.act.loaded = S.v.loaded = false;
    S.c.sel = {}; S.c.rows = []; S.u.rows = []; S.vc = null; S.v.res = null; S.v.req++;
  }

  /* ---------- views ---------- */
  var VIEWS = ["overview", "comments", "users", "activity", "visitors"];
  function routeFromHash() {
    var h = (location.hash || "").replace(/^#/, "").split("?")[0];
    return VIEWS.indexOf(h) > -1 ? h : "overview";
  }
  function showView(name, focus) {
    S.view = name;
    VIEWS.forEach(function (v) { $("#view-" + v).hidden = v !== name; });
    $$("#modNav a").forEach(function (a) { if (a.getAttribute("data-view") === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    document.title = $("#view-" + name).getAttribute("data-title") + " · Mod tools · r/PranjalSapkota";
    if (name === "overview") { paintStats(); paintVisitorCard(); }
    if (name === "visitors" && !S.v.loaded) loadVisitors();
    if (name === "comments" && !S.c.loaded) loadComments();
    if (name === "users" && !S.u.loaded) loadUsers();
    if (name === "activity" && !S.act.loaded) loadActivity();
    if (focus) { var h = $("#view-" + name + " h1"); if (h) h.focus(); window.scrollTo(0, 0); }
  }
  window.addEventListener("hashchange", function () { if (S.gate === "ready") showView(routeFromHash(), true); });

  function showApp() {
    S.gate = "ready";
    $("#gate").hidden = true; $("#app").hidden = false;
    paintWho();
    loadPosts();
    loadVisitorCard();
    showView(routeFromHash(), false);
    paintStats();
    S.booted = true;
  }

  /* ---------- posts (titles for the comment rows, options for the filter) ---------- */
  function loadPosts() {
    if (S.postsReady) return S.postsReady;
    S.postsReady = fetch("../data/posts.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
      S.posts = (j.posts || []).map(function (p) { return { id: p.id, title: p.title || p.id }; });
      S.posts.forEach(function (p) { S.postTitle[p.id] = p.title; });
      var sel = $("#cPost"), cur = sel.value;
      sel.innerHTML = '<option value="">All posts</option>' + S.posts.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.title) + "</option>"; }).join("");
      sel.value = cur;
      if (S.c.loaded && S.c.rows.length) paintComments();       // titles arrived after the rows
      if (S.v.res) paintVisitors();                              // ... and after the visitor tables
    }).catch(function () { /* titles fall back to the post id */ });
    return S.postsReady;
  }
  function postTitle(id) { return S.postTitle[id] || id; }

  /* ---------- overview ---------- */
  function loadStats(quiet) {
    $("#statCards").setAttribute("aria-busy", "true");
    return rpc("admin_stats").then(function (s) {
      S.stats = s; S.statsAt = new Date(); paintStats();
    }, function (err) {
      $("#statCards").setAttribute("aria-busy", "false");
      if (!quiet) { $("#statsStamp").textContent = "Couldn't refresh the numbers: " + errText(err); toast("Couldn't refresh the numbers: " + errText(err), { error: true }); }
    });
  }
  function card(label, value, sub, link) {
    return '<div class="kpi"><dt>' + esc(label) + '</dt><dd><span class="kpi-val">' + esc(value) + "</span>" + (sub ? '<span class="kpi-sub">' + sub + "</span>" : "") + (link || "") + "</dd></div>";
  }
  function paintStats() {
    var s = S.stats, box = $("#statCards");
    if (!s) return;
    var all = s.comments_total + s.comments_removed;
    var pct = all ? Math.round(s.comments_removed * 1000 / all) / 10 : 0;
    box.innerHTML =
      card("Total users", num(s.users_total), "accounts created with GitHub") +
      card("New users, 7 days", num(s.users_7d), "joined this week") +
      card("Comments", num(s.comments_total), "visible right now") +
      card("Comments, 7 days", num(s.comments_7d), "about " + (Math.round(s.comments_7d / 7 * 10) / 10) + " per day") +
      card("Removed comments", num(s.comments_removed), "hidden from visitors", '<a class="kpi-link" href="#comments" data-goto="removed">Review removed comments</a>') +
      card("Removal rate", pct + "%", "of all comments ever posted") +
      card("Banned users", num(s.users_banned), "can read, can't comment or vote", '<a class="kpi-link" href="#activity">See banned activity</a>') +
      card("Votes, 7 days", num(s.votes_7d), "up and down votes cast");
    box.setAttribute("aria-busy", "false");
    $("#statsStamp").textContent = "Updated " + DTF.format(S.statsAt || new Date()) + ".";
    paintChart(s.daily || []);
  }
  function paintChart(daily) {
    var fig = $("#chart");
    if (!daily.length) { fig.innerHTML = '<p class="muted">No data yet.</p>'; return; }
    var W = 600, H = 120, P = 6, n = daily.length;
    var max = Math.max.apply(null, daily.map(function (d) { return d.n; })), top = Math.max(max, 1);
    var total = daily.reduce(function (a, d) { return a + d.n; }, 0);
    var best = daily.reduce(function (b, d) { return d.n > b.n ? d : b; }, daily[0]);
    function X(i) { return P + i * (W - 2 * P) / (n - 1 || 1); }
    function Y(v) { return H - P - (v / top) * (H - 2 * P); }
    var pts = daily.map(function (d, i) { return X(i).toFixed(1) + "," + Y(d.n).toFixed(1); });
    var line = "M" + pts.join(" L");
    var area = line + " L" + X(n - 1).toFixed(1) + "," + (H - P) + " L" + X(0).toFixed(1) + "," + (H - P) + " Z";
    function label(d) { var p = d.day.split("-"); return DF.format(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12))); }
    var hot = daily.map(function (d, i) {
      var w = (W - 2 * P) / (n - 1 || 1);
      return '<rect class="spark-hit" x="' + (X(i) - w / 2).toFixed(1) + '" y="0" width="' + w.toFixed(1) + '" height="' + H + '"><title>' + esc(label(d)) + ": " + plural(d.n, "comment") + "</title></rect>";
    }).join("");
    var summary = total ? "Total " + num(total) + ". Busiest day " + label(best) + " with " + plural(best.n, "comment") + ". Today " + plural(daily[n - 1].n, "comment") + "." : "No comments were posted in the last 30 days.";
    fig.innerHTML =
      '<p class="chart-sum" id="chartSum">' + esc(summary) + "</p>" +
      '<svg class="spark" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-labelledby="chartSum" focusable="false">' +
      '<line class="spark-base" x1="' + P + '" y1="' + (H - P) + '" x2="' + (W - P) + '" y2="' + (H - P) + '"/>' +
      '<path class="spark-area" d="' + area + '"/><path class="spark-line" d="' + line + '"/>' + hot + "</svg>" +
      '<div class="chart-axis" aria-hidden="true"><span>' + esc(label(daily[0])) + "</span><span>peak " + num(max) + " a day</span><span>" + esc(label(daily[n - 1])) + "</span></div>" +
      '<details class="chart-data"><summary>Show the numbers as a table</summary><div class="tbl-wrap small"><table class="dt"><caption class="sr-only">Comments posted per day, last 30 days</caption><thead><tr><th scope="col">Day</th><th scope="col" class="num">Comments posted</th></tr></thead><tbody>' +
      daily.slice().reverse().map(function (d) { return '<tr><th scope="row">' + esc(label(d)) + '</th><td class="num">' + num(d.n) + "</td></tr>"; }).join("") + "</tbody></table></div></details>";
  }
  $("#refreshStats").addEventListener("click", function () { loadStats(); loadVisitorCard(); });

  /* ---------- shared bits for the two lists ---------- */
  function skeleton(rows) {
    var h = '<div class="skel" aria-hidden="true">';
    for (var i = 0; i < rows; i++) h += '<div class="skel-row"><span class="sk-dot"></span><span class="sk-line"></span><span class="sk-line short"></span></div>';
    return h + "</div>";
  }
  function stateBox(kind, title, text, btn) {
    return '<div class="state ' + kind + '"' + (kind === "is-error" ? ' role="alert"' : "") + "><p class=\"state-title\">" + esc(title) + "</p><p>" + esc(text) + "</p>" + (btn || "") + "</div>";
  }
  function pages(total) { return Math.max(1, Math.ceil(total / PAGE)); }
  function pagerHTML(page, total, what) {
    var p = pages(total);
    if (total <= PAGE) return "";
    return '<button type="button" class="btn secondary" data-page="prev"' + (page === 0 ? " disabled" : "") + ' aria-label="Previous page of ' + what + '">Previous</button>' +
      '<span class="pager-pos">Page ' + num(page + 1) + " of " + num(p) + "</span>" +
      '<button type="button" class="btn secondary" data-page="next"' + (page >= p - 1 ? " disabled" : "") + ' aria-label="Next page of ' + what + '">Next</button>';
  }
  function rangeText(page, shown, total, noun) {
    if (!total) return "No " + noun + "s found.";
    var from = page * PAGE + 1, to = page * PAGE + shown;
    return "Showing " + num(from) + " to " + num(to) + " of " + plural(total, noun) + ".";
  }
  function debounce(fn, ms) { var t = 0; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }

  /* ---------- comments ---------- */
  var cLive = $("#cLive");
  function loadComments(opts) {
    opts = opts || {};
    var c = S.c, req = ++c.req;
    c.loaded = true;
    $("#cBody").setAttribute("aria-busy", "true");
    if (!opts.keep) $("#cBody").innerHTML = skeleton(6);
    cLive.textContent = "Loading comments…";
    return rpc("admin_comments", { p_filter: c.filter, p_search: c.q || null, p_post: c.post || null, p_limit: PAGE, p_offset: c.page * PAGE }).then(function (rows) {
      if (req !== c.req) return;
      rows = rows || [];
      c.total = rows.length ? Number(rows[0].total_count) : 0;
      if (!rows.length && c.page > 0) { c.page--; return loadComments(opts); }   // the last page emptied (everything on it was removed under a filter)
      c.rows = rows;
      paintComments();
      cLive.textContent = rangeText(c.page, rows.length, c.total, "comment");
    }, function (err) {
      if (req !== c.req) return;
      c.rows = []; c.total = 0;
      $("#cBody").setAttribute("aria-busy", "false");
      $("#cPager").hidden = true;
      $("#cBody").innerHTML = stateBox("is-error", "Couldn't load the comments", errText(err), '<button type="button" class="btn primary" data-retry="comments">Try again</button>');
      cLive.textContent = "Couldn't load the comments.";
    });
  }
  function commentStatus(r) { return r.deleted ? '<span class="badge bad">Removed</span>' : '<span class="badge good">Active</span>'; }
  function removalNote(r) {
    if (!r.deleted) return "";
    var by = r.removed_by_username;
    if (r.removed_by && r.removed_by === r.author_id) return "Deleted by its author. The text was not kept.";
    if (by) return "Removed by u/" + esc(by) + (r.removed_at ? " " + timeEl(r.removed_at) : "") + ".";
    if (!r.removed_at && !r.original_body) return "Removed before step 4, so who removed it and the text were not recorded.";
    return "Removed" + (r.removed_at ? " " + timeEl(r.removed_at) : "") + ".";
  }
  function excerptCell(r) {
    var url = "../post.html?id=" + encodeURIComponent(r.post_id) + "#rc-" + encodeURIComponent(r.id);
    var text = r.deleted ? (r.original_body || "") : (r.body || "");
    var t = String(text).replace(/\s+/g, " ").trim();
    var long = t.length > 190;
    var body = r.deleted
      ? (t ? '<p class="mt-text is-orig' + (long ? " is-clamped" : "") + '" id="ct-' + esc(r.id) + '"><span class="mt-orig-l">Original text, hidden from visitors:</span> ' + esc(t) + "</p>" : '<p class="mt-text is-gone" id="ct-' + esc(r.id) + '">[text erased]</p>')
      : '<p class="mt-text' + (long ? " is-clamped" : "") + '" id="ct-' + esc(r.id) + '">' + esc(t) + "</p>";
    var more = long
      ? '<button type="button" class="link-btn mt-more" data-more="' + esc(r.id) + '" aria-expanded="false" aria-controls="ct-' + esc(r.id) + '">Show more<span class="sr-only"> of this comment</span></button>' : "";
    var note = removalNote(r);
    return '<p class="mt-post">on <a href="' + url + '">' + esc(postTitle(r.post_id)) + "</a></p>" + body + more + (note ? '<p class="mt-note">' + note + "</p>" : "");
  }
  function commentActions(r) {
    var who = "u/" + esc(r.author_username || "unknown");
    if (!r.deleted) return '<button type="button" class="btn danger sm" data-act="remove" data-id="' + esc(r.id) + '" aria-label="Remove the comment by ' + who + '"><span>Remove</span></button>';
    if (r.restorable) return '<button type="button" class="btn primary sm" data-act="restore" data-id="' + esc(r.id) + '" aria-label="Restore the comment by ' + who + '"><span>Restore</span></button>';
    return '<span class="cant" title="Its text was not kept, so it cannot be brought back.">Can\u2019t restore</span>';
  }
  function paintComments() {
    var c = S.c, body = $("#cBody");
    body.setAttribute("aria-busy", "false");
    var filtered = c.filter !== "all" || c.q || c.post;
    if (!c.rows.length) {
      body.innerHTML = filtered
        ? stateBox("", "No comments match", "Try a different search or clear the filters.", '<button type="button" class="btn secondary" data-clear="comments">Clear filters</button>')
        : stateBox("", "No comments yet", "When visitors comment on a post, the comments show up here, newest first.");
      $("#cPager").hidden = true; updateBulk();
      return;
    }
    var removable = c.rows.filter(function (r) { return !r.deleted; });
    var picked = removable.filter(function (r) { return c.sel[r.id]; }).length;
    var rows = c.rows.map(function (r) {
      var who = "u/" + esc(r.author_username || "unknown");
      var sel = r.deleted ? "" : '<input type="checkbox" data-sel="' + esc(r.id) + '" aria-label="Select the comment by ' + who + '"' + (c.sel[r.id] ? " checked" : "") + ">";
      var name = r.author_username
        ? '<a class="u-link" href="../u.html?name=' + encodeURIComponent(r.author_username) + '">' + who + "</a>"
        : '<span class="muted">unknown user</span>';
      return '<tr role="row" data-cid="' + esc(r.id) + '" class="' + (r.deleted ? "is-removed" : "") + '">' +
        '<td role="cell" class="mt-sel" data-label="Select">' + sel + "</td>" +
        '<th role="rowheader" scope="row" class="mt-author" data-label="Author">' + ava(r.author_username, r.author_avatar, 28) + '<span class="mt-author-t">' + name + (r.author_banned ? ' <span class="badge warn">Banned</span>' : "") + "</span></th>" +
        '<td role="cell" class="mt-main" data-label="Comment">' + excerptCell(r) + "</td>" +
        '<td role="cell" class="num" data-label="Score">' + num(r.score) + "</td>" +
        '<td role="cell" class="nowrap" data-label="Posted">' + timeEl(r.created_at) + (r.edited_at && !r.deleted ? ' <span class="muted">(edited)</span>' : "") + "</td>" +
        '<td role="cell" data-label="Status">' + commentStatus(r) + "</td>" +
        '<td role="cell" class="mt-act" data-label="Actions">' + commentActions(r) + "</td></tr>";
    }).join("");
    body.innerHTML = '<div class="tbl-wrap"><table class="dt comments-table" role="table">' +
      '<caption class="sr-only">Comments across all posts, newest first. ' + esc(rangeText(c.page, c.rows.length, c.total, "comment")) + "</caption>" +
      '<thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col" class="mt-sel"><input type="checkbox" id="cAll" aria-label="Select all active comments on this page"' + (removable.length ? "" : " disabled") + "></th>" +
      '<th role="columnheader" scope="col">Author</th><th role="columnheader" scope="col">Comment</th><th role="columnheader" scope="col" class="num">Score</th><th role="columnheader" scope="col">Posted</th><th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col">Actions</th></tr></thead>' +
      '<tbody role="rowgroup">' + rows + "</tbody></table></div>";
    var all = $("#cAll");
    if (all) { all.checked = removable.length > 0 && picked === removable.length; all.indeterminate = picked > 0 && picked < removable.length; }
    var pg = $("#cPager"); pg.innerHTML = pagerHTML(c.page, c.total, "comments"); pg.hidden = c.total <= PAGE;
    updateBulk();
  }
  function selectedIds() { return Object.keys(S.c.sel).filter(function (k) { return S.c.sel[k]; }); }
  function updateBulk() {
    var n = selectedIds().length, bar = $("#cBulk");
    bar.hidden = n === 0;
    $("#cBulkCount").textContent = plural(n, "comment") + " selected";
    var removable = S.c.rows.filter(function (r) { return !r.deleted; }), all = $("#cAll");
    if (all) { all.checked = removable.length > 0 && removable.every(function (r) { return S.c.sel[r.id]; }); all.indeterminate = n > 0 && !all.checked; }
  }

  function resetCommentPaging() { S.c.page = 0; S.c.sel = {}; }
  var runSearchC = debounce(function () { S.c.q = $("#cSearch").value.trim(); resetCommentPaging(); loadComments(); }, 350);
  $("#cForm").addEventListener("submit", function (e) { e.preventDefault(); S.c.q = $("#cSearch").value.trim(); resetCommentPaging(); loadComments(); });
  $("#cSearch").addEventListener("input", runSearchC);
  $$('#cForm input[name="cf"]').forEach(function (r) { r.addEventListener("change", function () { S.c.filter = r.value; resetCommentPaging(); loadComments(); }); });
  $("#cPost").addEventListener("change", function () { S.c.post = this.value; resetCommentPaging(); loadComments(); });
  function clearCommentFilters() {
    S.c.filter = "all"; S.c.q = ""; S.c.post = ""; resetCommentPaging();
    $('#cForm input[name="cf"][value="all"]').checked = true; $("#cSearch").value = ""; $("#cPost").value = "";
    loadComments().then(function () { $("#cResults").focus(); });
  }
  $("#cReset").addEventListener("click", clearCommentFilters);

  /* actions: remove / restore / bulk */
  function refreshAfterChange() { loadStats(true); return loadComments({ keep: true }); }
  function commentById(id) { return S.c.rows.filter(function (r) { return r.id === id; })[0]; }
  function askRemove(ids) {
    var one = ids.length === 1 ? commentById(ids[0]) : null;
    var name = one ? "u/" + esc(one.author_username || "unknown") : "";
    var excerpt = one ? '<blockquote class="cf-quote">' + esc(String(one.body).replace(/\s+/g, " ").slice(0, 160)) + (String(one.body).length > 160 ? "…" : "") + "</blockquote>" : "";
    openConfirm({
      title: one ? "Remove this comment?" : "Remove " + plural(ids.length, "comment") + "?",
      html: (one ? "<p>The comment by <strong>" + name + "</strong> will be replaced by \u201c[deleted]\u201d for everyone. Replies stay in place.</p>" + excerpt : "<p>The " + ids.length + " selected comments will be replaced by \u201c[deleted]\u201d for everyone. Replies stay in place.</p>") +
        "<p>The original text is kept for you: you can restore it from the Removed filter.</p>",
      ok: one ? "Remove comment" : "Remove " + ids.length + " comments",
      run: function () {
        return rpc("admin_remove_comments", { p_ids: ids }).then(function (n) {
          ids.forEach(function (id) { delete S.c.sel[id]; });
          return refreshAfterChange().then(function () {
            if (one) toast("Removed the comment by u/" + (one.author_username || "unknown") + ".", { action: { label: "Undo", run: function () { doRestore(one.id, true); } } });
            else toast("Removed " + plural(n, "comment") + ".");
          });
        });
      },
      focusAfter: function () { return (one && $('[data-cid="' + one.id + '"] button[data-act]')) || $("#cResults"); }
    });
  }
  function doRestore(id, silentConfirm) {
    return rpc("admin_restore_comment", { p_id: id }).then(function () {
      return refreshAfterChange().then(function () { toast("Comment restored."); });
    }, function (err) { toast("Couldn't restore: " + errText(err), { error: true }); });
  }
  function askRestore(id) {
    var r = commentById(id);
    openConfirm({
      title: "Restore this comment?",
      html: "<p>The comment by <strong>u/" + esc(r && r.author_username || "unknown") + "</strong> comes back with its original text, in its old place in the thread.</p>",
      ok: "Restore comment", danger: false,
      run: function () { return rpc("admin_restore_comment", { p_id: id }).then(function () { return refreshAfterChange().then(function () { toast("Comment restored."); }); }); },
      focusAfter: function () { return $('[data-cid="' + id + '"] button[data-act]') || $("#cResults"); }
    });
  }

  document.addEventListener("click", function (e) {
    var t;
    if ((t = e.target.closest("[data-act]")) && t.closest("#cBody")) {
      if (t.getAttribute("data-act") === "remove") askRemove([t.getAttribute("data-id")]); else askRestore(t.getAttribute("data-id"));
      return;
    }
    if ((t = e.target.closest("[data-more]"))) {
      var p = $("#ct-" + t.getAttribute("data-more")), open = t.getAttribute("aria-expanded") === "true";
      p.classList.toggle("is-clamped", open); t.setAttribute("aria-expanded", String(!open));
      t.firstChild.nodeValue = open ? "Show more" : "Show less";
      return;
    }
    if ((t = e.target.closest("button[data-page]"))) {      // not <body data-page="mod">
      var which = t.closest("#cPager") ? "c" : "u", st = S[which];
      st.page = Math.max(0, st.page + (t.getAttribute("data-page") === "next" ? 1 : -1));
      if (which === "c") S.c.sel = {};
      (which === "c" ? loadComments() : loadUsers()).then(function () { $(which === "c" ? "#cResults" : "#uResults").focus(); window.scrollTo(0, 0); });
      return;
    }
    if ((t = e.target.closest("[data-retry]"))) {
      var what = t.getAttribute("data-retry");
      if (what === "visitors") loadVisitors(); else if (what === "comments") loadComments(); else if (what === "users") loadUsers(); else loadActivity();
      return;
    }
    if ((t = e.target.closest("[data-clear]"))) { t.getAttribute("data-clear") === "comments" ? clearCommentFilters() : clearUserSearch(); return; }
    if ((t = e.target.closest("[data-goto]"))) {            // "Review removed comments" on the overview
      S.c.filter = t.getAttribute("data-goto"); S.c.q = ""; S.c.post = ""; resetCommentPaging();
      $('#cForm input[name="cf"][value="' + S.c.filter + '"]').checked = true; $("#cSearch").value = ""; $("#cPost").value = "";
      S.c.loaded = false;                                    // showView (via the hash change) loads it with the new filter
      if (location.hash === "#comments") showView("comments", true);
      return;
    }
    if ((t = e.target.closest("[data-finduser]"))) {
      e.preventDefault();
      S.u.q = t.getAttribute("data-finduser"); S.u.page = 0; S.u.loaded = false; $("#uSearch").value = S.u.q;
      if (location.hash === "#users") showView("users", true); else location.hash = "#users";
      return;
    }
  });
  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.id === "cAll") {
      S.c.rows.forEach(function (r) { if (!r.deleted) S.c.sel[r.id] = t.checked; });
      $$("#cBody [data-sel]").forEach(function (b) { b.checked = t.checked; });
      updateBulk();
    } else if (t.hasAttribute && t.hasAttribute("data-sel")) {
      S.c.sel[t.getAttribute("data-sel")] = t.checked; updateBulk();
    }
  });
  $("#cBulkRemove").addEventListener("click", function () { var ids = selectedIds(); if (ids.length) askRemove(ids); });
  $("#cBulkClear").addEventListener("click", function () {
    S.c.sel = {}; $$("#cBody [data-sel]").forEach(function (b) { b.checked = false; }); updateBulk();
    cLive.textContent = "Selection cleared."; var all = $("#cAll"); if (all) all.focus();
  });

  /* ---------- users ---------- */
  var uLive = $("#uLive");
  function loadUsers() {
    var u = S.u, req = ++u.req;
    u.loaded = true;
    $("#uBody").setAttribute("aria-busy", "true");
    $("#uBody").innerHTML = skeleton(6);
    uLive.textContent = "Loading users…";
    return rpc("admin_users", { p_search: u.q || null, p_limit: PAGE, p_offset: u.page * PAGE }).then(function (rows) {
      if (req !== u.req) return;
      rows = rows || [];
      u.rows = rows; u.total = rows.length ? Number(rows[0].total_count) : 0;
      paintUsers();
      uLive.textContent = rangeText(u.page, rows.length, u.total, "user");
    }, function (err) {
      if (req !== u.req) return;
      u.rows = []; u.total = 0;
      $("#uBody").setAttribute("aria-busy", "false"); $("#uPager").hidden = true;
      $("#uBody").innerHTML = stateBox("is-error", "Couldn't load the users", errText(err), '<button type="button" class="btn primary" data-retry="users">Try again</button>');
      uLive.textContent = "Couldn't load the users.";
    });
  }
  function userStatus(u) {
    return (u.is_admin ? '<span class="badge info">Admin</span> ' : "") + (u.banned ? '<span class="badge bad">Banned</span>' : '<span class="badge good">In good standing</span>');
  }
  function paintUsers() {
    var u = S.u, body = $("#uBody");
    body.setAttribute("aria-busy", "false");
    if (!u.rows.length) {
      body.innerHTML = u.q
        ? stateBox("", "No users match", "Check the spelling or clear the search.", '<button type="button" class="btn secondary" data-clear="users">Clear search</button>')
        : stateBox("", "No users yet", "Accounts appear here after someone logs in with GitHub.");
      $("#uPager").hidden = true;
      return;
    }
    var rows = u.rows.map(function (r) {
      var who = "u/" + esc(r.username);
      var act = '<a class="btn secondary sm" href="../u.html?name=' + encodeURIComponent(r.username) + '" aria-label="View profile of ' + who + '"><span>View profile</span></a>';
      if (!r.is_admin) {
        act += r.banned
          ? ' <button type="button" class="btn primary sm" data-uact="unban" data-id="' + esc(r.id) + '" aria-label="Unban ' + who + '"><span>Unban</span></button>'
          : ' <button type="button" class="btn danger sm" data-uact="ban" data-id="' + esc(r.id) + '" aria-label="Ban ' + who + '"><span>Ban</span></button>';
      }
      return '<tr role="row" data-uid="' + esc(r.id) + '">' +
        '<th role="rowheader" scope="row" class="u-name" data-label="User">' + ava(r.username, r.avatar_url, 36) + '<span class="u-name-t"><a class="u-link" href="../u.html?name=' + encodeURIComponent(r.username) + '">' + who + "</a>" +
        (r.display_name && r.display_name !== r.username ? '<span class="u-sub">' + esc(r.display_name) + "</span>" : "") + "</span></th>" +
        '<td role="cell" class="nowrap" data-label="Joined">' + timeEl(r.created_at) + "</td>" +
        '<td role="cell" class="num" data-label="Comments">' + num(r.comments_live) + (r.comments_removed ? ' <span class="muted">(' + num(r.comments_removed) + " removed)</span>" : "") + "</td>" +
        '<td role="cell" class="num" data-label="Karma">' + num(r.karma) + "</td>" +
        '<td role="cell" data-label="Status">' + userStatus(r) + "</td>" +
        '<td role="cell" class="mt-act" data-label="Actions">' + act + "</td></tr>";
    }).join("");
    body.innerHTML = '<div class="tbl-wrap"><table class="dt users-table" role="table">' +
      '<caption class="sr-only">Accounts, newest first. ' + esc(rangeText(u.page, u.rows.length, u.total, "user")) + "</caption>" +
      '<thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">User</th><th role="columnheader" scope="col">Joined</th><th role="columnheader" scope="col" class="num">Comments</th><th role="columnheader" scope="col" class="num">Karma</th><th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col">Actions</th></tr></thead>' +
      '<tbody role="rowgroup">' + rows + "</tbody></table></div>";
    var pg = $("#uPager"); pg.innerHTML = pagerHTML(u.page, u.total, "users"); pg.hidden = u.total <= PAGE;
  }
  $("#uForm").addEventListener("submit", function (e) { e.preventDefault(); S.u.q = $("#uSearch").value.trim(); S.u.page = 0; loadUsers(); });
  $("#uSearch").addEventListener("input", debounce(function () { S.u.q = $("#uSearch").value.trim(); S.u.page = 0; loadUsers(); }, 350));
  function clearUserSearch() { S.u.q = ""; S.u.page = 0; $("#uSearch").value = ""; loadUsers().then(function () { $("#uResults").focus(); }); }
  $("#uReset").addEventListener("click", clearUserSearch);

  function userById(id) { return S.u.rows.filter(function (r) { return r.id === id; })[0] || (S.act.users || []).filter(function (r) { return r.id === id; })[0]; }
  function askBan(id, ban) {
    var u = userById(id), name = "u/" + esc(u ? u.username : "this user");
    openConfirm({
      title: (ban ? "Ban " : "Unban ") + (u ? "u/" + u.username : "this user") + "?",
      html: ban
        ? "<p><strong>" + name + "</strong> will no longer be able to comment, reply or vote. They can still read the site and their old comments stay up.</p><p>You can unban them at any time.</p>"
        : "<p><strong>" + name + "</strong> will be able to comment, reply and vote again.</p>",
      ok: ban ? "Ban user" : "Unban user", danger: ban,
      run: function () {
        return rpc("set_banned", { p_user: id, p_banned: ban }).then(function () {
          S.act.loaded = false;
          return Promise.all([loadUsers(), loadStats(true), S.c.loaded ? loadComments({ keep: true }) : null]).then(function () {
            toast((ban ? "Banned " : "Unbanned ") + "u/" + (u ? u.username : "user") + ".");
          });
        });
      },
      focusAfter: function () { return $('[data-uid="' + id + '"] button[data-uact]') || $("#uResults"); }
    });
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-uact]");
    if (t) askBan(t.getAttribute("data-id"), t.getAttribute("data-uact") === "ban");
  });

  /* ---------- activity ---------- */
  function loadActivity() {
    var a = S.act, req = ++a.req;
    a.loaded = true;
    $("#actBanned").setAttribute("aria-busy", "true"); $("#actSignups").setAttribute("aria-busy", "true");
    $("#actBanned").innerHTML = skeleton(3); $("#actSignups").innerHTML = skeleton(5);
    Promise.all([rpc("admin_banned_activity", { p_limit: 30 }), S.postsReady || null]).then(function (res) {
      var rows = res[0];
      if (req !== a.req) return;
      $("#actBanned").setAttribute("aria-busy", "false");
      rows = rows || [];
      $("#actBanned").innerHTML = rows.length ? '<ol class="act-feed">' + rows.map(function (r) {
        var name = r.actor_username || "an account that no longer exists";
        var what = r.detail === "vote" ? "vote" : "comment";
        var post = r.post_id ? ' on <a href="../post.html?id=' + encodeURIComponent(r.post_id) + '">' + esc(postTitle(r.post_id)) + "</a>" : "";
        return '<li class="act-item">' + ava(r.actor_username, r.actor_avatar, 32) + '<div class="act-main"><p class="act-t"><strong>u/' + esc(name) + "</strong> tried to " + what + post + ".</p>" +
          '<p class="act-m">' + timeEl(r.created_at) + " · " + (r.actor_banned ? '<span class="badge bad">Still banned</span>' : '<span class="badge good">Not banned now</span>') +
          (r.actor_username ? ' · <a href="#users" data-finduser="' + esc(r.actor_username) + '">Find in Users<span class="sr-only"> u/' + esc(r.actor_username) + "</span></a>" : "") + "</p></div></li>";
      }).join("") + "</ol>" : stateBox("", "No attempts so far", "Nobody banned has tried to comment or vote since step 3 was installed.");
    }, function (err) {
      if (req !== a.req) return;
      $("#actBanned").setAttribute("aria-busy", "false");
      $("#actBanned").innerHTML = stateBox("is-error", "Couldn't load this list", errText(err), '<button type="button" class="btn primary" data-retry="activity">Try again</button>');
    });
    rpc("admin_users", { p_search: null, p_limit: 12, p_offset: 0 }).then(function (rows) {
      if (req !== a.req) return;
      a.users = rows || [];
      $("#actSignups").setAttribute("aria-busy", "false");
      $("#actSignups").innerHTML = a.users.length ? '<ol class="act-feed">' + a.users.map(function (r) {
        return '<li class="act-item">' + ava(r.username, r.avatar_url, 32) + '<div class="act-main"><p class="act-t"><a class="u-link" href="../u.html?name=' + encodeURIComponent(r.username) + '"><strong>u/' + esc(r.username) + "</strong></a> joined.</p>" +
          '<p class="act-m">' + timeEl(r.created_at) + (r.is_admin ? ' · <span class="badge info">Admin</span>' : "") + (r.banned ? ' · <span class="badge bad">Banned</span>' : "") + "</p></div></li>";
      }).join("") + "</ol>" : stateBox("", "No accounts yet", "New sign-ups show up here.");
    }, function (err) {
      if (req !== a.req) return;
      $("#actSignups").setAttribute("aria-busy", "false");
      $("#actSignups").innerHTML = stateBox("is-error", "Couldn't load this list", errText(err), '<button type="button" class="btn primary" data-retry="activity">Try again</button>');
    });
  }
  $("#refreshAct").addEventListener("click", loadActivity);

  /* ---------- visitors (supabase/step5.sql + the rps-visits Cloudflare Worker) ----------
   * admin_visitor_stats(days, kind) / admin_top_pages / admin_top_referrers / admin_devices / admin_countries (kind: step6.sql). All anonymous:
   * "unique visitors" are daily-rotating hashes, so the total for a range is the sum of each day's visitors (someone who comes on
   * two days counts twice). The page says so. Days are UTC days. */
  var NF2 = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
  var DFU = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
  var DEVICE_NAMES = { mobile: "Mobile", tablet: "Tablet", desktop: "Desktop" };
  var PAGE_NAMES = { "/": "Home feed", "/post": "A post page (no post id)", "/u": "Visitor profile pages", "/privacy": "Privacy note" };
  var PAGE_URLS = { "/": "../index.html", "/u": null, "/privacy": "../privacy.html", "/post": null };
  var regionNames = null;
  try { regionNames = new Intl.DisplayNames("en", { type: "region" }); } catch (e) { /* older browser: show the code */ }
  function countryName(c) { try { return (regionNames && regionNames.of(c)) || c; } catch (e) { return c; } }
  function dayLabel(iso) { var p = String(iso).split("-"); return DFU.format(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12))); }
  var KIND_KEY = "rps:vkind";
  var KINDS = {          /* the People | Bots | All switch: how each choice is worded */
    human: { name: "People", visitors: "Unique visitors", today: "Visitors today", chart: "Visitors", country: "Visitors by country" },
    bot: { name: "Bots", visitors: "Unique bot visitors", today: "Bot visitors today", chart: "Bot visitors", country: "Bot visitors by country" },
    all: { name: "All traffic", visitors: "Unique visitors and bots", today: "Visitors and bots today", chart: "Visitors and bots", country: "Visitors and bots by country" }
  };
  var REASONS = {
    datacenter: ["Hosting or cloud network", "came from a data centre, not a home or phone network"],
    ua: ["Automated user-agent", "a crawler, tool or headless browser by its own description"],
    headers: ["Unusual request", "headers a real browser would send were missing"],
    verified_bot: ["Known bot", "recognised by Cloudflare"],
    backfill_heuristic: ["Older visit, guessed", "recorded before bot filtering: home page only, no referrer, data-centre country"]
  };
  try { var savedKind = localStorage.getItem(KIND_KEY); if (KINDS.hasOwnProperty(savedKind)) S.v.kind = savedKind; } catch (e) { /* storage blocked: People */ }
  function botVisits(n) { return plural(n, "bot visit"); }
  function settle(p) { return p.then(function (d) { return { ok: true, d: d }; }, function (e) { return { ok: false, e: e }; }); }

  /* Overview: the small "Visitors (7d)" card */
  function loadVisitorCard() {
    S.vc = { state: "loading" };
    paintVisitorCard();
    return rpc("admin_visitor_stats", { p_days: 7, p_kind: "human" }).then(function (d) { S.vc = { state: "ready", data: d }; }, function (err) {
      S.vc = { state: kindOf(err) === "missing" ? "missing" : "error", err: err };
    }).then(paintVisitorCard);
  }
  function miniSpark(daily) {
    var W = 160, H = 44, P = 3, n = daily.length, top = Math.max.apply(null, daily.map(function (d) { return d.visitors; }).concat([1]));
    function X(i) { return P + i * (W - 2 * P) / (n - 1 || 1); }
    function Y(v) { return H - P - (v / top) * (H - 2 * P); }
    var line = "M" + daily.map(function (d, i) { return X(i).toFixed(1) + "," + Y(d.visitors).toFixed(1); }).join(" L");
    var area = line + " L" + X(n - 1).toFixed(1) + "," + (H - P) + " L" + X(0).toFixed(1) + "," + (H - P) + " Z";
    return '<svg class="vspark" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="spark-area" d="' + area + '"/><path class="spark-line" d="' + line + '"/></svg>';
  }
  function paintVisitorCard() {
    var box = $("#visCard"), c = S.vc;
    if (!box) return;
    if (!c || c.state === "loading") { box.setAttribute("aria-busy", "true"); box.innerHTML = '<p class="muted">Loading…</p>'; return; }
    box.setAttribute("aria-busy", "false");
    var open = '<a class="kpi-link" href="#visitors">Open Visitors<span class="sr-only"> for the full breakdown</span></a>';
    if (c.state === "missing") { box.innerHTML = '<p class="vcard-msg">Visitor analytics are not set up yet. Run <code>supabase/step5.sql</code> and <code>step6.sql</code>, then deploy the <code>rps-visits</code> Worker (SUPABASE_SETUP.txt, Steps 5 and 6).</p>' + open; return; }
    if (c.state === "error") { box.innerHTML = '<p class="vcard-msg">Couldn\u2019t load the visitor numbers: ' + esc(errText(c.err)) + "</p>" + open; return; }
    var s = c.data || {};
    if (!s.any_data) { box.innerHTML = '<p class="vcard-msg">No visits recorded yet. They appear here a few seconds after someone opens the public site.</p>' + open; return; }
    box.innerHTML = '<div class="vcard-main"><p class="vcard-num"><span class="kpi-val">' + esc(num(s.unique_visitors)) + '</span> <span class="vcard-lab">unique visitors</span></p>' +
      '<p class="kpi-sub">' + esc(plural(s.page_views, "page view")) + " in the last 7 days, " + esc(num(s.today_visitors)) + " today (UTC)</p>" +
      '<p class="kpi-sub vcard-bots">People only. ' + esc(botVisits(s.bot_views)) + " filtered out.</p>" + open + "</div>" +
      '<div class="vcard-spark">' + miniSpark(s.daily || []) + '<p class="vcard-spark-l" aria-hidden="true">visitors per day, last 7 days</p></div>';
  }

  /* Visitors tab */
  function loadVisitors(opts) {
    opts = opts || {};
    var v = S.v, req = ++v.req, days = v.days, kind = v.kind || "human";
    v.loaded = true;
    $("#vBody").setAttribute("aria-busy", "true");
    if (!opts.keep) $("#vBody").innerHTML = skeleton(4);
    $("#vStamp").textContent = "Loading " + KINDS[kind].name.toLowerCase() + ", last " + days + " days\u2026";
    return Promise.all([
      settle(rpc("admin_visitor_stats", { p_days: days, p_kind: kind })), settle(rpc("admin_top_pages", { p_days: days, p_limit: 10, p_kind: kind })),
      settle(rpc("admin_top_referrers", { p_days: days, p_limit: 10, p_kind: kind })), settle(rpc("admin_devices", { p_days: days, p_kind: kind })),
      settle(rpc("admin_countries", { p_days: days, p_limit: 100, p_kind: kind })), loadWorld(), S.postsReady || null
    ]).then(function (r) {
      if (req !== v.req) return;
      v.res = { days: days, kind: kind, stats: r[0], pages: r[1], refs: r[2], devs: r[3], ctry: r[4], world: r[5] };
      v.at = new Date();
      paintVisitors();
    });
  }
  function vSetup(title, text) { return stateBox("", title, text); }
  function bar(n, max) { return '<span class="vbar" aria-hidden="true"><span style="width:' + (max ? Math.max(2, Math.round(n * 100 / max)) : 0) + '%"></span></span>'; }
  function vPanelError(r, what) { return stateBox("is-error", "Couldn\u2019t load " + what, errText(r.e), '<button type="button" class="btn primary" data-retry="visitors">Try again</button>'); }
  function vTable(caption, firstCol, rows, withShare) {
    return '<div class="vt-wrap"><table class="vt"><caption class="sr-only">' + esc(caption) + "</caption><thead><tr><th scope=\"col\">" + esc(firstCol) + "</th>" +
      (withShare ? '<th scope="col" class="num">Share</th>' : "") + '<th scope="col" class="num">Views</th><th scope="col" class="num">Visitors</th></tr></thead><tbody>' + rows + "</tbody></table></div>";
  }
  function pageCell(r) {
    var label, url = null, sub = "";
    if (r.post_id) { label = postTitle(r.post_id); url = "../post.html?id=" + encodeURIComponent(r.post_id); sub = "Post"; }
    else { label = PAGE_NAMES[r.path] || r.path; url = PAGE_URLS[r.path] || null; sub = r.path; }
    return (url ? '<a class="u-link" href="' + esc(url) + '">' + esc(label) + "</a>" : esc(label)) + (sub ? ' <span class="vsub">' + esc(sub) + "</span>" : "");
  }
  function paintVisitors() {
    var v = S.v, R = v.res, body = $("#vBody");
    if (!R) return;
    body.setAttribute("aria-busy", "false");
    var st = R.stats;
    if (!st.ok) {
      var k = kindOf(st.e);
      $("#vStamp").textContent = k === "missing" ? "Visitor analytics are not installed yet." : "Couldn\u2019t load the visitor numbers.";
      body.innerHTML = k === "missing"
        ? stateBox("", "Visitor analytics are not set up yet", "Run supabase/step5.sql and then step6.sql in the Supabase SQL editor, deploy the rps-visits Cloudflare Worker, then reload. The steps are in SUPABASE_SETUP.txt, Steps 5 and 6.", '<button type="button" class="btn primary" data-retry="visitors">I did it, check again</button>')
        : stateBox("is-error", "Couldn\u2019t load the visitor numbers", errText(st.e), '<button type="button" class="btn primary" data-retry="visitors">Try again</button>');
      return;
    }
    var s = st.d || {}, n = R.days, daily = s.daily || [], kind = R.kind, K = KINDS[kind];
    $("#vStamp").textContent = "Showing " + K.name.toLowerCase() + ": " + plural(s.unique_visitors, "visitor") + ", " + plural(s.page_views, "page view") +
      ". Last " + n + " days, today included. Updated " + DTF.format(v.at || new Date()) + ". Days are UTC.";
    var note = '<p class="vnote">How to read this: visitors are counted without cookies or IP addresses, using a code that changes every day, so someone who visits on two days counts twice in a longer range. Page views are every page opened. Your own visits count too. Nothing is counted for the admin pages. Bots are told apart by their network, user-agent and request headers; that is a good guess, not a certainty (someone on a VPN may be counted as a bot).</p>';
    if (!s.any_data) {
      body.innerHTML = stateBox("", "No visits recorded yet", "Nothing has been counted so far. Check that step5.sql was run and the rps-visits Worker is deployed (SUPABASE_SETUP.txt, Step 5), then open the public site in a normal window (not from localhost). The first visit shows up here within a few seconds; press Refresh.") + note;
      return;
    }
    var kpis = '<h2 class="sr-only">Key numbers for the last ' + n + " days</h2>" + '<dl class="kpis vkpis">' +
      card(K.visitors, num(s.unique_visitors), "each day\u2019s visitors added up") +
      card("Page views", num(s.page_views), "pages opened") +
      card("Views per visitor", NF2.format(Number(s.views_per_visitor) || 0), "page views \u00f7 visitors") +
      card(K.today, num(s.today_visitors), "so far today (UTC)") + "</dl>";
    var chart = '<section class="panel chart-panel" aria-labelledby="h-vchart"><h2 id="h-vchart" class="panel-title">' + K.chart + " and page views per day, last " + n + " days</h2>" + visitorChart(daily, n) + "</section>";
    var botsHTML = "";
    if (kind === "human") {
      botsHTML = '<section class="panel vbots" aria-labelledby="h-vbots"><div><h2 id="h-vbots" class="panel-title">Bots</h2><p class="vbots-t">' +
        (Number(s.bot_views) ? "<strong>" + esc(botVisits(s.bot_views)) + "</strong> filtered out of these numbers, last " + n + " days." : "No bot visits in the last " + n + " days.") + "</p></div>" +
        (Number(s.bot_views) ? '<button type="button" class="btn secondary" id="vSeeBots">View bots</button>' : "") + "</section>";
    } else if (kind === "bot") {
      var why = s.reasons || [], whyMax = Math.max.apply(null, why.map(function (r) { return Number(r.views); }).concat([0]));
      botsHTML = '<section class="panel vwhy" aria-labelledby="h-vwhy"><h2 id="h-vwhy" class="panel-title">Why flagged</h2><p class="panel-sub">The first rule each visit matched.</p>' +
        (!why.length ? '<p class="muted vnone">No bot visits in this period.</p>' : vTable("Bot visits by reason in the last " + n + " days", "Reason", why.map(function (r) {
          var t = REASONS[r.reason] || [r.reason, ""];
          return '<tr><th scope="row">' + esc(t[0]) + ' <span class="vsub">' + esc(t[1]) + "</span>" + bar(Number(r.views), whyMax) + '</th><td class="num">' + num(r.views) + '</td><td class="num">' + num(r.visitors) + "</td></tr>";
        }).join(""))) + "</section>";
    }

    var pages = R.pages.ok ? (R.pages.d || []) : null, refs = R.refs.ok ? (R.refs.d || []) : null, devs = R.devs.ok ? (R.devs.d || []) : null, ctry = R.ctry.ok ? (R.ctry.d || []) : null;
    function panel(id, title, sub, inner) { return '<section class="panel" aria-labelledby="' + id + '"><h2 id="' + id + '" class="panel-title">' + esc(title) + '</h2><p class="panel-sub">' + sub + "</p>" + inner + "</section>"; }
    var none = function (t) { return '<p class="muted vnone">' + esc(t) + "</p>"; };
    var pagesHTML = !R.pages.ok ? vPanelError(R.pages, "the top pages") : !pages.length ? none("No page views in this period.") : (function () {
      var max = Math.max.apply(null, pages.map(function (r) { return Number(r.views); }));
      return vTable("Most viewed pages in the last " + n + " days", "Page", pages.map(function (r) {
        return '<tr><th scope="row">' + pageCell(r) + bar(Number(r.views), max) + '</th><td class="num">' + num(r.views) + '</td><td class="num">' + num(r.visitors) + "</td></tr>";
      }).join(""));
    })();
    var refsHTML = !R.refs.ok ? vPanelError(R.refs, "the referrers") : !refs.length ? none("No page views in this period.") : (function () {
      var max = Math.max.apply(null, refs.map(function (r) { return Number(r.views); }));
      return vTable("Where visitors came from in the last " + n + " days", "Source", refs.map(function (r) {
        return '<tr><th scope="row">' + (r.referrer_domain === "direct" ? 'Direct, or no referrer <span class="vsub">typed, bookmark, app or private</span>' : esc(r.referrer_domain)) + bar(Number(r.views), max) + '</th><td class="num">' + num(r.views) + '</td><td class="num">' + num(r.visitors) + "</td></tr>";
      }).join(""));
    })();
    var devsHTML = !R.devs.ok ? vPanelError(R.devs, "the device split") : !devs.length ? none("No page views in this period.") : (function () {
      var total = devs.reduce(function (a, r) { return a + Number(r.views); }, 0);
      return vTable("Page views by device type in the last " + n + " days", "Device", devs.map(function (r) {
        var pct = total ? Number(r.views) * 100 / total : 0;
        return '<tr><th scope="row">' + esc(DEVICE_NAMES[r.device] || r.device) + bar(pct, 100) + '</th><td class="num">' + (Math.round(pct * 10) / 10) + '%</td><td class="num">' + num(r.views) + '</td><td class="num">' + num(r.visitors) + "</td></tr>";
      }).join(""), true);
    })();
    var ctryHTML = !R.ctry.ok ? vPanelError(R.ctry, "the countries") : countrySection(ctry, R.world, n);
    var grid = '<div class="two-col vgrid">' +
      panel("h-vpages", "Top posts and pages", "The ten most viewed. Post titles come from the site\u2019s posts.", pagesHTML) +
      panel("h-vrefs", "Top referrers", "The website each visit came from (its domain only).", refsHTML) +
      panel("h-vdevs", "Devices", "Phone, tablet or computer, guessed from the browser; the browser text itself is never saved.", devsHTML) + "</div>";
    var world = '<section class="panel vmap-panel" aria-labelledby="h-vctry"><h2 id="h-vctry" class="panel-title">' + K.country + "</h2>" +
      '<p class="panel-sub">Where visitors connected from, last ' + n + ' days. The country comes from the network edge; the address itself is never stored.</p>' + ctryHTML + "</section>";
    body.innerHTML = kpis + botsHTML + chart + world + grid + note;
  }

  /* World map (data/world-map.json: Natural Earth outlines pre-converted to SVG paths by tools/build-world-map.mjs; no library, no CDN) */
  var worldReq = null;
  function loadWorld() {
    if (!worldReq) worldReq = fetch("../data/world-map.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function () { worldReq = null; return null; });
    return worldReq;
  }
  function countrySection(rows, world, n) {
    var v = S.v;
    if (!rows.length) return '<p class="muted vnone">No country data for this selection. A country is recorded for each visit when the counting service can tell where the connection came from (it uses Cloudflare\u2019s country code). With none in this period there is no map.</p>';
    var total = rows.reduce(function (a, r) { return a + Number(r.visitors); }, 0);
    rows = rows.slice().sort(function (a, b) { return Number(b.visitors) - Number(a.visitors) || Number(b.views) - Number(a.views) || (a.country < b.country ? -1 : 1); });
    var max = Math.max.apply(null, rows.map(function (r) { return Number(r.visitors); }));
    var by = {}; rows.forEach(function (r) { by[r.country] = r; });
    function share(r) { return total ? Math.round(Number(r.visitors) * 1000 / total) / 10 : 0; }
    function label(r) { return countryName(r.country) + ": " + plural(r.visitors, "visitor") + ", " + share(r) + "% of visitors with a known country"; }
    /* Colour scale: 5 steps, evenly spaced on the square root of the count (so one big country does not wash out the rest). Step 1 = fewest, 5 = most. */
    function step(v) { return Math.min(5, Math.max(1, Math.ceil(5 * Math.sqrt(v / max) - 1e-9))); }
    var map = "", drawn = {};
    if (world && world.c) {
      var back = [], front = [], dots = [], SMALL = 200;      /* outlines under 200 px^2 (on the 1000 px wide map) also get a dot: Nepal, Belgium, Israel ... */
      function dot(id, x, y, r) {
        drawn[id] = 1;
        dots.push('<span class="vdot s' + step(Number(r.visitors)) + '" data-c="' + esc(id) + '" tabindex="0" role="img" aria-label="' + esc(label(r)) + '" style="left:' + (x * 100 / world.w).toFixed(2) + "%;top:" + (y * 100 / world.h).toFixed(2) + '%"><i></i></span>');
      }
      world.c.forEach(function (c) {
        var r = by[c.id];
        if (!r) { back.push('<path class="vc" d="' + c.d + '"/>'); return; }
        var s = step(Number(r.visitors));
        if (c.a < SMALL) {      /* the dot is the keyboard / screen reader stop; the outline only colours the shape and shows the tip on hover */
          front.push('<path class="vc has s' + s + '" d="' + c.d + '" data-c="' + esc(c.id) + '" data-l="' + esc(label(r)) + '" aria-hidden="true"/>');
          dot(c.id, c.x, c.y, r);
        } else {
          drawn[c.id] = 1;
          front.push('<path class="vc has s' + s + '" d="' + c.d + '" data-c="' + esc(c.id) + '" tabindex="0" role="img" aria-label="' + esc(label(r)) + '"/>');
        }
      });
      (world.p || []).forEach(function (p) { if (by[p.id]) dot(p.id, p.x, p.y, by[p.id]); });      /* places too small to have an outline in the map data */
      /* legend: one swatch per step that is actually used, with the range of visitor counts it stands for */
      var leg = '<span class="vmap-step"><i class="vsw"></i>none</span>', lo = 1;
      for (var k2 = 1; k2 <= 5; k2++) {
        var hi = k2 === 5 ? max : Math.min(max, Math.floor(max * k2 * k2 / 25 + 1e-9));
        if (hi >= lo) { leg += '<span class="vmap-step"><i class="vsw s' + k2 + '"></i>' + (lo === hi ? num(lo) : num(lo) + "\u2013" + num(hi)) + "</span>"; lo = hi + 1; }
      }
      map = '<div class="vmap" id="vMap"><svg viewBox="0 0 ' + world.w + " " + world.h + '" role="group" aria-label="World map shaded by number of visitors. Each shaded country can be focused; the table below lists the same numbers." focusable="false">' + back.join("") + front.join("") + "</svg>" + dots.join("") +
        '<div class="vmap-tip" id="vMapTip" aria-hidden="true" hidden></div></div>' +
        '<div class="vmap-legend" aria-hidden="true"><span class="vmap-lt">Visitors</span>' + leg + "</div>";
    } else {
      map = '<p class="muted vnone">The map could not be loaded, so only the table is shown.</p>';
    }
    var undrawn = rows.filter(function (r) { return world && world.c && !drawn[r.country]; });
    var shown = v.allCtry ? rows : rows.slice(0, 10);
    var tbl = '<div class="vt-wrap"><table class="vt vctry"><caption class="sr-only">Visitors by country in the last ' + n + " days, most visitors first. Share is of visitors whose country is known.</caption><thead><tr>" +
      '<th scope="col" class="num">Rank</th><th scope="col">Country</th><th scope="col" class="num">Visitors</th><th scope="col" class="num">Share</th></tr></thead><tbody>' +
      shown.map(function (r, i) {
        return '<tr><td class="num">' + (i + 1) + '</td><th scope="row">' + esc(countryName(r.country)) + ' <span class="vsub">' + esc(r.country) + "</span>" + bar(Number(r.visitors), max) + '</th><td class="num">' + num(r.visitors) + '</td><td class="num">' + share(r) + "%</td></tr>";
      }).join("") + "</tbody></table></div>" +
      (rows.length > 10 ? '<button type="button" class="btn secondary sm vmore" id="vCtryAll" aria-expanded="' + (v.allCtry ? "true" : "false") + '">' + (v.allCtry ? "Show only the top 10" : "Show all " + num(rows.length) + " countries") + "</button>" : "") +
      (undrawn.length ? '<p class="vnote">Too small to draw on this map: ' + esc(undrawn.map(function (r) { return countryName(r.country) + " (" + r.visitors + ")"; }).join(", ")) + ".</p>" : "");
    return map + tbl;
  }
  function tipFor(path) {
    var tip = $("#vMapTip"), box = $("#vMap");
    if (!tip || !box) return;
    var lab = path.getAttribute("aria-label") || path.getAttribute("data-l") || "";
    tip.textContent = lab.replace(/, \d+(\.\d)?% of visitors with a known country$/, " (" + (/(\d+(?:\.\d)?)%/.exec(lab) || [0, ""])[1] + "%)");
    tip.hidden = false;
    return { tip: tip, box: box };
  }
  function placeTip(t, x, y) {
    var b = t.box.getBoundingClientRect(), w = t.tip.offsetWidth;
    t.tip.style.left = Math.min(Math.max(x - b.left, w / 2 + 4), b.width - w / 2 - 4) + "px";
    t.tip.style.top = Math.max(y - b.top, 34) + "px";
  }
  function hideTip() { var tip = $("#vMapTip"); if (tip) tip.hidden = true; }
  document.addEventListener("mouseover", function (e) { var p = e.target.closest && e.target.closest("#vMap [data-c]"); if (p) { var t = tipFor(p); if (t) placeTip(t, e.clientX, e.clientY); } });
  document.addEventListener("mousemove", function (e) { var p = e.target.closest && e.target.closest("#vMap [data-c]"); var tip = $("#vMapTip"); if (p && tip && !tip.hidden) placeTip({ tip: tip, box: $("#vMap") }, e.clientX, e.clientY); });
  document.addEventListener("mouseout", function (e) { if (e.target.closest && e.target.closest("#vMap [data-c]")) hideTip(); });
  document.addEventListener("focusin", function (e) {
    var p = e.target.closest && e.target.closest("#vMap [data-c]");
    if (!p) return;
    var t = tipFor(p), r = p.getBoundingClientRect();
    if (t) placeTip(t, r.left + r.width / 2, r.top + r.height / 2);
  });
  document.addEventListener("focusout", function (e) { if (e.target.closest && e.target.closest("#vMap [data-c]")) hideTip(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hideTip(); });
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("#vCtryAll");
    if (!b) return;
    S.v.allCtry = !S.v.allCtry; paintVisitors();
    var nb = $("#vCtryAll"); if (nb) nb.focus();
  });
  function visitorChart(daily, n) {
    if (!daily.length) return '<p class="muted">No data yet.</p>';
    var W = 600, H = 140, P = 6, len = daily.length;
    var maxV = Math.max.apply(null, daily.map(function (d) { return d.visitors; })), maxP = Math.max.apply(null, daily.map(function (d) { return d.views; })), top = Math.max(maxP, 1);
    var totalV = daily.reduce(function (a, d) { return a + d.visitors; }, 0), totalP = daily.reduce(function (a, d) { return a + d.views; }, 0);
    var best = daily.reduce(function (b, d) { return d.visitors > b.visitors ? d : b; }, daily[0]);
    function X(i) { return P + i * (W - 2 * P) / (len - 1 || 1); }
    function Y(val) { return H - P - (val / top) * (H - 2 * P); }
    function path(key) { return "M" + daily.map(function (d, i) { return X(i).toFixed(1) + "," + Y(d[key]).toFixed(1); }).join(" L"); }
    var lineV = path("visitors"), lineP = path("views");
    var area = lineV + " L" + X(len - 1).toFixed(1) + "," + (H - P) + " L" + X(0).toFixed(1) + "," + (H - P) + " Z";
    var hot = daily.map(function (d, i) {
      var w = (W - 2 * P) / (len - 1 || 1);
      return '<rect class="spark-hit" x="' + (X(i) - w / 2).toFixed(1) + '" y="0" width="' + w.toFixed(1) + '" height="' + H + '"><title>' + esc(dayLabel(d.day) + ": " + plural(d.visitors, "visitor") + ", " + plural(d.views, "page view")) + "</title></rect>";
    }).join("");
    var summary = totalP
      ? "Last " + n + " days: " + plural(totalV, "visitor") + " (each day\u2019s visitors added up) and " + plural(totalP, "page view") + ". Busiest day " + dayLabel(best.day) + " with " + plural(best.visitors, "visitor") + ". Today " + plural(daily[len - 1].visitors, "visitor") + "."
      : "No visits were recorded in the last " + n + " days.";
    return '<p class="chart-sum" id="vChartSum">' + esc(summary) + "</p>" +
      '<ul class="vlegend"><li><svg width="26" height="10" viewBox="0 0 26 10" aria-hidden="true" focusable="false"><path class="spark-line" d="M1 5 H25"/></svg>Unique visitors (filled line)</li>' +
      '<li><svg width="26" height="10" viewBox="0 0 26 10" aria-hidden="true" focusable="false"><path class="spark-line is-alt" d="M1 5 H25"/></svg>Page views (dashed line)</li></ul>' +
      '<svg class="spark vspark-big" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-labelledby="vChartSum" focusable="false">' +
      '<line class="spark-base" x1="' + P + '" y1="' + (H - P) + '" x2="' + (W - P) + '" y2="' + (H - P) + '"/>' +
      '<path class="spark-area" d="' + area + '"/><path class="spark-line is-alt" d="' + lineP + '"/><path class="spark-line" d="' + lineV + '"/>' + hot + "</svg>" +
      '<div class="chart-axis" aria-hidden="true"><span>' + esc(dayLabel(daily[0].day)) + "</span><span>peak " + num(maxP) + " views a day</span><span>" + esc(dayLabel(daily[len - 1].day)) + "</span></div>" +
      '<details class="chart-data"><summary>Show the numbers as a table</summary><div class="tbl-wrap small"><table class="vt"><caption class="sr-only">Visitors and page views per day, last ' + n + ' days, newest first</caption><thead><tr><th scope="col">Day (UTC)</th><th scope="col" class="num">Visitors</th><th scope="col" class="num">Page views</th></tr></thead><tbody>' +
      daily.slice().reverse().map(function (d) { return '<tr><th scope="row">' + esc(dayLabel(d.day)) + '</th><td class="num">' + num(d.visitors) + '</td><td class="num">' + num(d.views) + "</td></tr>"; }).join("") + "</tbody></table></div></details>";
  }
  $$('#vRange input[name="vr"]').forEach(function (r) {
    r.addEventListener("change", function () { if (!r.checked) return; S.v.days = Number(r.value) || 30; loadVisitors(); });
  });
  function setKind(kind) {
    S.v.kind = kind;
    try { localStorage.setItem(KIND_KEY, kind); } catch (e) { /* storage blocked: remembered until the page closes */ }
    loadVisitors();
  }
  $$('#vKind input[name="vk"]').forEach(function (r) {
    r.checked = r.value === (S.v.kind || "human");
    r.addEventListener("change", function () { if (r.checked) setKind(r.value); });
  });
  document.addEventListener("click", function (e) {
    if (!(e.target.closest && e.target.closest("#vSeeBots"))) return;
    var r = $('#vKind input[value="bot"]');
    r.checked = true; r.focus(); setKind("bot");          /* the button goes away with the repaint, so focus moves to the switch */
  });
  $("#refreshVis").addEventListener("click", function () { loadVisitors({ keep: true }); loadVisitorCard(); });

  /* ---------- theme ---------- */
  function paintTheme() {
    var dark = document.documentElement.getAttribute("data-theme") !== "light", b = $("#themeBtn");
    b.setAttribute("aria-pressed", String(dark));
    b.innerHTML = ico(dark ? "moon" : "sun", 22);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", dark ? "#0b1416" : "#ffffff");
  }
  $("#themeBtn").addEventListener("click", function () {
    var next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("rps:theme", next); } catch (e) { /* storage blocked: applies to this page view only */ }
    paintTheme();
  });
  paintTheme();

  /* ---------- start ---------- */
  function start() {
    paintWho();
    if (!A || !A.enabled) { setGate("off"); S.booted = true; return; }
    setGate("loading");
    A.boot();
    A.onChange(function (v) {
      paintWho();
      if (!v && S.gate === "ready") { resetData(); setGate("login"); }
      else if (v && (S.gate === "login" || S.gate === "denied")) check();
    });
    A.onLoginResult(function (r) {
      if (r && r.ok) { if (S.gate !== "ready") check(); }
      else setGate("login", "The login did not complete: " + (r && r.reason || "unknown reason") + ".");
    });
    A.client().then(function (sb) { return sb.auth.getSession(); }).then(function (res) {
      var session = res && res.data && res.data.session;
      if (S.gate !== "loading") return;                      // the login result already decided
      if (session) check(); else { setGate("login"); S.booted = true; }
    }, function (err) { setGate("error", errText(err) + "."); S.booted = true; });
  }
  start();
})();
