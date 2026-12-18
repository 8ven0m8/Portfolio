/* r/PranjalSapkota: votes + shared community state (step 2). Loaded after js/auth.js, before js/app.js.
 *
 * Replaces the old localStorage-only arrows. A score on screen is   (number from data/posts.json) + (real vote sum).
 * Real votes live in Supabase (supabase/step2.sql). Logged out, an arrow opens the login modal; while accounts are
 * still off (placeholder config) the arrows are inert and the seed score is shown as before.
 *
 * Vote keys (data-key on .vote):   p:<postId>   post
 *                                  s:<postId>:<path>   seed comment from posts.json, e.g. s:welcome:0.1
 *                                  c:<uuid>     real comment
 * Window API:
 *   RPS_VOTES.html(key, base)        markup for a vote control (app.js voteHTML delegates here)
 *   RPS_VOTES.loadFeed()             one RPC for every post card: scores, comment counts, my votes -> Promise<changed>
 *   RPS_VOTES.loadThread(postId)     one RPC for a post page: post + seed comments + real comments
 *   RPS_VOTES.score(key, base)       displayed score now          RPS_VOTES.realComments(postId)
 *   RPS_VOTES.watch(fn)              fn() runs when the viewer logs in/out (re-fetch my votes)
 *   RPS_COMMUNITY.me                 { isAdmin, banned } of the viewer, read from their profiles row (UI only; RLS decides)
 */
(function () {
  "use strict";

  var A = window.RPS_AUTH || { enabled: false, viewer: null, onChange: function () { }, client: function () { return Promise.resolve(null); } };
  var I = window.RPS_I18N;
  var STATE = {};          // key -> { real: sum of real votes, mine: -1 | 0 | 1 }
  var FEED = {};           // postId -> real (live) comment count
  var pending = {};
  var watchers = [];
  var meListeners = [];

  /* The old build kept votes in this browser only. Those can't be real votes, so drop them (nothing double-counts). */
  try { localStorage.removeItem("rps:votes"); } catch (e) { /* ignore */ }

  function R() { return window.RPS; }
  function st(key) { return STATE[key] || (STATE[key] = { real: 0, mine: 0 }); }
  function find(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function sel(key) { return '.vote[data-key="' + key.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"]'; }

  /* ---------- shared community state ---------- */
  var ME = { isAdmin: false, banned: false, ready: false };
  var meRun = 0;
  function loadMe() {
    var run = ++meRun, v = A.viewer;
    if (!A.enabled || !v) { setMe(false, false, true); return Promise.resolve(ME); }
    return A.client().then(function (sb) {
      return sb.from("profiles").select("is_admin, banned").eq("id", v.id).maybeSingle();
    }).then(function (res) {
      if (run !== meRun) return ME;
      var row = res && !res.error && res.data;
      setMe(!!(row && row.is_admin), !!(row && row.banned), true); // columns missing (step2.sql not run yet): plain visitor
      return ME;
    }).catch(function () { if (run === meRun) setMe(ME.isAdmin, ME.banned, true); return ME; });
  }
  function setMe(isAdmin, banned, ready) {
    var changed = ME.isAdmin !== isAdmin || ME.banned !== banned || ME.ready !== ready;
    ME.isAdmin = isAdmin; ME.banned = banned; ME.ready = ready;
    if (changed) meListeners.forEach(function (fn) { try { fn(ME); } catch (e) { /* keep going */ } });
  }
  /* A banned account used the vote arrows or the comment controls: tell the admin (supabase/step3.sql report_banned_attempt, which only
     records anything for a banned caller and de-duplicates per hour). Once per kind and page view; failures and a missing function are ignored. */
  var reported = {};
  function reportBanned(kind, postId) {
    var k = kind + ":" + (postId || "");
    if (!A.enabled || !A.viewer || reported[k]) return;
    reported[k] = true;
    A.client().then(function (sb) { return sb.rpc("report_banned_attempt", { p_kind: kind, p_post: postId || null }); }).catch(function () { /* best effort */ });
  }
  window.RPS_COMMUNITY = {
    enabled: A.enabled,
    me: ME,
    loadMe: loadMe,
    reportBanned: reportBanned,
    onMe: function (fn) { meListeners.push(fn); },
    get BANNED_TEXT() { return I.t("banned.title"); },   // a getter: the table only exists once js/i18n.js has loaded it, long after this file runs
    db: function () { return A.client(); }
  };

  /* ---------- markup ---------- */
  function html(key, base) {
    var r = R(), s = st(key), v = s.mine, shown = base + s.real, off = !A.enabled;
    var tip = off ? ' title="' + I.th("vote.offTip") + '"' : "";
    return '<div class="vote' + (v === 1 ? " is-up" : v === -1 ? " is-down" : "") + (off ? " vote-off" : "") + '" data-key="' + r.esc(key) + '" data-base="' + base + '">' +
      '<button type="button" class="vbtn up" data-vote="1" aria-label="' + I.th("vote.up") + '" aria-pressed="' + (v === 1) + '"' + tip + ">" + r.ico("up", 16) + "</button>" +
      '<span class="score" aria-label="' + I.th("score.aria", { n: shown }) + '">' + r.fmt(shown) + "</span>" +
      '<button type="button" class="vbtn down" data-vote="-1" aria-label="' + I.th("vote.down") + '" aria-pressed="' + (v === -1) + '"' + tip + ">" + r.ico("down", 16) + "</button></div>";
  }
  function paint(el) {
    var key = el.getAttribute("data-key"), s = st(key), base = Number(el.getAttribute("data-base")) || 0, r = R();
    el.classList.toggle("is-up", s.mine === 1);
    el.classList.toggle("is-down", s.mine === -1);
    el.classList.toggle("is-busy", !!pending[key]);
    el.querySelector(".up").setAttribute("aria-pressed", String(s.mine === 1));
    el.querySelector(".down").setAttribute("aria-pressed", String(s.mine === -1));
    var sc = el.querySelector(".score");
    sc.textContent = r.fmt(base + s.real);
    sc.setAttribute("aria-label", I.t("score.aria", { n: base + s.real }));
  }
  function paintKey(key) { find(sel(key)).forEach(paint); }
  function paintAll() { find(".vote[data-key]").forEach(paint); }

  /* ---------- reading ---------- */
  function keyOf(type, id) { return (type === "post" ? "p:" : type === "seed" ? "s:" : "c:") + id; }
  function target(key) {
    var t = key.charAt(0);
    return { type: t === "p" ? "post" : t === "s" ? "seed" : "comment", id: key.slice(2) };
  }
  /* the posts.json id of the page being read, when it is a post page (used only to tell the admin where a banned attempt happened) */
  function pageId() {
    if (document.body.getAttribute("data-page") !== "post") return null;
    var id = new URLSearchParams(location.search).get("id");
    return id && /^[a-z0-9-]{1,80}$/.test(id) ? id : null;
  }
  /* rows: [{ target_type, target_id, score, my_vote }]; keys in scope(key) that are absent become 0. */
  function ingest(rows, inScope) {
    var seen = {};
    rows.forEach(function (r) {
      var k = keyOf(r.target_type, r.target_id);
      seen[k] = true;
      if (pending[k]) return;
      var s = st(k); s.real = Number(r.score) || 0; s.mine = Number(r.my_vote) || 0;
    });
    Object.keys(STATE).forEach(function (k) {
      if (!seen[k] && !pending[k] && inScope(k)) { STATE[k].real = 0; STATE[k].mine = 0; }
    });
    paintAll();
  }
  function rpc(name, args) {
    return A.client().then(function (sb) { return sb.rpc(name, args || {}); }).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }
  function loadFeed() {
    if (!A.enabled) return Promise.resolve(false);
    return rpc("feed_stats").then(function (rows) {
      rows = rows || [];
      FEED = {};
      rows.forEach(function (r) { FEED[r.post_id] = Number(r.comments) || 0; });
      ingest(rows.map(function (r) { return { target_type: "post", target_id: r.post_id, score: r.score, my_vote: r.my_vote }; }),
        function (k) { return k.charAt(0) === "p"; });
      return true;
    }).catch(function () { return false; }); // Supabase down / step2.sql not run: keep the seed numbers
  }
  function loadThread(postId) {
    if (!A.enabled) return Promise.resolve(false);
    return rpc("thread_stats", { p_post: postId }).then(function (rows) {
      ingest(rows || [], function (k) { return k === "p:" + postId || k.indexOf("s:" + postId + ":") === 0 || k.charAt(0) === "c"; });
      return true;
    }).catch(function () { return false; });
  }

  /* ---------- writing: optimistic, with rollback ---------- */
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-vote]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    var r = R(), box = b.closest(".vote"), key = box.getAttribute("data-key"), dir = Number(b.getAttribute("data-vote"));
    if (!A.enabled) { r.toast(I.t("vote.offToast")); return; }
    if (!A.viewer) { r.openModal("login"); return; }
    if (ME.banned) { reportBanned("vote", pageId()); r.toast(window.RPS_COMMUNITY.BANNED_TEXT); return; }
    if (pending[key]) return;

    var s = st(key), prev = { real: s.real, mine: s.mine }, next = s.mine === dir ? 0 : dir, t = target(key);
    s.mine = next; s.real += next - prev.mine;
    pending[key] = true;
    paintKey(key);
    rpc("cast_vote", { p_type: t.type, p_id: t.id, p_value: next }).then(function (total) {
      if (typeof total === "number") s.real = total;
    }).catch(function (err) {
      s.real = prev.real; s.mine = prev.mine;
      if (err && err.code === "42501") { loadMe().then(function () { if (ME.banned) reportBanned("vote", pageId()); }); r.toast(window.RPS_COMMUNITY.BANNED_TEXT); }
      else if (err && err.code === "28000") { r.toast(I.t("vote.relogin")); }
      else { r.toast(I.t("vote.failed")); }
    }).then(function () {
      delete pending[key];
      paintKey(key);
    });
  });

  /* ---------- viewer changes ---------- */
  A.onChange(function (v) {
    if (!v) { Object.keys(STATE).forEach(function (k) { STATE[k].mine = 0; }); paintAll(); }
    loadMe();
    watchers.forEach(function (fn) { try { fn(v); } catch (e) { /* keep going */ } });
  });
  if (A.viewer) loadMe();

  window.RPS_VOTES = {
    html: html,
    loadFeed: loadFeed,
    loadThread: loadThread,
    score: function (key, base) { return base + st(key).real; },
    realComments: function (postId) { return FEED[postId] || 0; },
    watch: function (fn) { watchers.push(fn); },
    ingestRaw: ingest
  };
})();
