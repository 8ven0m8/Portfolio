// Unit tests for worker/visits/src/index.js (Cloudflare Worker): node --test worker.test.mjs   (Node 22+; the same file runs on Cloudflare)
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { isBot, deviceOf, cleanPath, referrerDomain, countryOf, clientIp, visitorHash, makeWorker, resetSaltCache, SITE } from "../worker/visits/src/index.js";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const PIXEL = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const ANDROID_TAB = "Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const LINUX = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
const ORIGIN = "https://" + SITE;

test("isBot: crawlers, headless and empty user-agents are bots; browsers are not", () => {
  for (const ua of ["Googlebot/2.1 (+http://www.google.com/bot.html)", "Mozilla/5.0 (compatible; bingbot/2.0)", "Mozilla/5.0 (compatible; AhrefsBot/7.0)", LINUX.replace("Chrome", "HeadlessChrome"),
    "DuckDuckBot/1.1", "Baiduspider/2.0", "Mozilla/5.0 (compatible; Yahoo! Slurp)", "Mozilla/5.0 (compatible; SomeCrawler/1.0)", "Lighthouse", "curl/8.5.0", "python-requests/2.31", "facebookexternalhit/1.1", ""])
    assert.equal(isBot(ua), true, ua);
  for (const ua of [IPHONE, IPAD, PIXEL, ANDROID_TAB, LINUX, MAC]) assert.equal(isBot(ua), false, ua);
});

test("deviceOf: mobile / tablet / desktop", () => {
  assert.equal(deviceOf(IPHONE), "mobile"); assert.equal(deviceOf(PIXEL), "mobile");
  assert.equal(deviceOf(IPAD), "tablet"); assert.equal(deviceOf(ANDROID_TAB), "tablet");
  assert.equal(deviceOf(LINUX), "desktop"); assert.equal(deviceOf(MAC), "desktop");
  assert.equal(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126"), "desktop");
});

test("cleanPath: query strings dropped except post.html?id; admin refused; odd input refused", () => {
  assert.deepEqual(cleanPath("/"), { path: "/", post_id: null });
  assert.deepEqual(cleanPath("/index.html"), { path: "/", post_id: null });
  assert.deepEqual(cleanPath("/?utm_source=x&email=a@b.c#frag"), { path: "/", post_id: null });
  assert.deepEqual(cleanPath("/post.html?id=welcome"), { path: "/post", post_id: "welcome" });
  assert.deepEqual(cleanPath("/post?id=fluxapply&utm=1&token=SECRET"), { path: "/post", post_id: "fluxapply" });
  assert.deepEqual(cleanPath("/post.html?id=../../etc"), { path: "/post", post_id: null });
  assert.deepEqual(cleanPath("/post.html?id=" + "a".repeat(80)), { path: "/post", post_id: null });
  assert.deepEqual(cleanPath("/post.html"), { path: "/post", post_id: null });
  assert.deepEqual(cleanPath("/u.html?name=someone"), { path: "/u", post_id: null });
  assert.deepEqual(cleanPath("/privacy.html"), { path: "/privacy", post_id: null });
  assert.deepEqual(cleanPath("https://" + SITE + "/privacy.html?x=1"), { path: "/privacy", post_id: null });
  for (const bad of ["/admin/", "/admin", "/admin/mod.html", "/admin/index.html?x=1", "https://evil.example/x", "//evil.example/x", "http://203.0.113.7/", "/a:b", "/%E0%A4%A", "/" + "a".repeat(200), 42, null, undefined, {}])
    assert.equal(cleanPath(bad), null, String(bad));
});

test("referrerDomain: the domain only, never a URL, path, query, port, IP or our own site", () => {
  assert.equal(referrerDomain("https://www.google.com/search?q=my+secret+search"), "google.com");
  assert.equal(referrerDomain("https://l.facebook.com/l.php?u=https%3A%2F%2Fpranjalsapkota.com.np"), "l.facebook.com");
  assert.equal(referrerDomain("linkedin.com"), "linkedin.com");
  assert.equal(referrerDomain("https://example.com:8443/a?b=c"), "example.com");
  for (const direct of ["", undefined, null, 5, "about:blank", "android-app://com.google.android.gm", "https://" + SITE + "/", "https://www." + SITE + "/x", "https://sub." + SITE + "/", "http://localhost:8000/", "https://203.0.113.7/page", "http://[2001:db8::1]/", "http://192.168.0.1/", "javascript:alert(1)", "not a url at all !!", "https://" + "a".repeat(200) + ".com/"])
    assert.equal(referrerDomain(direct), "direct", String(direct));
});

test("countryOf: request.cf.country first, then cf-ipcountry; XX / T1 / junk -> null. clientIp prefers cf-connecting-ip", () => {
  const req = (cf, h = {}) => { const r = new Request("https://w.example/v", { headers: h }); Object.defineProperty(r, "cf", { value: cf }); return r; };
  assert.equal(countryOf(req({ country: "np" })), "NP");
  assert.equal(countryOf(req({ country: "DE" }, { "cf-ipcountry": "US" })), "DE");
  assert.equal(countryOf(req(undefined, { "cf-ipcountry": "in" })), "IN");
  for (const bad of [{ country: "XX" }, { country: "T1" }, { country: "NPL" }, { country: "" }, {}, undefined]) assert.equal(countryOf(req(bad)), null, JSON.stringify(bad));
  assert.equal(clientIp(new Headers({ "cf-connecting-ip": "203.0.113.5", "x-forwarded-for": "198.51.100.1" })), "203.0.113.5");
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.2" })), "198.51.100.1");
  assert.equal(clientIp(new Headers()), "");
});

test("visitorHash = sha256(salt + ip + ua + site); depends on every input; 64 lowercase hex", async () => {
  const salt = "s".repeat(64), ip = "198.51.100.7";
  const h = await visitorHash(salt, ip, LINUX);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, crypto.createHash("sha256").update([salt, ip, LINUX, "pranjalsapkota.com.np"].join("\n")).digest("hex"));
  assert.notEqual(h, await visitorHash("t".repeat(64), ip, LINUX));
  assert.notEqual(h, await visitorHash(salt, "198.51.100.8", LINUX));
  assert.notEqual(h, await visitorHash(salt, ip, MAC));
  assert.ok(!h.includes(ip));
});

// ---------- the Worker ----------
const ENV = { SUPABASE_URL: "https://proj.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "SERVICE-ROLE-KEY" };
function rig(opts = {}) {
  resetSaltCache();
  const calls = [];
  const fetchStub = async (url, init) => {
    calls.push({ url, init });
    if (opts.failSalt && url.endsWith("get_daily_salt")) return new Response("boom", { status: 500 });
    if (opts.throwInsert && url.endsWith("page_views")) throw new Error("db down " + (init.body || ""));
    if (url.endsWith("get_daily_salt")) return new Response(JSON.stringify("f".repeat(64)), { status: 200 });
    return new Response(null, { status: 201 });
  };
  const worker = makeWorker({ fetch: fetchStub });
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const send = async (body, { headers = {}, method = "POST", cf = { country: "NP" }, url = "https://w.example/v", env = {} } = {}) => {
    const req = new Request(url, { method, body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined, headers: { origin: ORIGIN, "user-agent": IPHONE, "cf-connecting-ip": "198.51.100.7", ...headers } });
    if (cf) Object.defineProperty(req, "cf", { value: cf });
    const res = await worker.fetch(req, { ...ENV, ...env }, ctx);
    await Promise.all(pending.splice(0));
    return res;
  };
  return { calls, send };
}
const inserts = c => c.filter(x => x.url.endsWith("/rest/v1/page_views"));

test("worker: country comes from request.cf and is stored; payload has exactly the allowed columns, and no IP or user-agent anywhere", async () => {
  const { calls, send } = rig();
  const r = await send({ path: "/post.html?id=welcome&utm=1", referrer: "https://www.google.com/search?q=hello" }, { cf: { country: "NP", city: "Kathmandu", latitude: "27.7", asn: 9999 } });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
  const ins = inserts(calls); assert.equal(ins.length, 1);
  const row = JSON.parse(ins[0].init.body);
  assert.deepEqual(Object.keys(row).sort(), ["country", "device", "path", "post_id", "referrer_domain", "visitor_hash"]);
  assert.deepEqual({ ...row, visitor_hash: "…" }, { path: "/post", post_id: "welcome", referrer_domain: "google.com", device: "mobile", country: "NP", visitor_hash: "…" });
  const everything = JSON.stringify(calls.map(c => ({ u: c.url, b: c.init.body })));
  for (const leak of ["198.51.100.7", "iPhone", "Mozilla", "hello", "utm", "Kathmandu", "27.7", "9999"]) assert.ok(!everything.includes(leak), "leaked: " + leak);
  // a non-JWT key (the new sb_secret_... style) goes in apikey only; a legacy service_role JWT is also sent as the bearer token
  assert.equal(calls[0].init.headers.apikey, "SERVICE-ROLE-KEY"); assert.equal(calls[0].init.headers.authorization, undefined);
});

test("worker: no country from Cloudflare (XX, missing) -> country null, the visit is still counted", async () => {
  for (const cf of [{ country: "XX" }, {}, null]) {
    const { calls, send } = rig(); await send({ path: "/" }, { cf });
    assert.equal(JSON.parse(inserts(calls)[0].init.body).country, null);
  }
});

test("worker: the answer does not wait for the database (work goes to waitUntil)", async () => {
  resetSaltCache();
  let release; const gate = new Promise(r => { release = r; });
  const worker = makeWorker({ fetch: async (u) => { await gate; return new Response(u.endsWith("get_daily_salt") ? JSON.stringify("f".repeat(64)) : null, { status: 200 }); } });
  const pending = []; const req = new Request("https://w.example/v", { method: "POST", body: '{"path":"/"}', headers: { origin: ORIGIN, "user-agent": LINUX, "cf-connecting-ip": "198.51.100.7" } });
  const res = await worker.fetch(req, ENV, { waitUntil: p => pending.push(p) });
  assert.equal(res.status, 204); assert.equal(pending.length, 1);   // answered while the database call is still blocked
  release(); await Promise.all(pending);
});

test("worker: today's salt is cached for the UTC day (one salt call for several visits)", async () => {
  const { calls, send } = rig();
  await send({ path: "/" }); await send({ path: "/privacy" }); await send({ path: "/u" });
  assert.equal(calls.filter(c => c.url.endsWith("get_daily_salt")).length, 1);
  assert.equal(inserts(calls).length, 3);
});

test("worker: skipped without a database call: bots, admin, other origins, no ip, junk, oversized, GET, wrong path", async () => {
  const cases = [
    ["bot", { path: "/" }, { headers: { "user-agent": "Googlebot/2.1" } }], ["headless", { path: "/" }, { headers: { "user-agent": LINUX.replace("Chrome", "HeadlessChrome") } }],
    ["no user-agent", { path: "/" }, { headers: { "user-agent": "" } }], ["admin path", { path: "/admin/mod.html" }, {}], ["admin root", { path: "/admin/" }, {}],
    ["other origin", { path: "/" }, { headers: { origin: "https://evil.example" } }], ["localhost without the flag", { path: "/" }, { headers: { origin: "http://localhost:8000" } }], ["no origin", { path: "/" }, { headers: { origin: "" } }],
    ["no ip", { path: "/" }, { headers: { "cf-connecting-ip": "" } }], ["bad path", { path: "https://evil.example/" }, {}], ["not json", "not json", {}], ["array body", [], {}], ["null body", "null", {}],
    ["oversized", { path: "/", referrer: "x".repeat(3000) }, {}], ["number path", { path: 5 }, {}]
  ];
  for (const [name, body, o] of cases) { const { calls, send } = rig(); const r = await send(body, o); assert.equal(r.status, 204, name); assert.equal(calls.length, 0, name); }
  { const { calls, send } = rig(); const g = await send(undefined, { method: "GET" }); assert.equal(g.status, 404); assert.equal(calls.length, 0); }
  { const { calls, send } = rig(); const g = await send({ path: "/" }, { url: "https://w.example/track" }); assert.equal(g.status, 404); assert.equal(calls.length, 0); }
});

test("worker: CORS. Only the site (and localhost:8000 behind ALLOW_LOCALHOST) gets an allow-origin; OPTIONS answers 204", async () => {
  const a = rig(), b = rig();
  assert.equal((await a.send({ path: "/" })).headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal((await a.send({ path: "/" }, { headers: { origin: "https://evil.example" } })).headers.get("access-control-allow-origin"), null);
  assert.equal((await a.send({ path: "/" }, { headers: { origin: "http://localhost:8000" } })).headers.get("access-control-allow-origin"), null);
  const l = await b.send({ path: "/" }, { headers: { origin: "http://localhost:8000" }, env: { ALLOW_LOCALHOST: "1" } });
  assert.equal(l.headers.get("access-control-allow-origin"), "http://localhost:8000"); assert.equal(inserts(b.calls).length, 1);
  const n0 = a.calls.length; const pre = await a.send(undefined, { method: "OPTIONS" });
  assert.equal(pre.status, 204); assert.equal(pre.headers.get("access-control-allow-methods"), "POST, OPTIONS"); assert.equal(a.calls.length, n0);
});

test("worker: failures never leak: a broken database still answers 204, empty body, nothing logged", async () => {
  for (const o of [{ failSalt: true }, { throwInsert: true }]) {
    const { send } = rig(o); const logs = []; const orig = [console.error, console.log, console.warn];
    console.error = console.log = console.warn = (...a) => logs.push(a.join(" "));
    try { const r = await send({ path: "/" }); assert.equal(r.status, 204); assert.equal(await r.text(), ""); } finally { [console.error, console.log, console.warn] = orig; }
    assert.equal(logs.length, 0);
  }
});

test("worker: a salt that is not a long string is refused (nothing inserted)", async () => {
  resetSaltCache(); const calls = [];
  const worker = makeWorker({ fetch: async (u) => { calls.push(u); return new Response(JSON.stringify("short"), { status: 200 }); } });
  const pending = []; const req = new Request("https://w.example/v", { method: "POST", body: '{"path":"/"}', headers: { origin: ORIGIN, "user-agent": LINUX, "cf-connecting-ip": "198.51.100.7" } });
  const r = await worker.fetch(req, ENV, { waitUntil: p => pending.push(p) }); await Promise.all(pending);
  assert.equal(r.status, 204); assert.equal(calls.filter(u => u.endsWith("page_views")).length, 0);
});

test("neutral names: the endpoint path and file names avoid common filter-list words", async () => {
  const words = /track|analytic|stat(s|istic)|collect|beacon|pixel|metric|telemetry|gtag|pageview|\bga\b/i;
  const fs = await import("node:fs");
  const R = new URL("../", import.meta.url).pathname;
  for (const f of ["js/v.js", "worker/visits/src/index.js", "worker/visits/wrangler.toml"]) assert.ok(!words.test(f), f);
  const cfg = fs.readFileSync(R + "js/supabase-config.js", "utf8"); assert.match(cfg, /VISIT_URL/);
  const v = fs.readFileSync(R + "js/v.js", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").replace(/sendBeacon|(ms)?[dD]oNotTrack/g, "");   // browser API names (sendBeacon, doNotTrack) cannot be renamed; only OUR names matter
  assert.ok(!words.test(v), "code of v.js (comments removed) contains a filter-list word: " + (v.match(words) || [])[0]);
  const w = fs.readFileSync(R + "worker/visits/wrangler.toml", "utf8").replace(/^#.*$/gm, ""); assert.ok(!words.test(w));
});

test("worker: a legacy service_role JWT is sent as apikey and as the bearer token", async () => {
  const jwt = "eyJhbGciOiJIUzI1NiJ9.e30.sig"; resetSaltCache();
  const calls = [];
  const w = makeWorker({ fetch: async (url, init) => { calls.push({ url: String(url), init }); return String(url).endsWith("get_daily_salt") ? new Response(JSON.stringify("s".repeat(64)), { status: 200 }) : new Response(null, { status: 201 }); } });
  const pend = [];
  const req = new Request("https://rps-visits.example.workers.dev/v", { method: "POST", body: JSON.stringify({ path: "/" }), headers: { origin: ORIGIN, "user-agent": LINUX, "cf-connecting-ip": "198.51.100.9" } });
  await w.fetch(req, { SUPABASE_URL: "https://proj.supabase.co", SUPABASE_SERVICE_ROLE_KEY: jwt }, { waitUntil: p => pend.push(p) });
  await Promise.all(pend);
  assert.ok(calls.length >= 2);
  for (const c of calls) { assert.equal(c.init.headers.apikey, jwt); assert.equal(c.init.headers.authorization, "Bearer " + jwt); }
  resetSaltCache();
});
