/* r/PranjalSapkota: notification content for the header bell (step 3). Loaded after js/app.js on every page that has the header.
 *
 * Two sources are merged, newest first, at most 30:
 *   1. Supabase (supabase/step3.sql): replies to your comments, and for the admin new comments, sign-ups and banned-account activity.
 *      One RPC, my_notifications(). If Supabase is off, the function is missing (step3.sql not run yet) or the call fails, this
 *      source is skipped silently and only the second one is shown.
 *   2. New posts, computed in the browser: posts in data/posts.json whose id is not in localStorage "rps:notif:postsSeen"
 *      (a JSON array of post ids). The very first time this browser loads any page the marker is created with every current post,
 *      so nobody is flooded. A post counts as seen when its notification is chosen, when "Mark all as read" is pressed, or when its
 *      page is opened. No database is involved. If storage is blocked nothing is ever flagged as new.
 *
 * Realtime: after the first successful load this subscribes to INSERTs on public.notifications for the viewer (Supabase Realtime,
 * the table is added to the publication by step3.sql) and reloads the bell when one arrives. The list is also reloaded on every
 * page load and every time the panel opens, so nothing depends on Realtime working.
 */
(function () {
  "use strict";

  var A = window.RPS_AUTH, I = window.RPS_I18N, N = window.RPS_NOTIFS;
  if (!A || !I || !N) return;
  var T = I.t;

  var SEEN_KEY = "rps:notif:postsSeen";
  var MISSING_KEY = "rps:notif:dbMissing";   // sessionStorage: when the function was last found missing, so a page does not keep asking
  var MISSING_MS = 5 * 60 * 1000;
  var MAX = 30;

  /* ---------- new posts (per browser) ---------- */
  var memSeen = null;                        // fallback when localStorage is blocked
  function allIds() { return (window.POSTS || []).map(function (p) { return p.id; }); }
  function readSeen() {
    try {
      var v = JSON.parse(localStorage.getItem(SEEN_KEY));
      return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string"; }) : null;
    } catch (e) { return null; }
  }
  function writeSeen(ids) {
    var keep = allIds(), out = [];
    ids.forEach(function (id) { if (keep.indexOf(id) > -1 && out.indexOf(id) < 0) out.push(id); });
    memSeen = out;
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(out)); } catch (e) { /* blocked: kept for this page only */ }
  }
  function seen() { var s = readSeen(); return s || memSeen || []; }
  function markSeen(ids) { writeSeen(seen().concat(ids)); }
  function initSeen() {
    if (readSeen() === null && memSeen === null) writeSeen(allIds());   // first visit (or unreadable value): everything counts as seen
    if (memSeen === null) memSeen = readSeen();
  }
  function postById(id) {
    var l = window.POSTS || [];
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }
  function postUrl(id) { return "post.html?id=" + encodeURIComponent(id); }
  function newPostItems() {
    var s = seen();
    return (window.POSTS || []).filter(function (p) { return s.indexOf(p.id) < 0; }).map(function (p) {
      var ts = Date.parse(p.date);
      return { id: "post:" + p.id, avatar: { sub: true }, icon: "bell", text: T("notif.newPost", { title: p.title || p.id }), time: isNaN(ts) ? "" : ts, ts: isNaN(ts) ? 0 : ts, link: postUrl(p.id), unread: true };
    });
  }

  /* ---------- database notifications ---------- */
  function sessionGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sessionSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function missingRecently() { var t = Number(sessionGet(MISSING_KEY)); return !!t && Date.now() - t < MISSING_MS; }
  function isMissing(err) {
    var c = String(err && err.code || ""), m = String(err && err.message || "");
    return /^(PGRST20[25]|42883|42P01)$/.test(c) || /could not find the function|schema cache|does not exist/i.test(m);
  }
  function dbItem(r) {
    var name = r.actor_username || "";
    var base = { id: "db:" + r.id, time: r.created_at, ts: Date.parse(r.created_at) || 0, unread: !r.read_at, avatar: name ? { user: name, url: r.actor_avatar || "" } : null };
    if (r.type === "reply") {
      base.icon = "comment"; base.text = T("notif.reply", { name: name });
      base.link = r.comment_id ? postUrl(r.post_id) + "#rc-" + r.comment_id : postUrl(r.post_id);
    } else if (r.type === "post_comment") {
      var p = postById(r.post_id);
      base.icon = "comment"; base.text = T("notif.postComment", { name: name, title: p ? p.title : r.post_id });
      base.link = r.comment_id ? postUrl(r.post_id) + "#rc-" + r.comment_id : postUrl(r.post_id);
    } else if (r.type === "signup") {
      base.icon = "user"; base.text = T("notif.signup", { name: name });
      base.link = name ? A.profileUrl(name) : "";
    } else if (r.type === "banned_activity") {
      base.icon = "close"; base.text = T(r.detail === "vote" ? "notif.bannedVote" : "notif.bannedComment", { name: name });
      base.link = name ? A.profileUrl(name) : "";
    } else return null;
    return base;
  }

  var recent = null;                         // the last load, reused for a moment so the page-load refreshes do not each hit the network
  function loadDb(viewer) {
    if (!A.enabled || missingRecently()) return Promise.resolve([]);
    if (recent && recent.uid === viewer.id && Date.now() - recent.at < 1500) return recent.p;
    var p = A.client().then(function (sb) {
      if (!sb) return [];
      return sb.rpc("my_notifications", { p_limit: MAX }).then(function (res) {
        if (res.error) {
          if (isMissing(res.error)) { sessionSet(MISSING_KEY, String(Date.now())); return []; }
          throw res.error;
        }
        listen(sb, viewer);
        return (res.data || []).map(dbItem).filter(Boolean);
      });
    });
    recent = { uid: viewer.id, at: Date.now(), p: p };
    return p;
  }

  /* ---------- realtime ---------- */
  var live = null, liveTimer = 0;
  function unlisten() {
    if (!live) return;
    try { live.sb.removeChannel(live.ch); } catch (e) { /* ignore */ }
    live = null;
  }
  function listen(sb, viewer) {
    if (live && live.uid === viewer.id) return;
    unlisten();
    if (typeof sb.channel !== "function") return;
    try {
      var ch = sb.channel("rps-notif-" + viewer.id).on("postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: "user_id=eq." + viewer.id },
        function () { clearTimeout(liveTimer); liveTimer = setTimeout(function () { recent = null; N.refresh(); }, 300); }).subscribe();
      live = { uid: viewer.id, sb: sb, ch: ch };
    } catch (e) { live = null; /* Realtime unavailable: the list still reloads on open */ }
  }
  A.onChange(function (v) { if (!v) { unlisten(); recent = null; } });

  /* ---------- the provider ---------- */
  function provider(viewer) {
    return window.RPS_DATA.then(function () {
      var posts = newPostItems();
      return loadDb(viewer).then(function (rows) { return rows; }, function (err) {
        if (!posts.length) throw err;       // nothing to show and Supabase is down: say so
        return [];                          // otherwise degrade to the local items without a fuss
      }).then(function (rows) {
        return rows.concat(posts).sort(function (a, b) { return b.ts - a.ts; }).slice(0, MAX);
      });
    });
  }

  function dbUpdate(fn) {
    if (!A.enabled) return Promise.resolve();
    return A.client().then(function (sb) { return sb ? fn(sb) : null; }).then(function () { recent = null; }, function () { /* the next load shows the truth */ });
  }
  N.setHandlers({
    open: function (it, wasUnread) {
      if (!wasUnread) return null;
      if (it.id.indexOf("post:") === 0) { markSeen([it.id.slice(5)]); return Promise.resolve(); }
      if (it.id.indexOf("db:") === 0) {
        return dbUpdate(function (sb) { return sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", it.id.slice(3)); });
      }
      return null;
    },
    markAll: function () {
      markSeen(allIds());
      if (missingRecently()) return Promise.resolve();
      return dbUpdate(function (sb) { return sb.rpc("mark_all_read"); });
    }
  });

  /* ---------- start ---------- */
  window.RPS_DATA.then(function () {
    initSeen();                             // on every page, logged in or not, so logging in later never floods
    if (document.body.getAttribute("data-page") === "post") {
      var id = new URLSearchParams(location.search).get("id");
      if (id && postById(id)) markSeen([id]);   // reading a post counts as having seen it
    }
    N.setProvider(provider);
  }, function () { /* posts.json failed to load: the page already says so */ });
})();
