/* r/PranjalSapkota: anonymous visit counter, client side FALLBACK (pairs with worker/visits and supabase/step5.sql).
 *
 * The primary way of counting is on the server: the Cloudflare Worker route sees each page request and needs no JavaScript at all. This
 * script only counts while the site is NOT behind that route, and stays silent when the page response carries "Server-Timing: v".
 *
 * Sends ONE small message per page view: {"path": "/post.html?id=welcome", "referrer": "google.com"}. Nothing else leaves the browser (the
 * server side sees the IP and user-agent that every web request carries, turns them into a daily-rotating hash and throws them away).
 * No cookies, no localStorage / sessionStorage, no visitor ID. Fire and forget: it never blocks the page and never throws.
 *
 * It stays silent when:
 *   - the browser sends Do Not Track / Global Privacy Control AND RESPECT_PRIVACY_SIGNALS is turned on,
 *   - the page is under /admin/ (the moderator's own tools),
 *   - the site is opened from localhost / a loopback address / a file (development),
 *   - RPS_CONFIG.VISIT_URL in js/supabase-config.js is empty (the Worker is not deployed yet).
 * If a content blocker stops the request, nothing happens: no retry, no message. (File and setting names are plain on purpose, so ordinary
 * filter lists have no reason to match them. Strict blockers may still block any third-party request; that is accepted.)
 */
(function () {
  "use strict";
  try {
    if (window.__rpsV) return;                             // one message per page view even if the script is included twice
    window.__rpsV = true;

    var nav = navigator, loc = location, cfg = window.RPS_CONFIG || {};

    // Do Not Track / Global Privacy Control: only honoured when the owner switches RESPECT_PRIVACY_SIGNALS on (default: off, they are counted)
    var respect = cfg.RESPECT_PRIVACY_SIGNALS === true || cfg.RESPECT_PRIVACY_SIGNALS === "true";
    if (respect && (nav.doNotTrack === "1" || window.doNotTrack === "1" || nav.msDoNotTrack === "1" || nav.globalPrivacyControl === true)) return;

    // development and the admin area are not visitors
    var host = String(loc.hostname || "").toLowerCase();
    if (loc.protocol !== "https:" && loc.protocol !== "http:") return;
    if (host === "" || host === "localhost" || /\.localhost$/.test(host) || /^127\./.test(host) || host === "[::1]" || host === "::1" || host === "0.0.0.0") return;
    if (/(^|\/)admin(\/|$)/.test(loc.pathname)) return;

    // where it goes: the Worker address from the config (empty = switched off)
    var dest = typeof cfg.VISIT_URL === "string" ? cfg.VISIT_URL.trim() : "";
    if (!/^https?:\/\/\S+$/.test(dest) || /YOUR[-_]/i.test(dest)) return;

    // what is sent: the path (a query string only for post.html?id=...) and the referrer's host name, nothing else
    function note() {
      var path = loc.pathname || "/";
      if (/\/post(\.html)?$/.test(path)) {
        var m = /[?&]id=([A-Za-z0-9_-]{1,64})(?:&|$)/.exec(loc.search || "");
        if (m) path += "?id=" + m[1];
      }
      var p = /^\/p\/([A-Za-z0-9_-]{1,64})\/?$/.exec(path);
      if (p) path = "/post.html?id=" + p[1];
      var ref = "";
      try {
        if (document.referrer) {
          var r = new URL(document.referrer);
          if (r.hostname && r.hostname !== loc.hostname) ref = r.hostname;       // our own pages are not a referrer
        }
      } catch (e) { /* unparsable referrer = direct */ }
      return JSON.stringify({ path: path, referrer: ref });
    }

    // When the site is served through the Cloudflare route (worker/visits), the server has already counted this page view and says so in
    // a "Server-Timing: v" response header, which the browser shows on this page's navigation entry. Then this script does nothing, so a
    // visit is never counted twice. It is the FALLBACK for the time before the route exists (or if the route is ever removed).
    function alreadyCounted() {
      try {
        var nav0 = performance.getEntriesByType("navigation")[0], st = nav0 && nav0.serverTiming || [];
        for (var i = 0; i < st.length; i++) if (st[i].name === "v") return true;
      } catch (e) { /* no Performance API: assume not counted */ }
      return false;
    }

    function send() {
      try {
        if (alreadyCounted()) return;
        var body = note();                                 // text/plain, so the browser sends it without a CORS preflight
        if (nav.sendBeacon && nav.sendBeacon(dest, body)) return;
        if (window.fetch) fetch(dest, { method: "POST", body: body, keepalive: true, mode: "cors", credentials: "omit", headers: { "Content-Type": "text/plain;charset=UTF-8" } }).catch(function () { });
      } catch (e) { /* never break the page */ }
    }

    // after the page has loaded (and, for a prerendered page, after it is actually shown), off the critical path
    function later() { setTimeout(send, 0); }
    function whenLoaded() { if (document.readyState === "complete") later(); else window.addEventListener("load", later, { once: true }); }
    if (document.prerendering) document.addEventListener("prerenderingchange", whenLoaded, { once: true }); else whenLoaded();
  } catch (e) { /* this must never be able to break a page */ }
})();
