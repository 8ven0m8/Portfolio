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
 *   signIn(), signOut(), boot(), profileUrl(username)
 *
 * isAdmin is display-only (it just shows the owner's avatar and an "Admin" link). Real edit rights stay with
 * GitHub repo permissions through Decap CMS, and data access is enforced by Row Level Security in Supabase.
 */
(function () {
  "use strict";

  var CFG = window.RPS_CONFIG || {};
  var ADMIN_LOGIN = "8ven0m8";
  var CACHE_KEY = "rps:viewer";
  var SDK_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js";
  var SDK_SRI = "sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7";

  var enabled = typeof CFG.SUPABASE_URL === "string" && typeof CFG.SUPABASE_ANON_KEY === "string" &&
    /^https:\/\/\S+$/.test(CFG.SUPABASE_URL) && CFG.SUPABASE_ANON_KEY.length > 0 &&
    !/YOUR[-_]/i.test(CFG.SUPABASE_URL + CFG.SUPABASE_ANON_KEY);

  var listeners = [];
  var clientPromise = null;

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

  var A = window.RPS_AUTH = {
    enabled: enabled,
    viewer: readCache(),
    adminLogin: ADMIN_LOGIN,
    profileUrl: function (username) { return "u.html?name=" + encodeURIComponent(username); },
    onChange: function (fn) { listeners.push(fn); },
    client: client,
    signIn: signIn,
    signOut: signOut,
    boot: boot
  };

  function setViewer(v) {
    if (JSON.stringify(v) === JSON.stringify(A.viewer)) return;
    A.viewer = v;
    writeCache(v);
    listeners.forEach(function (fn) { try { fn(v); } catch (e) { /* one bad listener must not stop the rest */ } });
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
      var s = document.createElement("script");
      s.src = SDK_URL;
      s.integrity = SDK_SRI;
      s.crossOrigin = "anonymous";
      s.async = true;
      s.onload = function () {
        if (window.supabase && window.supabase.createClient) resolve(window.supabase);
        else reject(new Error("supabase-js did not initialise"));
      };
      s.onerror = function () { reject(new Error("Could not load supabase-js")); };
      document.head.appendChild(s);
    });
  }

  function client() {
    if (!enabled) return Promise.resolve(null);
    if (!clientPromise) {
      clientPromise = loadSdk().then(function (lib) {
        var sb = lib.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
          auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
        sb.auth.onAuthStateChange(function (event, session) { applySession(session); });
        return sb;
      });
      clientPromise.catch(function () { clientPromise = null; }); // allow a retry after a network failure
    }
    return clientPromise;
  }

  function cleanUrl() {
    var p = new URLSearchParams(location.search);
    ["code", "error", "error_code", "error_description"].forEach(function (k) { p.delete(k); });
    var q = p.toString();
    return location.origin + location.pathname + (q ? "?" + q : "");
  }

  function signIn() {
    return client().then(function (sb) {
      if (!sb) throw new Error("Accounts are not open yet.");
      return sb.auth.signInWithOAuth({
        provider: "github",
        options: { scopes: "read:user user:email", redirectTo: cleanUrl() }
      });
    }).then(function (res) {
      if (res && res.error) throw res.error;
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

  /* Call once per page. Loads the SDK now only if there may be a session to restore or an OAuth
     redirect to finish; otherwise it is loaded lazily on the first Log In click. */
  function boot() {
    if (!enabled) return;
    var p = new URLSearchParams(location.search);
    var back = p.has("code") || p.has("error");
    if (back || hasStoredSession() || A.viewer) {
      client().then(function (sb) { return sb.auth.getSession(); }).then(function (res) {
        applySession(res && res.data && res.data.session);
        if (back && window.history && history.replaceState) history.replaceState(null, "", cleanUrl() + location.hash);
      }).catch(function () { /* offline: keep the cached header */ });
    }
    if (p.has("error") && (p.get("error_description") || p.get("error"))) {
      A.loginError = p.get("error_description") || p.get("error");
    }
  }
})();
