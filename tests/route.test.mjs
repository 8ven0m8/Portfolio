// Route-mode tests for worker/visits/src/index.js: node --test route.test.mjs
// (page-request filters, pass-through of the origin response, bots / prefetch / DNT / status rules, fail-open, and the dedupe with js/v.js)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { makeWorker, resetSaltCache, pageRequest, cleanPath, optedOut, isPrefetch, countableStatus, SITE } from "../worker/visits/src/index.js";

const R = new URL("../", import.meta.url).pathname;
const CHROME = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const HTML = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
const ENV = { SUPABASE_URL: "https://proj.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "SERVICE-ROLE-KEY" };
const URLBASE = "https://" + SITE;

function mk(url, { method = "GET", headers = {}, cf = { country: "NP", city: "Kathmandu" } } = {}) {
  const req = new Request(url.startsWith("http") ? url : URLBASE + url, { method, headers: { accept: HTML, "user-agent": CHROME, "cf-connecting-ip": "198.51.100.7", "accept-language": "en-US", "sec-ch-ua": '"Chromium";v="126"', "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", ...headers } });
  if (cf) Object.defineProperty(req, "cf", { value: cf });
  return req;
}
function rig({ status = 200, failDb = false, delay = null } = {}) {
  resetSaltCache();
  const dbCalls = [], originCalls = [];
  let originResponse;
  const worker = makeWorker({
    origin: async (req) => { originCalls.push(req); originResponse = new Response(status === 304 ? null : "<!doctype html><title>page</title><p>hello</p>", { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "max-age=600", etag: '"abc"' } }); return originResponse; },
    fetch: async (url, init) => {
      dbCalls.push({ url, body: init.body });
      if (delay) await delay;
      if (failDb) throw new Error("db down");
      return new Response(url.endsWith("get_daily_salt") ? JSON.stringify("f".repeat(64)) : null, { status: url.endsWith("get_daily_salt") ? 200 : 201 });
    },
  });
  const pending = [];
  const run = async (req, env = {}) => { const res = await worker.fetch(req, { ...ENV, ...env }, { waitUntil: p => pending.push(p) }); return res; };
  const settle = () => Promise.all(pending.splice(0));
  return { worker, run, settle, dbCalls, originCalls, get originResponse() { return originResponse; } };
}
const rows = c => c.filter(x => x.url.endsWith("/rest/v1/page_views")).map(x => JSON.parse(x.body));

test("pageRequest: only GET navigations to the four page URLs on the site's own host", () => {
  const ok = { "/": ["/", null], "/index.html": ["/", null], "/post.html?id=welcome": ["/post", "welcome"], "/post?id=fluxapply&x=1": ["/post", "fluxapply"], "/u.html?name=bob": ["/u", null], "/privacy.html": ["/privacy", null], "/privacy": ["/privacy", null],
    "/p/welcome/": ["/post", "welcome"], "/p/welcome": ["/post", "welcome"], "/p/agents-for-all/index.html?utm=x": ["/post", "agents-for-all"] };
  for (const [u, [p, id]] of Object.entries(ok)) assert.deepEqual(pageRequest(mk(u)), { path: p, post_id: id }, u);
  assert.ok(pageRequest(mk("https://www." + SITE + "/")), "www host");
  for (const u of ["/admin/", "/admin", "/admin/mod.html", "/admin/index.html", "/admin/config.yml", "/css/reddit.css", "/js/v.js", "/data/posts.json", "/data/i18n/en.json", "/images/photo.webp", "/images/favicon.ico", "/resume.pdf", "/CNAME", "/nope", "/post.html/extra", "/robots.txt", "/p/", "/p/welcome/extra", "/p/a.b/", "/sitemap.xml"])
    assert.equal(pageRequest(mk(u)), null, u);
  assert.deepEqual(pageRequest(mk("/", { method: "HEAD", headers: { accept: "*/*" } })), { path: "/", post_id: null }, "HEAD (stored as a bot)");
  assert.equal(pageRequest(mk("/", { method: "POST" })), null, "POST");
  assert.equal(pageRequest(mk("https://rps-visits.x.workers.dev/")), null, "other host");
  assert.equal(pageRequest(mk("https://evil.example/")), null, "other host");
  assert.equal(pageRequest(mk("/", { headers: { accept: "*/*" } })), null, "curl-style accept");
  assert.equal(pageRequest(mk("/", { headers: { accept: "application/json" } })), null, "json");
  for (const d of ["iframe", "image", "script", "empty", "style"]) assert.equal(pageRequest(mk("/", { headers: { "sec-fetch-dest": d } })), null, d);
  assert.ok(pageRequest(mk("/", { headers: { "sec-fetch-dest": "document" } })));
});

test("filters: prefetch/prerender headers, DNT / Sec-GPC with the env toggle, statuses", () => {
  const H = o => new Headers(o);
  for (const h of [{ "sec-purpose": "prefetch" }, { "sec-purpose": "prefetch;prerender" }, { purpose: "prefetch" }, { "x-purpose": "preview" }, { "x-moz": "prefetch" }]) assert.equal(isPrefetch(H(h)), true, JSON.stringify(h));
  assert.equal(isPrefetch(H({})), false);
  assert.equal(optedOut(H({ dnt: "1" }), {}), false, "default: not honoured"); assert.equal(optedOut(H({ "sec-gpc": "1" }), {}), false, "default: not honoured");
  assert.equal(optedOut(H({ dnt: "1" }), { RESPECT_PRIVACY_SIGNALS: "true" }), true); assert.equal(optedOut(H({ "sec-gpc": "1" }), { RESPECT_PRIVACY_SIGNALS: "TRUE" }), true);
  assert.equal(optedOut(H({ dnt: "0" }), {}), false); assert.equal(optedOut(H({}), {}), false);
  assert.equal(optedOut(H({ dnt: "0" }), { RESPECT_PRIVACY_SIGNALS: "true" }), false);
  assert.equal(optedOut(H({ dnt: "1", "sec-gpc": "1" }), { RESPECT_PRIVACY_SIGNALS: "false" }), false, "toggle off");
  assert.equal(optedOut(H({ dnt: "1" }), { RESPECT_PRIVACY_SIGNALS: "FALSE" }), false);
  assert.deepEqual([200, 304, 301, 302, 404, 403, 500, 206].map(countableStatus), [true, true, false, false, false, false, false, false]);
});

test("route: a real page view is recorded (country from cf, referrer domain from Referer, post id) and the response goes through untouched", async () => {
  const t = rig();
  const req = mk("/post.html?id=welcome&utm=x", { headers: { referer: "https://www.linkedin.com/feed/update/123?x=secret" } });
  const res = await t.run(req); await t.settle();
  assert.equal(t.originCalls.length, 1); assert.equal(t.originCalls[0], req, "the origin gets the very same request object, unchanged");
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "<!doctype html><title>page</title><p>hello</p>", "body is the origin's, byte for byte");
  assert.equal(res.headers.get("cache-control"), "max-age=600"); assert.equal(res.headers.get("etag"), '"abc"'); assert.equal(res.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(res.headers.get("server-timing"), "v", "the only addition: the 'already counted' marker for js/v.js");
  const [row] = rows(t.dbCalls); assert.equal(rows(t.dbCalls).length, 1);
  assert.deepEqual(Object.keys(row).sort(), ["bot_reason", "country", "device", "kind", "path", "post_id", "referrer_domain", "visitor_hash"]);
  assert.deepEqual({ ...row, visitor_hash: "…" }, { path: "/post", post_id: "welcome", referrer_domain: "linkedin.com", device: "desktop", country: "NP", kind: "human", bot_reason: null, visitor_hash: "…" });
  const all = JSON.stringify(t.dbCalls);
  for (const leak of ["198.51.100.7", "Mozilla", "X11", "Linux", "Chrome", "secret", "Kathmandu", "utm"]) assert.ok(!all.includes(leak), "leaked " + leak);
});

test("route: own-site referrer is 'direct'; no Referer is 'direct'; a 304 revalidation counts", async () => {
  for (const [ref, want, status] of [["https://pranjalsapkota.com.np/post.html?id=x", "direct", 200], [undefined, "direct", 200], ["https://google.com/", "google.com", 304]]) {
    const t = rig({ status }); await t.run(mk("/", { headers: ref ? { referer: ref } : {} })); await t.settle();
    assert.equal(rows(t.dbCalls)[0].referrer_domain, want);
  }
});

test("route: everything that is not a page view is passed through as the very same origin response, with no database call", async () => {
  for (const u of ["/admin/", "/admin/mod.html", "/admin/config.yml", "/css/mod.css", "/js/v.js", "/data/posts.json", "/images/photo.webp", "/resume.pdf", "/CNAME", "/nope"]) {
    const t = rig(); const res = await t.run(mk(u, { headers: { accept: u.endsWith("json") ? "application/json" : "*/*", "sec-fetch-dest": "empty" } })); await t.settle();
    assert.equal(res, t.originResponse, u + ": identical response object"); assert.equal(t.dbCalls.length, 0, u); assert.equal(res.headers.get("server-timing"), null, u);
  }
  const t = rig(); await t.run(mk("/", { method: "HEAD" })); await t.settle();
  assert.deepEqual(rows(t.dbCalls).map(r => [r.kind, r.bot_reason]), [["bot", "headers"]], "HEAD is stored as a bot");
  // /admin as an HTML navigation is still excluded
  const a = rig(); const r2 = await a.run(mk("/admin/")); await a.settle(); assert.equal(r2, a.originResponse); assert.equal(a.dbCalls.length, 0);
});

test("route: prefetch / prerender and requests with no IP are not recorded; bots are recorded as bots", async () => {
  for (const [name, h] of [["Sec-Purpose prefetch", { "sec-purpose": "prefetch" }], ["Purpose prefetch", { purpose: "prefetch" }], ["X-Moz", { "x-moz": "prefetch" }], ["no ip", { "cf-connecting-ip": "" }]]) {
    const t = rig(); const res = await t.run(mk("/", { headers: h })); await t.settle();
    assert.equal(res.status, 200, name); assert.equal(await res.text(), "<!doctype html><title>page</title><p>hello</p>", name); assert.equal(t.dbCalls.length, 0, name + ": no database call");
  }
  const cases = [
    ["ua", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }, { country: "US" }],
    ["ua", { "user-agent": "" }, { country: "US" }],
    ["verified_bot", {}, { country: "US", botManagement: { verifiedBot: true } }],
    ["headers", {}, { country: "US", botManagement: { score: 5 } }],
    ["datacenter", {}, { country: "DE", asn: 24940, asOrganization: "Hetzner Online GmbH" }],
  ];
  for (const [reason, h, cf] of cases) {
    const t = rig(); await t.run(mk("/", { headers: h, cf })); await t.settle();
    const [row] = rows(t.dbCalls);
    assert.deepEqual([row.kind, row.bot_reason], ["bot", reason]);
    const all = JSON.stringify(t.dbCalls); assert.ok(!all.includes("24940") && !all.includes("Hetzner"), "the network is not stored");
  }
});

test("route: DNT / Sec-GPC visitors ARE counted by default (RESPECT_PRIVACY_SIGNALS=false); \"true\" switches the opt-out on", async () => {
  for (const h of [{ dnt: "1" }, { "sec-gpc": "1" }, { dnt: "1", "sec-gpc": "1" }]) {
    const a = rig(); await a.run(mk("/", { headers: h })); await a.settle(); assert.equal(rows(a.dbCalls).length, 1, "default: counted " + JSON.stringify(h));
    const b = rig(); await b.run(mk("/", { headers: h }), { RESPECT_PRIVACY_SIGNALS: "true" }); await b.settle(); assert.equal(b.dbCalls.length, 0, "true");
    const c = rig(); await c.run(mk("/", { headers: h }), { RESPECT_PRIVACY_SIGNALS: "false" }); await c.settle(); assert.equal(rows(c.dbCalls).length, 1, "false");
  }
  const d = rig(); await d.run(mk("/", { headers: { dnt: "0" } })); await d.settle(); assert.equal(rows(d.dbCalls).length, 1, "DNT: 0 is not an opt-out");
});

test("route: only successful responses are recorded and failing ones are returned as is", async () => {
  for (const [status, count] of [[200, 1], [304, 1], [301, 0], [302, 0], [404, 0], [403, 0], [500, 0]]) {
    const t = rig({ status }); const res = await t.run(mk("/")); await t.settle();
    assert.equal(res.status, status); assert.equal(rows(t.dbCalls).length, count, "status " + status);
    if (count === 0) assert.equal(res, t.originResponse, "non-success: the identical response object");
  }
});

test("route: fail-open. A broken database never changes the page, its status or its speed", async () => {
  const logs = []; const orig = [console.error, console.log, console.warn]; console.error = console.log = console.warn = (...a) => logs.push(a.join(" "));
  try {
    const t = rig({ failDb: true }); const res = await t.run(mk("/")); await t.settle();
    assert.equal(res.status, 200); assert.equal(await res.text(), "<!doctype html><title>page</title><p>hello</p>");
    // answered while the database call is still pending
    let release; const gate = new Promise(r => { release = r; }); const s = rig({ delay: gate });
    const early = await s.run(mk("/")); assert.equal(early.status, 200); assert.ok(s.dbCalls.length <= 1); release(); await s.settle(); assert.equal(rows(s.dbCalls).length, 1);
    // an origin that throws is not hidden by the Worker
    resetSaltCache(); const w = makeWorker({ origin: async () => { throw new Error("origin down"); }, fetch: async () => new Response(null) });
    await assert.rejects(w.fetch(mk("/"), ENV, { waitUntil() { } }), /origin down/);
  } finally { [console.error, console.log, console.warn] = orig; }
  assert.equal(logs.length, 0, "nothing is logged");
});

test("route: the workers.dev address (no site behind it) answers 404 for pages, and /v still takes the fallback beacon", async () => {
  const t = rig(); const res = await t.run(mk("https://rps-visits.x.workers.dev/")); assert.equal(res.status, 404); assert.equal(t.originCalls.length, 0); assert.equal(t.dbCalls.length, 0);
  const b = new Request("https://rps-visits.x.workers.dev/v", { method: "POST", body: '{"path":"/","referrer":""}', headers: { origin: "https://" + SITE, "user-agent": CHROME, "cf-connecting-ip": "198.51.100.7" } });
  Object.defineProperty(b, "cf", { value: { country: "DE" } });
  const r2 = await t.run(b); await t.settle(); assert.equal(r2.status, 204); assert.equal(rows(t.dbCalls)[0].country, "DE");
  const dnt = rig(); const b2 = new Request("https://rps-visits.x.workers.dev/v", { method: "POST", body: '{"path":"/"}', headers: { origin: "https://" + SITE, "user-agent": CHROME, "cf-connecting-ip": "198.51.100.7", dnt: "1" } });
  await dnt.run(b2); await dnt.settle(); assert.equal(rows(dnt.dbCalls).length, 1, "the beacon counts a DNT visitor by default");
  const dnt2 = rig(); await dnt2.run(new Request("https://rps-visits.x.workers.dev/v", { method: "POST", body: '{"path":"/"}', headers: { origin: "https://" + SITE, "user-agent": CHROME, "cf-connecting-ip": "198.51.100.7", dnt: "1" } }), { RESPECT_PRIVACY_SIGNALS: "true" }); await dnt2.settle(); assert.equal(dnt2.dbCalls.length, 0, "...and honours it once RESPECT_PRIVACY_SIGNALS is true");
});

// ---------- dedupe: js/v.js against the route's marker ----------
function runV({ serverTiming, dnt, gpc, respect, host = "pranjalsapkota.com.np", pathname = "/post.html", search = "?id=welcome&q=1", referrer = "https://www.google.com/search?q=x", visit = "https://rps-visits.example.workers.dev/v", beacon = true, entries } = {}) {
  const sent = [], fetched = []; let loadCb = null;
  const w = {
    RPS_CONFIG: { VISIT_URL: visit, RESPECT_PRIVACY_SIGNALS: respect }, doNotTrack: dnt ? "1" : null,
    addEventListener: (ev, cb) => { if (ev === "load") loadCb = cb; }, fetch: (u, o) => { fetched.push([u, o]); return Promise.resolve(); },
  };
  const navigator = { doNotTrack: dnt ? "1" : null, globalPrivacyControl: !!gpc, sendBeacon: beacon ? (u, b) => { sent.push([u, b]); return true; } : undefined };
  const performance = { getEntriesByType: () => entries !== undefined ? entries : [{ serverTiming: serverTiming ? [{ name: "v" }] : [] }] };
  const document = { readyState: "complete", referrer, prerendering: false, addEventListener() { } };
  const ctx = vm.createContext({ window: w, navigator, performance, document, location: { hostname: host, protocol: "https:", pathname, search }, URL, setTimeout: (f) => f(), fetch: w.fetch, JSON, String, Promise });
  vm.runInContext(fs.readFileSync(R + "js/v.js", "utf8"), ctx);
  if (loadCb) loadCb();
  return { sent, fetched };
}
test("dedupe: js/v.js sends exactly one {path, referrer} message when the page was NOT counted by the route", () => {
  const { sent } = runV(); assert.equal(sent.length, 1);
  assert.equal(sent[0][0], "https://rps-visits.example.workers.dev/v");
  assert.deepEqual(JSON.parse(sent[0][1]), { path: "/post.html?id=welcome", referrer: "www.google.com" });
  assert.deepEqual(Object.keys(JSON.parse(sent[0][1])), ["path", "referrer"]);
});
test("dedupe: js/v.js does nothing when the response carried Server-Timing: v (counted on the server)", () => {
  const { sent, fetched } = runV({ serverTiming: true }); assert.equal(sent.length, 0); assert.equal(fetched.length, 0);
  const r = runV({ serverTiming: true, beacon: false }); assert.equal(r.fetched.length, 0, "also no fetch fallback");
});
test("v.js: DNT / GPC visitors are counted by default and skipped only with RESPECT_PRIVACY_SIGNALS; silent on /admin, localhost, loopback, empty VISIT_URL; falls back to fetch keepalive without sendBeacon; survives a missing Performance API", () => {
  for (const [name, o] of [["dnt + respect", { dnt: true, respect: true }], ["gpc + respect", { gpc: true, respect: "true" }], ["admin", { pathname: "/admin/mod.html", search: "" }], ["admin root", { pathname: "/admin/", search: "" }], ["localhost", { host: "localhost" }], ["127.0.0.1", { host: "127.0.0.1" }], ["sub.localhost", { host: "x.localhost" }], ["no visit url", { visit: "" }], ["placeholder", { visit: "https://YOUR-worker.example/v" }]]) {
    const r = runV(o); assert.equal(r.sent.length + r.fetched.length, 0, name);
  }
  assert.equal(runV({ dnt: true }).sent.length, 1, "DNT counted by default"); assert.equal(runV({ gpc: true }).sent.length, 1, "GPC counted by default"); assert.equal(runV({ dnt: true, respect: false }).sent.length, 1);
  const f = runV({ beacon: false }); assert.equal(f.fetched.length, 1); assert.equal(f.fetched[0][1].keepalive, true); assert.equal(f.fetched[0][1].credentials, "omit");
  const n = runV({ entries: null }); assert.equal(n.sent.length, 1, "no navigation entry: still sends once");
});
test("v.js: own-site referrer becomes empty; no storage or cookie API is touched", () => {
  assert.equal(JSON.parse(runV({ referrer: "https://pranjalsapkota.com.np/post.html?id=x" }).sent[0][1]).referrer, "");
  const src = fs.readFileSync(R + "js/v.js", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.ok(!/localStorage|sessionStorage|document\.cookie|indexedDB/.test(src));
});

test("v.js fallback: a /p/<slug>/ page reports the same post_id as post.html?id=<slug>", () => {
  for (const pathname of ["/p/welcome/", "/p/welcome"]) {
    const { sent } = runV({ pathname, search: "?utm=1" });
    const body = JSON.parse(sent[0][1]);
    assert.equal(body.path, "/post.html?id=welcome", pathname);
    assert.deepEqual(cleanPath(body.path), cleanPath(pathname), pathname);
  }
});
