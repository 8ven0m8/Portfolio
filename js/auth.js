/* r/PranjalSapkota: visitor accounts (Supabase Auth, GitHub login). Loaded on every page, before app.js.
 *
 * Exposes window.RPS_AUTH:
 *   enabled        false while js/supabase-config.js still holds placeholders. Everything below is then a no-op.
 *   viewer         the logged-in visitor or null: { id, username, name, avatar, isAdmin }.
 *                  Read synchronously from a small localStorage cache, so the header paints without a flash;
 *                  it is reconciled with the real Supabase session as soon as the SDK has loaded.
 *   client()       Promise of the Supabase client (loads supabase-js on first use), or null when not enabled.
 *                  Step 2 (comments, votes) should use this: RPS_AUTH.client().then(function (sb) { ... }).
 *   onChange(fn)   fn(viewer) runs whenever the viewer changes (login, logout, profile loaded).
 *   onLoginResult(fn)  fn({ ok, viewer } | { ok:false, reason }) once the OAuth return trip finished (or failed).
 *   loginFailed    true when the return trip from GitHub failed on this page view (the header must not hide that).
 *   signIn(), signOut(), boot(), profileUrl(username)
 *
 * How the return trip works (supabase-js 2.120.1 + GoTrue, PKCE):
 *   signInWithOAuth stores a code verifier in localStorage, GitHub -> Supabase /auth/v1/callback -> a 302 back to
 *   redirectTo with  ?code=<auth code>  in the QUERY (or ?error=...&error_description=... plus the same in the #hash
 *   on failure). The SDK would normally spot that code itself (detectSessionInUrl), but it only looks once, when the
 *   client object is created, and on the feed page js/feed.js rewrites the URL (history.replaceState) while the SDK is
 *   still downloading. By then the code is gone, so nothing was ever exchanged and nothing was reported.
 *   So this file reads the return params synchronously at load (before any other script can touch the URL), removes
 *   them from the address bar, turns the SDK's own detection OFF and does the exchange explicitly, once, in boot().
 *
 * Debugging: open any page with ?authdebug=1 (sticks via localStorage "rps:authdebug"="1"; ?authdebug=0 turns it off).
 * Every step is logged to the console as "[rps-auth] ..." and mirrored to localStorage "rps:authdebug:log", which
 * survives the redirects. Print it with RPS_AUTH.trace(). Tokens and codes are never logged.
 *
 * isAdmin is display-only (it just shows the owner's avatar and an "Admin" link). Real edit rights stay with
 * GitHub repo permissions through Decap CMS, and data access is enforced by Row Level Security in Supabase.
 */
(function () {
  "use strict";

  var CFG = window.RPS_CONFIG || {};
  var ADMIN_LOGIN = "8ven0m8";
  var CACHE_KEY = "rps:viewer";
  var DEBUG_KEY = "rps:authdebug";
  var TRACE_KEY = "rps:authdebug:log";
  var SDK_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js";
  var SDK_SRI = "sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7";
  var VERIFIER_KEY = /^sb-.+-code-verifier$/;      // legacy key, per-flow keys (…-flow-<hex>-…) and the …-flows-… index
  var RETURN_KEYS = ["code", "sb_flow_id", "error", "error_code", "error_description"];

  var enabled = typeof CFG.SUPABASE_URL === "string" && typeof CFG.SUPABASE_ANON_KEY === "string" &&
    /^https:\/\/\S+$/.test(CFG.SUPABASE_URL) && CFG.SUPABASE_ANON_KEY.length > 0 &&
    !/YOUR[-_]/i.test(CFG.SUPABASE_URL + CFG.SUPABASE_ANON_KEY);

  var listeners = [];
  var resultListeners = [];
  var pendingResult = null;
  var clientPromise = null;
  var booted = false;

  /* ---------- debug trace (opt-in) ---------- */
  var DEBUG = (function () {
    var flag = new URLSearchParams(location.search).get("authdebug");
    try {
      if (flag === "1") localStorage.setItem(DEBUG_KEY, "1");
      else if (flag === "0") { localStorage.removeItem(DEBUG_KEY); localStorage.removeItem(TRACE_KEY); }
      return flag === "1" || (flag !== "0" && localStorage.getItem(DEBUG_KEY) === "1");
    } catch (e) { return flag === "1"; }
  })();

  function safe(v) {
    if (v == null || typeof v === "number" || typeof v === "boolean") return v;
    if (typeof v === "string") return /eyJ[\w-]{8,}\.|^sb_(secret|publishable)_/.test(v) ? "[redacted]" : (v.length > 160 ? v.slice(0, 160) + "…" : v);
    if (Array.isArray(v)) return v.slice(0, 20).map(safe);
    if (typeof v === "object") {
      var o = {};
      Object.keys(v).slice(0, 20).forEach(function (k) {
        o[k] = /token|secret|password|verifier|jwt|^code$/i.test(k) ? "[redacted]" : safe(v[k]);
      });
      return o;
    }
    return String(v);
  }
  function dbg(step, data) {
    if (!DEBUG) return;
    var d = data === undefined ? "" : safe(data);
    try { console.log("[rps-auth] " + step, d === "" ? "" : d); } catch (e) { /* no console */ }
    try {
      var log = JSON.parse(localStorage.getItem(TRACE_KEY) || "[]");
      log.push(new Date().toISOString().slice(11, 23) + " " + location.pathname + " " + step + (d === "" ? "" : " " + JSON.stringify(d)));
      localStorage.setItem(TRACE_KEY, JSON.stringify(log.slice(-120)));
    } catch (e) { /* storage blocked */ }
  }
  function trace() {
    var t = "";
    try { t = JSON.parse(localStorage.getItem(TRACE_KEY) || "[]").join("\n"); } catch (e) { /* ignore */ }
    try { console.log(t || "(no trace yet: load a page with ?authdebug=1 first)"); } catch (e) { /* ignore */ }
    return t;
  }
  function sbKeys() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (/^sb-/.test(k)) out.push(k.replace(/^(sb-[a-z0-9]{4})[a-z0-9]*/, "$1…"));
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  /* ---------- OAuth return params: read once, right now, then remove from the address bar ---------- */
  function captureReturn() {
    var ret = { code: "", flowId: "", error: "", errorCode: "", errorDescription: "", where: [] };
    var q = new URLSearchParams(location.search);
    var rawHash = location.hash.charAt(0) === "#" ? location.hash.slice(1) : location.hash;
    var h = new URLSearchParams(rawHash);
    function pick(name) {            // the SDK lets the query win over the hash; do the same
      if (q.has(name)) { ret.where.push("query:" + name); return q.get(name) || ""; }
      if (h.has(name)) { ret.where.push("hash:" + name); return h.get(name) || ""; }
      return "";
    }
    ret.code = pick("code");
    ret.flowId = pick("sb_flow_id");
    ret.error = pick("error");
    ret.errorCode = pick("error_code");
    ret.errorDescription = pick("error_description");
    ret.isReturn = !!(ret.code || ret.error);

    if (enabled && ret.isReturn) {
      var qChanged = false, hChanged = false;
      RETURN_KEYS.forEach(function (k) {
        if (q.has(k)) { q.delete(k); qChanged = true; }
        if (h.has(k)) { h.delete(k); hChanged = true; }
      });
      if (hChanged) h.delete("sb");  // GoTrue marks its own error fragments with "sb"
      if (qChanged || hChanged) {
        try {
          var qs = q.toString(), hs = hChanged ? h.toString() : rawHash;
          history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + (hs ? "#" + hs : ""));
        } catch (e) { /* replaceState blocked: harmless, the values are already captured */ }
      }
    }
    return ret;
  }
  var RET = enabled ? captureReturn() : { isReturn: false, where: [] };
  if (DEBUG) {
    dbg("page load", {
      href: location.origin + location.pathname,
      enabled: enabled,
      returnParams: RET.isReturn ? RET.where : "none found in query or hash",
      codeLength: RET.code.length, flowId: RET.flowId || "none",
      error: RET.error || "none", errorCode: RET.errorCode || "none", errorDescription: RET.errorDescription || "none",
      storageKeys: sbKeys()
    });
  }

  /* ---------- viewer cache (display only; the SDK keeps the real session) ---------- */
  function readCache() {
    if (!enabled) return null;
    try {
      var v = JSON.parse(localStorage.getItem(CACHE_KEY));
      return v && v.id && v.username ? v : null;
    } catch (e) { return null; }
  }
  function writeCache(v) {
    try {
      if (v) localStorage.setItem(CACHE_KEY, JSON.stringify(v)); else localStorage.removeItem(CACHE_KEY);
    } catch (e) { /* storage blocked: header just repaints from the session next time */ }
  }
  function hasStoredSession() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (/^sb-.+-auth-token$/.test(k)) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }
  /* Drop code-verifier keys that can no longer be used (the one for this return trip is already gone,
     older abandoned attempts pile up as sb-…-flow-<hex>-code-verifier). The session key is never touched. */
  function cleanVerifiers() {
    var gone = [];
    try {
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (VERIFIER_KEY.test(k)) { localStorage.removeItem(k); gone.push(k.replace(/^(sb-[a-z0-9]{4})[a-z0-9]*/, "$1…")); }
      }
    } catch (e) { /* ignore */ }
    dbg("cleaned stale verifier keys", { removed: gone.length, keys: gone });
  }

  var A = window.RPS_AUTH = {
    enabled: enabled,
    viewer: readCache(),
    adminLogin: ADMIN_LOGIN,
    debug: DEBUG,
    loginFailed: false,
    loginError: "",
    profileUrl: function (username) { return "u.html?name=" + encodeURIComponent(username); },
    onChange: function (fn) { listeners.push(fn); },
    onLoginResult: function (fn) { resultListeners.push(fn); if (pendingResult) fn(pendingResult); },
    client: client,
    signIn: signIn,
    signOut: signOut,
    boot: boot,
    trace: trace
  };

  function notifyViewer() {
    listeners.forEach(function (fn) { try { fn(A.viewer); } catch (e) { /* one bad listener must not stop the rest */ } });
  }
  function setViewer(v) {
    if (JSON.stringify(v) === JSON.stringify(A.viewer)) return;
    A.viewer = v;
    writeCache(v);
    dbg("viewer changed", v ? { username: v.username, isAdmin: v.isAdmin } : null);
    notifyViewer();
  }
  function loginResult(r) {
    pendingResult = r;
    resultListeners.forEach(function (fn) { try { fn(r); } catch (e) { /* ignore */ } });
  }
  /* A failed return trip is never silent: remembered (so the header does not fake a login), reported to the
     toast listener, and logged to the console even without ?authdebug=1. */
  /* User-facing reasons go through js/i18n.js (loaded first). Console/debug text below stays English on purpose. */
  function tr(key) { return window.RPS_I18N ? window.RPS_I18N.t(key) : key; }

  function failLogin(reason) {
    reason = String(reason || tr("auth.err.unknown"));
    A.loginFailed = true;
    A.loginError = reason;
    try { console.warn("[rps-auth] login didn't complete: " + reason); } catch (e) { /* ignore */ }
    dbg("LOGIN FAILED", { reason: reason });
    loginResult({ ok: false, reason: reason });
    notifyViewer();   // repaint the header even if the viewer did not change
  }
  function reasonOf(err) {
    if (!err) return "";
    if (err.name === "AuthPKCECodeVerifierMissingError") return tr("auth.err.noVerifier");
    var m = err.message || err.error_description || err.code || String(err);
    if (err.status && String(m).indexOf(String(err.status)) < 0) m += " (HTTP " + err.status + ")";
    return m;
  }

  /* Username, name and avatar come from the GitHub identity (set by GitHub, not editable by the visitor);
     user_metadata is only a fallback because the visitor can edit it. */
  function viewerFromUser(u) {
    var gh = (u.identities || []).filter(function (i) { return i.provider === "github"; })[0];
    var d = (gh && gh.identity_data) || u.user_metadata || {};
    var username = d.user_name || d.preferred_username || d.login || "";
    if (!username) return null;
    var cached = A.viewer && A.viewer.id === u.id ? A.viewer : null;
    return {
      id: u.id,
      username: cached ? cached.username : username, // profile username wins (see applyProfile)
      name: d.full_name || d.name || username,
      avatar: d.avatar_url || "",
      isAdmin: username.toLowerCase() === ADMIN_LOGIN
    };
  }

  function applySession(session) {
    var v = session && session.user ? viewerFromUser(session.user) : null;
    dbg("applySession", { hasSession: !!(session && session.user), viewer: v ? v.username : null });
    setViewer(v);
    if (v) setTimeout(function () { applyProfile(v.id); }, 0); // never call the SDK inside its own auth callback
  }

  /* The profile row is the source of truth for the public username (the DB trigger can add a suffix
     if a GitHub login was ever reused), so "My profile" must link to that. */
  function applyProfile(id) {
    client().then(function (sb) {
      return sb.from("profiles").select("username").eq("id", id).maybeSingle();
    }).then(function (res) {
      var row = res && res.data;
      if (row && row.username && A.viewer && A.viewer.id === id && A.viewer.username !== row.username) {
        var v = {};
        for (var k in A.viewer) v[k] = A.viewer[k];
        v.username = row.username;
        setViewer(v);
      }
    }).catch(function () { /* profile table missing or offline: keep the GitHub login name */ });
  }

  /* ---------- SDK ---------- */
  function loadSdk() {
    return new Promise(function (resolve, reject) {
      if (window.supabase && window.supabase.createClient) { resolve(window.supabase); return; }
      dbg("SDK: loading", SDK_URL);
      var s = document.createElement("script");
      s.src = SDK_URL;
      s.integrity = SDK_SRI;
      s.crossOrigin = "anonymous";
      s.async = true;
      s.onload = function () {
        if (window.supabase && window.supabase.createClient) { dbg("SDK: loaded"); resolve(window.supabase); }
        else reject(new Error("supabase-js did not initialise"));
      };
      s.onerror = function () { reject(new Error(tr("auth.err.sdk"))); };
      document.head.appendChild(s);
    });
  }

  function client() {
    if (!enabled) return Promise.resolve(null);
    if (!clientPromise) {
      clientPromise = loadSdk().then(function (lib) {
        var opts = {
          /* detectSessionInUrl is OFF on purpose: the SDK only checks the URL once, at creation, and the code may
             already have been removed by then. boot() exchanges the captured code explicitly instead. */
          auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
        };
        if (DEBUG) {
          opts.auth.debug = function (/* prefix, fn, ...args */) {
            var parts = [].slice.call(arguments).map(function (a) { return typeof a === "string" ? safe(a) : "[" + typeof a + "]"; });
            var line = parts.join(" ").replace(/^GoTrueClient@\S+ \(([\d.]+)\) \S+ /, "");   // keep SDK lines about the OAuth return only
            if (/exchange|pkce|verifier|flow|error|fail|invalid|saveSession|OAuth|provider|redirect|URL/i.test(line)) dbg("sdk " + line);
          };
        }
        var sb = lib.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, opts);
        dbg("SDK: client created", { detectSessionInUrl: false });
        sb.auth.onAuthStateChange(function (event, session) {
          dbg("auth event", { event: event, hasSession: !!session });
          applySession(session);
        });
        return sb;
      });
      clientPromise.catch(function (e) { dbg("SDK: client failed", String(e && e.message || e)); clientPromise = null; }); // allow a retry
    }
    return clientPromise;
  }

  function cleanUrl() {
    var p = new URLSearchParams(location.search);
    RETURN_KEYS.forEach(function (k) { p.delete(k); });
    var q = p.toString();
    return location.origin + location.pathname + (q ? "?" + q : "");
  }

  function signIn() {
    dbg("signIn: start", { redirectTo: cleanUrl(), storageKeysBefore: sbKeys() });
    return client().then(function (sb) {
      if (!sb) throw new Error(tr("auth.err.notOpen"));
      return sb.auth.signInWithOAuth({
        provider: "github",
        options: { scopes: "read:user user:email", redirectTo: cleanUrl() }
      });
    }).then(function (res) {
      if (res && res.error) throw res.error;
      dbg("signIn: redirecting to provider", { host: res && res.data && res.data.url ? res.data.url.split("/")[2] : "?", storageKeysAfter: sbKeys() });
    }, function (err) {
      dbg("signIn: failed", String(err && err.message || err));
      throw err;
    });
  }

  function signOut() {
    return client().then(function (sb) {
      if (!sb) return null;
      return sb.auth.signOut();
    }).then(function (res) {
      if (res && res.error) throw res.error;
      setViewer(null);
    });
  }

  /* ---------- return trip ---------- */
  function finishReturn() {
    if (RET.error) {
      // GitHub/Supabase refused or failed before issuing a code (access_denied, signup disabled, banned user, ...)
      failLogin(RET.errorDescription || RET.error);
      cleanVerifiers();
      return;
    }
    dbg("exchange: starting", { codeLength: RET.code.length, flowId: RET.flowId || "none (legacy verifier key)" });
    client().then(function (sb) {
      // Explicit exchange. The flow id is only present if the SDK's experimental redirect tagging is on.
      return sb.auth.exchangeCodeForSession(RET.code, RET.flowId ? { flowId: RET.flowId } : undefined);
    }).then(function (res) {
      var err = res && res.error;
      var session = res && res.data && res.data.session;
      dbg("exchange: result", { ok: !err && !!session, error: err ? { name: err.name, status: err.status, message: err.message } : null });
      if (err || !session) { failLogin(reasonOf(err) || tr("auth.err.noSession")); return; }
      applySession(session);
      loginResult({ ok: true, viewer: A.viewer });
    }, function (e) {
      dbg("exchange: threw", String(e && e.message || e));
      failLogin(reasonOf(e) || tr("auth.err.unreachable"));
    }).then(function () {
      cleanVerifiers();
      // Reconcile the header with what the SDK really holds, so a failed exchange can never leave a stale cached viewer.
      return client().then(function (sb) { return sb.auth.getSession(); }).then(function (res) {
        dbg("session after return", { hasSession: !!(res && res.data && res.data.session) });
        applySession(res && res.data && res.data.session);
      });
    }).catch(function (e) { dbg("reconcile failed", String(e && e.message || e)); });
  }

  /* Call once per page. Loads the SDK now only if there may be a session to restore or an OAuth
     redirect to finish; otherwise it is loaded lazily on the first Log In click. */
  function boot() {
    if (!enabled || booted) return;
    booted = true;
    dbg("boot", { isReturn: RET.isReturn, storedSession: hasStoredSession(), cachedViewer: !!A.viewer, storageKeys: sbKeys() });
    if (RET.isReturn) { finishReturn(); return; }
    if (hasStoredSession() || A.viewer) {
      client().then(function (sb) { return sb.auth.getSession(); }).then(function (res) {
        if (res && res.error) { try { console.warn("[rps-auth] could not read the session:", res.error.message); } catch (e) { /* ignore */ } }
        applySession(res && res.data && res.data.session);
      }).catch(function (e) {
        /* offline or SDK blocked: keep the cached header, but say so in the console */
        try { console.warn("[rps-auth] could not restore the session:", e && e.message); } catch (x) { /* ignore */ }
        dbg("restore failed", String(e && e.message || e));
      });
    }
  }
})();
