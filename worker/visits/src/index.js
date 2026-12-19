// r/PranjalSapkota: anonymous visit counter, as a Cloudflare Worker ("rps-visits"). Needs supabase/step5.sql.
//
// TWO WAYS IN, one Worker, one way of counting:
//
//  1. PRIMARY, "route mode": the Worker sits on the route pranjalsapkota.com.np/* (the domain's DNS is on Cloudflare, orange cloud, origin =
//     GitHub Pages). It sees every page request at the edge, passes it to the origin UNCHANGED and, after the response is already on its way
//     (ctx.waitUntil), records the visit for real page loads only. No JavaScript in the browser is involved, so content blockers cannot stop
//     it and visitors with JavaScript off are counted too. The only change to a page response is one extra header, `Server-Timing: v`, which
//     tells js/v.js "already counted on the server", so nothing is ever counted twice. The body is streamed through untouched.
//
//  2. FALLBACK, "beacon mode": POST /v {path, referrer} from js/v.js while the site is NOT behind the route (the workers.dev address).
//
// Kept per visit: day, path (no query string, except post.html?id=<id> -> post_id), referrer DOMAIN only, device class, country code and visitor_hash.
// NOT kept: the IP address, the user-agent, anything from a cookie.
//   visitor_hash = sha256(daily_salt + ip + user_agent + site)
// The salt is random, changes every UTC day and yesterday's is deleted (get_daily_salt() in step5.sql), so a hash cannot be reversed or linked from
// one day to the next. This is the method Plausible Analytics documents: https://plausible.io/data-policy#how-we-count-unique-users-without-cookies
// The country comes from Cloudflare (request.cf.country, derived from the IP at the network edge); the IP itself comes from cf-connecting-ip.
// Both live only in this function's memory for the one calculation.
//
// Not counted: HEAD / non-GET, anything but the four page URLs (/, /post, /u, /privacy), /admin/*, assets, JSON, images, prefetch and prerender
// requests, bots (user-agent patterns, plus Cloudflare Bot Management when the plan has it), non-successful responses (only 200, and 304 = the
// browser re-checking a page it already has, are counted). Requests with DNT: 1 or Sec-GPC: 1 ARE counted (the owner's decision) unless RESPECT_PRIVACY_SIGNALS is "true".
// It fails open: if anything in the counting path breaks, the visitor still gets the page, at the same speed.
//
// Settings (wrangler.toml [vars], no secrets): SUPABASE_URL, ALLOWED_ORIGIN, ALLOW_LOCALHOST, RESPECT_PRIVACY_SIGNALS.
// The only secret is SUPABASE_SERVICE_ROLE_KEY: `wrangler secret put SUPABASE_SERVICE_ROLE_KEY` (never in the repo).

export const SITE = "pranjalsapkota.com.np";
const LOCAL_ORIGIN = "http://localhost:8000";
const PAGES = new Set(["/", "/post", "/u", "/privacy"]);          // the only URLs that are page views

// ---------- pure helpers (unit-tested in tests/worker.test.mjs) ----------

/** Crawlers, previewers and headless browsers are not visitors. An empty user-agent is treated the same way. */
export function isBot(ua) {
  return !ua || /bot|crawl|spider|slurp|headless|lighthouse|prerender|phantom|facebookexternalhit|preview|monitor|python-requests|curl\/|wget\/|http-client/i.test(ua);
}

/** Cloudflare Bot Management (Business/Enterprise plans only; absent on the free plan, where the user-agent check above is all there is). */
export function cfSaysBot(cf) {
  const m = cf && cf.botManagement;
  if (!m) return false;
  return m.verifiedBot === true || (typeof m.score === "number" && m.score < 30);
}

/** Coarse device class from the user-agent. The user-agent itself is never stored. */
export function deviceOf(ua) {
  if (/ipad|tablet|playbook|silk|kindle|android(?!.*mobile)/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|windows phone|blackberry|opera mini/i.test(ua)) return "mobile";
  return "desktop";
}

/** "/post.html?id=welcome" -> {path:"/post", post_id:"welcome"}; everything else loses its query string and ".html". null = do not count. */
export function cleanPath(raw, origin = "https://" + SITE) {
  if (typeof raw !== "string" || raw.length > 300) return null;
  let u;
  try { u = new URL(raw, origin); } catch { return null; }
  if (u.origin !== origin) return null;                                   // a full URL for another host
  let p = u.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
  if (p === "") p = "/";
  if (!/^\/[A-Za-z0-9._~/-]{0,100}$/.test(p)) return null;                // also rejects anything with ':' or an odd encoding
  if (p === "/admin" || p.startsWith("/admin/")) return null;             // the admin area is never counted
  let post_id = null;
  if (p === "/post") {
    const id = u.searchParams.get("id") || "";
    if (/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)) post_id = id;
  }
  return { path: p, post_id };
}

/** Referrer URL (or bare host) -> its domain only, or "direct". No path, query, port, IP address or own site. */
export function referrerDomain(raw) {
  if (typeof raw !== "string" || !raw || raw.length > 500) return "direct";
  let host = "";
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : "https://" + raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "direct";   // android-app://, about:blank, ...
    host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  } catch { return "direct"; }
  if (!host || host.length > 100 || !/^[a-z0-9.-]+$/.test(host) || /^[0-9.]+$/.test(host)) return "direct";   // empty, odd, or an IP address
  if (host === SITE || host.endsWith("." + SITE) || host === "localhost") return "direct";                       // our own pages are not a referrer
  return host;
}

/** Two-letter country from Cloudflare (request.cf.country, else the cf-ipcountry header), or null. Cloudflare uses XX = unknown, T1 = Tor. */
export function countryOf(request) {
  const c = String((request.cf && request.cf.country) || request.headers.get("cf-ipcountry") || "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== "XX" && c !== "T1" ? c : null;
}

/** The client address as Cloudflare reports it (never logged, never stored). */
export function clientIp(h) {
  return (h.get("cf-connecting-ip") || (h.get("x-forwarded-for") || "").split(",")[0] || "").trim();
}

/** sha256(salt + ip + user_agent + site) as lowercase hex. The inputs are joined with a separator so they cannot run together. */
export async function visitorHash(salt, ip, ua) {
  const data = new TextEncoder().encode([salt, ip, ua, SITE].join("\n"));
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** DNT: 1 or Sec-GPC: 1 on the request. Honoured ONLY when RESPECT_PRIVACY_SIGNALS is "true" (the owner's choice: the default is "false",
 *  so those visitors are counted like everyone else, still anonymously). Flip the variable to "true" to start honouring them. */
export function optedOut(headers, env) {
  if (String(env.RESPECT_PRIVACY_SIGNALS == null ? "false" : env.RESPECT_PRIVACY_SIGNALS).toLowerCase() !== "true") return false;
  return headers.get("dnt") === "1" || headers.get("sec-gpc") === "1";
}

/** True for a prefetch / prerender / preview request (the browser guessing, not a person looking at the page). */
export function isPrefetch(h) {
  return /prefetch|prerender|preview/i.test((h.get("sec-purpose") || "") + " " + (h.get("purpose") || "") + " " + (h.get("x-purpose") || "")) || /prefetch/i.test(h.get("x-moz") || "");
}

/** Is this request for one of the site's own page URLs (GET, HTML, a real navigation)? Returns the cleaned page or null. Looks at the request only. */
export function pageRequest(request, hosts = [SITE, "www." + SITE]) {
  if (request.method !== "GET") return null;                                          // HEAD, POST, ... are not page views
  const url = new URL(request.url);
  if (!hosts.includes(url.hostname)) return null;
  const page = cleanPath(url.pathname + url.search, url.origin);
  if (!page || !PAGES.has(page.path)) return null;                                    // assets, json, images, /admin/*, unknown URLs
  if (!/text\/html|application\/xhtml/i.test(request.headers.get("accept") || "")) return null;
  const dest = request.headers.get("sec-fetch-dest");
  if (dest && dest !== "document") return null;                                       // iframes, fetch(), images asking for a page
  return page;
}

/** Only successful page responses count: 200, and 304 (a browser re-checking a page it already has is still a person visiting). */
export function countableStatus(status) { return status === 200 || status === 304; }

// ---------- the Worker ----------

// Today's salt is kept in memory for the rest of the UTC day, so most visits need one database call, not two.
const saltCache = { day: "", salt: "" };

export function makeWorker(deps = {}) {
  const f = deps.fetch || ((...a) => fetch(...a));
  const origin = deps.origin || ((req) => fetch(req));           // "the rest of the world": GitHub Pages behind the route
  return {
    async fetch(request, env, ctx) {
      let url;
      try { url = new URL(request.url); } catch { return origin(request); }
      if (url.pathname.replace(/\/+$/, "") === "/v" && (request.method === "POST" || request.method === "OPTIONS")) return beacon(request, env, ctx);

      // ---- route mode: everything below must never be able to break or slow the site ----
      let page = null;
      try { page = pageRequest(request); } catch { /* treated as "not a page" */ }
      if (!page) {
        if (!hostOk(url.hostname)) return new Response(null, { status: 404 });     // the workers.dev address has no site behind it
        return origin(request);                                                     // assets, /admin/*, json ...: passed through as is
      }
      const response = await origin(request);
      if (!countableStatus(response.status)) return response;
      try {
        const h = request.headers, ua = h.get("user-agent") || "", ip = clientIp(h);
        if (!optedOut(h, env) && !isPrefetch(h) && !isBot(ua) && !cfSaysBot(request.cf) && ip) {
          const work = save(env, page, referrerDomain(h.get("referer")), deviceOf(ua), countryOf(request), ip, ua).catch(() => { /* never surfaces */ });
          if (ctx && ctx.waitUntil) ctx.waitUntil(work);
        }
      } catch { /* swallow */ }
      try {
        // The one change to the response: a header that tells js/v.js the visit was already counted here. The body is not touched.
        const out = new Response(response.body, response);
        out.headers.append("Server-Timing", "v");
        return out;
      } catch { return response; }
    },
  };

  function hostOk(h) { return h === SITE || h === "www." + SITE; }

  // ---- beacon mode (fallback) ----
  async function beacon(request, env, ctx) {
    const allowedOrigin = env.ALLOWED_ORIGIN || "https://" + SITE;
    const allowed = (o) => o === allowedOrigin || (env.ALLOW_LOCALHOST === "1" && o === LOCAL_ORIGIN);
    const from = request.headers.get("origin") || "";
    const cors = allowed(from) ? { "Access-Control-Allow-Origin": from, "Access-Control-Allow-Credentials": "true", "Vary": "Origin" } : { "Vary": "Origin" };
    const done = (extra = {}) => new Response(null, { status: 204, headers: { ...cors, ...extra } });
    if (request.method === "OPTIONS") return done({ "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400" });
    try {
      if (!allowed(from)) return done();                                 // other sites, curl: nothing is recorded
      const ua = request.headers.get("user-agent") || "";
      const ip = clientIp(request.headers);
      if (isBot(ua) || !ip || optedOut(request.headers, env) || cfSaysBot(request.cf)) return done();
      const text = await request.text();
      if (text.length > 2000) return done();
      const body = JSON.parse(text);
      const page = cleanPath(body && body.path, allowedOrigin);
      if (!page) return done();
      // Everything that follows runs after the answer has gone out, so the page never waits for the database.
      const work = save(env, page, referrerDomain(body.referrer), deviceOf(ua), countryOf(request), ip, ua).catch(() => { /* never surfaces */ });
      if (ctx && ctx.waitUntil) ctx.waitUntil(work); else await work;
    } catch { /* swallow: a failed count must never reach the visitor; nothing request-specific is logged */ }
    return done();
  }

  async function save(env, page, referrer_domain, device, country, ip, ua) {
    // Legacy service_role keys are JWTs (apikey + Authorization). New sb_secret_... keys are not JWTs: they go in apikey only.
    const key = String(env.SUPABASE_SERVICE_ROLE_KEY || ""), hdr = { apikey: key, "content-type": "application/json" };
    if (key.startsWith("eyJ")) hdr.authorization = "Bearer " + key;
    const day = new Date().toISOString().slice(0, 10);
    let salt = saltCache.day === day ? saltCache.salt : "";
    if (!salt) {
      const r = await f(env.SUPABASE_URL + "/rest/v1/rpc/get_daily_salt", { method: "POST", headers: hdr, body: "{}" });
      const s = r.ok ? await r.json() : null;
      if (typeof s !== "string" || s.length < 32) return;
      saltCache.day = day; saltCache.salt = salt = s;
    }
    // The only things that reach the database. `ip` and `ua` stop mattering after this object is built.
    const row = { path: page.path, post_id: page.post_id, referrer_domain, device, country, visitor_hash: await visitorHash(salt, ip, ua) };
    await f(env.SUPABASE_URL + "/rest/v1/page_views", { method: "POST", headers: { ...hdr, prefer: "return=minimal" }, body: JSON.stringify(row) });
  }
}

export function resetSaltCache() { saltCache.day = ""; saltCache.salt = ""; }

export default makeWorker();
