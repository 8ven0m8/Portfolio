// Behaviour checks for supabase/step5.sql (visitor analytics) in pglite, on top of schema.sql + step2..4, plus an end-to-end run of the Worker
// (worker/visits/src/index.js) against that database. Needs @electric-sql/pglite (not a dependency of the site):
//   from the repo root:  npm i --no-save @electric-sql/pglite  &&  node tests/sql-and-worker.pglite.mjs     (then delete node_modules/)
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
import crypto from "crypto";
import { makeWorker, resetSaltCache } from "../worker/visits/src/index.js";

const R = new URL("../supabase/", import.meta.url).pathname;
const [schema, step2, step3, step4] = ["schema.sql", "step2.sql", "step3.sql", "step4.sql"].map(f => fs.readFileSync(R + f, "utf8"));
const step5 = fs.readFileSync(process.env.STEP5 || R + "step5.sql", "utf8");
const db = new PGlite();
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb, raw_app_meta_data jsonb, last_sign_in_at timestamptz);
  create table auth.identities (id uuid default gen_random_uuid() primary key, user_id uuid references auth.users(id) on delete cascade, provider text, identity_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
`);
try { await db.exec("create publication supabase_realtime"); } catch (e) { /* pglite has none */ }
const q = async (s, p) => (await db.query(s, p)).rows;
const gh = async (id, login) => {
  const m = JSON.stringify({ user_name: login, full_name: login, avatar_url: "https://avatars.githubusercontent.com/u/" + login });
  await db.query(`insert into auth.users values ($1,$2::jsonb,'{"provider":"github"}',now())`, [id, m]);
  await db.query(`insert into auth.identities (user_id, provider, identity_data) values ($1,'github',$2::jsonb)`, [id, m]);
};
const ADM = "00000000-0000-0000-0000-0000000000a1", VIS = "00000000-0000-0000-0000-0000000000b1";
await db.exec(schema);
await gh(ADM, "8ven0m8"); await gh(VIS, "visitor1");
await db.exec(step2);
await db.query("update public.profiles set is_admin=true where username='8ven0m8'");
await db.exec(step3); await db.exec(step4);
const before = JSON.stringify(await q("select id, username, is_admin, banned from public.profiles order by id"));

const as = async (role, sub, fn) => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${sub || ""}',false);`);
  try { return await fn(); } finally { await db.exec("reset role"); }
};
const tryq = async (s, p) => { try { const r = await db.query(s, p); return { rows: r.rows, n: r.affectedRows }; } catch (e) { return { err: e.message, code: e.code }; } };
const me = (sub, s, p) => as("authenticated", sub, () => tryq(s, p));
const anon = (s, p) => as("anon", "", () => tryq(s, p));
const svc = (s, p) => as("service_role", "", () => tryq(s, p));
const sha = s => crypto.createHash("sha256").update(s).digest("hex");

// ---- 1. runs, twice, then the whole chain again
await db.exec(step5);
const fn1 = (await q("select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and (p.proname like 'admin\\_%' or p.proname in ('get_daily_salt','cleanup_page_views','page_views_before_insert'))"))[0].n;
await db.exec(step5);
ok(fn1 === 14, "step5 adds 5 new admin_* (6 from step 4 → 11) + get_daily_salt + cleanup_page_views + page_views_before_insert = 14 functions (found " + fn1 + ")");
await db.exec(schema); await db.exec(step2); await db.exec(step3); await db.exec(step4); await db.exec(step5); await db.exec(step5);
ok(true, "schema + step2 + step3 + step4 + step5, step5 run twice, then the whole chain again (step5 twice more), without error");
const fn2 = (await q("select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and (p.proname like 'admin\\_%' or p.proname in ('get_daily_salt','cleanup_page_views','page_views_before_insert'))"))[0].n;
ok(fn2 === fn1, "no duplicate functions after repeated runs");
ok(JSON.stringify(await q("select id, username, is_admin, banned from public.profiles order by id")) === before, "existing data untouched by step 5");
ok((await q("select count(*)::int n from pg_trigger where tgname='page_views_before_insert'"))[0].n === 1, "exactly one rate-limit trigger");
const cols = (await q("select column_name from information_schema.columns where table_schema='public' and table_name='page_views' order by ordinal_position")).map(r => r.column_name);
ok(JSON.stringify(cols) === JSON.stringify(["id", "created_at", "day", "path", "post_id", "referrer_domain", "device", "country", "visitor_hash"]), "page_views has exactly the nine agreed columns, no ip / user_agent column: " + cols.join(","));
const rls = await q("select relname, relrowsecurity from pg_class where relname in ('page_views','daily_salts') order by relname");
ok(rls.length === 2 && rls.every(r => r.relrowsecurity), "RLS is on for page_views and daily_salts");
ok((await q("select count(*)::int n from pg_policies where tablename in ('page_views','daily_salts')"))[0].n === 0, "no policies on either table (nothing is readable by policy)");

// ---- 2. RLS / grants: anon and authenticated can do nothing with either table
for (const T of ["page_views", "daily_salts"]) {
  const row = T === "page_views" ? "insert into public.page_views (path, device, visitor_hash) values ('/', 'desktop', repeat('a',64))" : "insert into public.daily_salts (day, salt) values (current_date, repeat('a',40))";
  for (const [who, run] of [["anon", s => anon(s)], ["authenticated", s => me(VIS, s)], ["admin (as a browser user)", s => me(ADM, s)]]) {
    const a = await run(`select * from public.${T}`), b = await run(row), c = await run(`update public.${T} set day = day`), d = await run(`delete from public.${T}`);
    ok(a.err && b.err && c.err && d.err && [a, b, c, d].every(x => /permission denied/i.test(x.err)), `${who}: select / insert / update / delete on ${T} all refused (permission denied)`);
  }
}
// Even if a grant were added by mistake, RLS (no policy) still hides every row: prove it on a scratch grant inside a transaction.
await db.exec("insert into public.page_views (path, device, visitor_hash) values ('/', 'desktop', repeat('c',64))");
await db.exec("grant select, insert, update, delete on public.page_views, public.daily_salts to authenticated;");
const leak = await me(VIS, "select count(*)::int n from public.page_views");
const leakIns = await me(VIS, "insert into public.page_views (path, device, visitor_hash) values ('/', 'desktop', repeat('d',64))");
await db.exec("revoke all on public.page_views, public.daily_salts from authenticated");
ok(!leak.err && leak.rows[0].n === 0 && leakIns.err && /row-level security/i.test(leakIns.err), "second line of defence: even with a table grant, RLS shows 0 rows and refuses inserts");
await db.exec("delete from public.page_views");

// ---- 3. salt function and retention are not callable from a browser
for (const [who, run] of [["anon", s => anon(s)], ["authenticated", s => me(VIS, s)], ["admin user", s => me(ADM, s)]]) {
  const a = await run("select public.get_daily_salt()"), b = await run("select public.cleanup_page_views(60)");
  ok(a.err && b.err && /permission denied/i.test(a.err + b.err), `${who} cannot execute get_daily_salt() or cleanup_page_views()`);
}
// service role: today's salt is stable, 64 hex chars, and rotating drops the old one
const s1 = (await svc("select public.get_daily_salt() s")).rows[0].s, s2 = (await svc("select public.get_daily_salt() s")).rows[0].s;
ok(/^[0-9a-f]{64}$/.test(s1) && s1 === s2, "get_daily_salt(): 64 random hex chars, the same all day");
await db.exec("insert into public.daily_salts (day, salt) values ((now() at time zone 'utc')::date - 1, repeat('9',64)), ((now() at time zone 'utc')::date - 5, repeat('8',64))");
ok((await q("select count(*)::int n from public.daily_salts"))[0].n === 3, "(setup) yesterday's and an older salt now exist next to today's");
await db.exec("delete from public.daily_salts where day = (now() at time zone 'utc')::date");    // simulate midnight: today's salt does not exist yet
const s3 = (await svc("select public.get_daily_salt() s")).rows[0].s;
const left = await q("select day::text, salt from public.daily_salts");
ok(left.length === 1 && left[0].salt === s3 && s3 !== s1, "new day: a NEW salt is created and every older salt is deleted (1 row left, different from yesterday's)");
// retention
await db.exec(`insert into public.page_views (created_at, day, path, device, visitor_hash) values
  (now() - interval '400 days', (now() at time zone 'utc')::date - 400, '/', 'desktop', repeat('1',64)),
  (now() - interval '394 days', (now() at time zone 'utc')::date - 394, '/', 'desktop', repeat('2',64)),
  (now() - interval '10 days',  (now() at time zone 'utc')::date - 10,  '/', 'desktop', repeat('3',64))`);
const del = (await svc("select public.cleanup_page_views(395) n")).rows[0].n;
ok(del === 1 && (await q("select count(*)::int n from public.page_views"))[0].n === 2, "cleanup_page_views(395) deletes only the row older than 395 days (deleted " + del + ")");
const del2 = (await svc("select public.cleanup_page_views(1) n")).rows[0].n;
ok((await q("select count(*)::int n from public.page_views where day = (now() at time zone 'utc')::date - 10"))[0].n === 1, "cleanup never goes below a 30-day floor even if asked for 1 day (deleted " + del2 + ")");
await db.exec("insert into public.page_views (created_at, day, path, device, visitor_hash) values (now() - interval '401 days', (now() at time zone 'utc')::date - 401, '/', 'desktop', repeat('4',64))");
await db.exec("delete from public.daily_salts"); await svc("select public.get_daily_salt()");
ok((await q("select count(*)::int n from public.page_views where day < (now() at time zone 'utc')::date - 395"))[0].n === 0, "the daily salt rotation also runs the retention cleanup (no cron needed)");
await db.exec("delete from public.page_views");

// ---- 4. table constraints refuse anything that is not the agreed shape
const good = { p: "/post", post: "welcome", ref: "google.com", dev: "mobile", c: "NP", h: sha("x") };
const ins = (o = {}) => { const v = { ...good, ...o }; return svc("insert into public.page_views (path, post_id, referrer_domain, device, country, visitor_hash) values ($1,$2,$3,$4,$5,$6)", [v.p, v.post, v.ref, v.dev, v.c, v.h]); };
ok(!(await ins()).err, "service role can insert a normal row");
const bad = {
  "a path with a query string": { p: "/post?id=welcome" }, "a path that is a full URL": { p: "https://x.test/" }, "an IPv6-looking path": { p: "/2001:db8::1" },
  "a referrer that is a URL": { ref: "https://google.com/search?q=x" }, "a referrer that is an IPv4 address": { ref: "203.0.113.7" }, "a referrer with uppercase / junk": { ref: "Evil Site" },
  "a device that is not a class": { dev: "Mozilla/5.0 (X11; Linux x86_64)" }, "a country that is not 2 capitals": { c: "usa" }, "a country in lowercase": { c: "np" },
  "a visitor_hash that is an IP address": { h: "203.0.113.7" }, "a short hash": { h: "abc123" }, "an upper-case hash": { h: sha("x").toUpperCase() }, "a post id with a slash": { post: "../x" }
};
for (const [name, o] of Object.entries(bad)) { const r = await ins(o); ok(r.err && /check constraint/i.test(r.err), "refused: " + name); }
ok(!(await ins({ post: null, c: null, ref: "direct", p: "/" })).err, "nullable post_id / country and the 'direct' referrer are accepted");
await db.exec("delete from public.page_views");

// ---- 5. abuse limit: 30 rows per visitor_hash per minute
for (let i = 0; i < 35; i++) await ins({ h: sha("flood") });
const flood = (await q("select count(*)::int n from public.page_views where visitor_hash=$1", [sha("flood")]))[0].n;
ok(flood === 30, "a visitor_hash is capped at 30 rows per minute (stored " + flood + " of 35, no error raised)");
await ins({ h: sha("other") });
ok((await q("select count(*)::int n from public.page_views where visitor_hash=$1", [sha("other")]))[0].n === 1, "another visitor is not affected by that cap");
await db.exec("delete from public.page_views");

// ---- 6. seeded data: aggregates are right
const today = (await q("select (now() at time zone 'utc')::date::text d"))[0].d;
const dayOf = off => { const d = new Date(today + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - off); return d.toISOString().slice(0, 10); };
let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const PATHS = [["/", null], ["/post", "welcome"], ["/post", "fluxapply"], ["/post", "faultbench"], ["/privacy", null], ["/u", null]];
const REFS = ["direct", "direct", "direct", "google.com", "linkedin.com", "github.com", "news.ycombinator.com"];
const DEVS = ["desktop", "desktop", "mobile", "mobile", "tablet"], CTRY = ["NP", "IN", "US", null, null, "DE"];
const rows = [];
for (let i = 0; i < 400; i++) {
  const off = [0, 0, 0, 1, 1, 2, 3, 4, 5, 6, 8, 12, 20, 29, 30, 45, 60, 89, 90, 120][rnd(20)];
  const [path, post] = PATHS[rnd(PATHS.length)];
  rows.push({ off, day: dayOf(off), path, post, ref: REFS[rnd(REFS.length)], dev: DEVS[rnd(DEVS.length)], c: CTRY[rnd(CTRY.length)], h: sha("v" + off + ":" + rnd(14)) });
}
for (const r of rows) await db.query("insert into public.page_views (created_at, day, path, post_id, referrer_domain, device, country, visitor_hash) values (now() - ($1 || ' days')::interval, $2, $3, $4, $5, $6, $7, $8)", [String(r.off), r.day, r.path, r.post, r.ref, r.dev, r.c, r.h]);
ok((await q("select count(*)::int n from public.page_views"))[0].n === rows.length, "seeded " + rows.length + " page views over 120 days");

const within = n => rows.filter(r => r.off < n);
const dayVisitors = (rs, off) => new Set(rs.filter(r => r.off === off).map(r => r.h)).size;
const expectStats = n => {
  const rs = within(n); let uniq = 0; for (let o = 0; o < n; o++) uniq += dayVisitors(rs, o);
  return { uniq, views: rs.length, today: dayVisitors(rs, 0) };
};
const adm = (s, p) => me(ADM, s, p);
for (const n of [7, 30, 90]) {
  const e = expectStats(n), r = await adm("select public.admin_visitor_stats($1) s", [n]);
  const s = r.rows?.[0]?.s;
  ok(s && s.unique_visitors === e.uniq && s.page_views === e.views && s.today_visitors === e.today && s.days === n && s.any_data === true, `admin_visitor_stats(${n}): visitors ${s?.unique_visitors}=${e.uniq}, views ${s?.page_views}=${e.views}, today ${s?.today_visitors}=${e.today}`);
  ok(Math.abs(s.views_per_visitor - Math.round(e.views / e.uniq * 100) / 100) < 0.006, `admin_visitor_stats(${n}): views per visitor ${s.views_per_visitor} = ${(e.views / e.uniq).toFixed(2)}`);
  const exp = []; for (let o = n - 1; o >= 0; o--) exp.push({ day: dayOf(o), visitors: dayVisitors(within(n), o), views: within(n).filter(x => x.off === o).length });
  ok(s.daily.length === n && s.daily.every((d, i) => d.day === exp[i].day && d.visitors === exp[i].visitors && d.views === exp[i].views), `admin_visitor_stats(${n}): the per-day series has ${n} days, oldest first, ends today, zero-filled, and matches`);
}
const group = (rs, key, label = key) => { const m = new Map(); for (const r of rs) { const k = key(r); const e = m.get(k) || { views: 0, v: new Set() }; e.views++; e.v.add(r.day + r.h); m.set(k, e); } return [...m].map(([k, e]) => ({ k, views: e.views, visitors: e.v.size })).sort((a, b) => b.views - a.views || String(a.k).localeCompare(String(b.k))); };
{
  const tp = (await adm("select * from public.admin_top_pages(30, 100)")).rows;
  const e = group(within(30), r => r.path + "|" + (r.post || ""));
  ok(tp.length === e.length && tp.every((r, i) => (r.path + "|" + (r.post_id || "")) === e[i].k && Number(r.views) === e[i].views && Number(r.visitors) === e[i].visitors), "admin_top_pages(30): " + tp.length + " rows, views and visitors match, most viewed first");
  const lim = (await adm("select * from public.admin_top_pages(30, 2)")).rows;
  ok(lim.length === 2 && lim[0].path === tp[0].path, "admin_top_pages honours the limit");
  const tr = (await adm("select * from public.admin_top_referrers(7, 100)")).rows, er = group(within(7), r => r.ref);
  ok(tr.length === er.length && tr.every((r, i) => r.referrer_domain === er[i].k && Number(r.views) === er[i].views && Number(r.visitors) === er[i].visitors), "admin_top_referrers(7) matches (" + tr.map(r => r.referrer_domain + ":" + r.views).join(" ") + ")");
  const dv = (await adm("select * from public.admin_devices(90)")).rows, ed = group(within(90), r => r.dev);
  ok(dv.length === ed.length && dv.every((r, i) => r.device === ed[i].k && Number(r.views) === ed[i].views), "admin_devices(90) matches (" + dv.map(r => r.device + ":" + r.views).join(" ") + ")");
  const co = (await adm("select * from public.admin_countries(30, 100)")).rows, ec = group(within(30).filter(r => r.c), r => r.c).sort((a, b) => b.visitors - a.visitors || b.views - a.views || (a.k < b.k ? -1 : 1));
  ok(co.length === ec.length && co.every((r, i) => r.country === ec[i].k && Number(r.views) === ec[i].views && Number(r.visitors) === ec[i].visitors) && !co.some(r => r.country === null), "admin_countries(30) matches and skips rows without a country (" + co.map(r => r.country + ":" + r.views).join(" ") + ")");
  const clamp = (await adm("select public.admin_visitor_stats(100000) s, public.admin_visitor_stats(0) z, public.admin_visitor_stats(null) nn")).rows[0];
  ok(clamp.s.days === 400 && clamp.z.days === 1 && clamp.nn.days === 30 && clamp.z.daily.length === 1, "days is clamped to 1..400 (null = 30)");
}
// day boundary: a view dated one day beyond the window is not counted, and one dated today is
const edge7 = (await adm("select public.admin_visitor_stats(7) s")).rows[0].s;
ok(edge7.daily[0].day === dayOf(6) && edge7.daily[6].day === dayOf(0), "7 days = today and the 6 days before it, in UTC");
// empty database

await db.exec("create temp table pv_backup as select * from public.page_views; delete from public.page_views");
const empty = (await adm("select public.admin_visitor_stats(7) s")).rows[0].s;
ok(empty.unique_visitors === 0 && empty.page_views === 0 && empty.views_per_visitor === 0 && empty.today_visitors === 0 && empty.any_data === false && empty.daily.length === 7 && empty.daily.every(d => d.visitors === 0 && d.views === 0), "empty table: zeros, any_data false, a full zero-filled 7-day series (no division by zero)");
ok((await adm("select * from public.admin_top_pages(7, 10)")).rows.length === 0 && (await adm("select * from public.admin_countries(7, 10)")).rows.length === 0, "empty table: the list functions return no rows");
await db.exec("insert into public.page_views overriding system value select * from pv_backup");

// ---- 7. every admin function refuses non-admins
const CALLS = ["select public.admin_visitor_stats(7)", "select * from public.admin_top_pages(7, 5)", "select * from public.admin_top_referrers(7, 5)", "select * from public.admin_devices(7)", "select * from public.admin_countries(7, 5)"];
for (const c of CALLS) {
  const a = await me(VIS, c), b = await anon(c), d = await me("", c);
  ok(a.err && /Only an admin/.test(a.err) && a.code === "42501", `non-admin refused (42501 "Only an admin"): ${c}`);
  ok(b.err && /permission denied/i.test(b.err), `anon refused (permission denied): ${c}`);
  ok(d.err && /Only an admin/.test(d.err), `authenticated with no uid refused: ${c}`);
}
ok((await svc("select public.admin_visitor_stats(7)")).err !== undefined, "even the service role cannot use the admin functions (no is_admin)");

// ---- 8. end to end: the REAL edge function handler -> pglite as service_role. No IP / user-agent may land anywhere.
await db.exec("delete from public.page_views; delete from public.daily_salts");
const sent = [];
const fakeFetch = async (url, init) => {
  sent.push({ url, body: init.body });
  const u = new URL(url);
  if (u.pathname === "/rest/v1/rpc/get_daily_salt") return new Response(JSON.stringify((await svc("select public.get_daily_salt() s")).rows[0].s), { status: 200 });
  if (u.pathname === "/rest/v1/page_views") {
    const o = JSON.parse(init.body); const k = Object.keys(o);
    const r = await svc(`insert into public.page_views (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1)).join(",")})`, k.map(x => o[x]));
    return new Response(null, { status: r.err ? 400 : 201 });
  }
  return new Response("?", { status: 404 });
};
const worker = makeWorker({ fetch: fakeFetch });
const ENVW = { SUPABASE_URL: "https://proj.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "SERVICE_KEY_SHOULD_NOT_LEAK" };
const pendW = [];
const post = async (body, h = {}, cf = { country: "NP", city: "Kathmandu" }) => {
  const req = new Request("https://rps-visits.example.workers.dev/v", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { origin: SITE, "user-agent": UA1, "cf-connecting-ip": IP1, ...h } });
  Object.defineProperty(req, "cf", { value: cf });
  const res = await worker.fetch(req, ENVW, { waitUntil: p => pendW.push(p) });
  await Promise.all(pendW.splice(0));
  return res;
};
const SITE = "https://pranjalsapkota.com.np";
const IP1 = "198.51.100.77", IP2 = "203.0.113.9";
const UA1 = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const UA2 = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const r1 = await post({ path: "/post.html?id=welcome&utm=1", referrer: "https://www.Google.com/search?q=secret+words" });
await post({ path: "/post.html?id=welcome", referrer: "" });                                             // same visitor again
await post({ path: "/", referrer: "linkedin.com" }, { "user-agent": UA2, "cf-connecting-ip": IP2 }, { country: "DE" });
await post({ path: "/admin/mod.html", referrer: "" });                                                    // never counted
await post({ path: "/", referrer: "" }, { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" });   // bot
await post({ path: "/", referrer: "" }, { origin: "https://evil.example" });                              // other site
await post("not json");                                                                                    // garbage
const pv = await q("select path, post_id, referrer_domain, device, country, visitor_hash from public.page_views order by id");
ok(r1.status === 204, "handler answers 204");
ok(pv.length === 3, "3 rows stored: 2 from visitor one, 1 from visitor two; admin page, bot, other origin and garbage were skipped (stored " + pv.length + ")");
ok(pv[0].path === "/post" && pv[0].post_id === "welcome" && pv[0].referrer_domain === "google.com" && pv[0].device === "mobile" && pv[0].country === "NP", "row 1: /post + post_id welcome, referrer reduced to google.com (no URL, no search words), mobile, NP");
ok(pv[0].visitor_hash === pv[1].visitor_hash && pv[0].visitor_hash !== pv[2].visitor_hash, "same IP + user-agent on the same day = same hash; a different visitor = a different hash");
ok(pv[2].path === "/" && pv[2].referrer_domain === "linkedin.com" && pv[2].device === "desktop" && pv[2].country === "DE", "row 3: / from linkedin.com on desktop, country DE taken from request.cf");
const salt = (await q("select salt from public.daily_salts"))[0].salt;
ok(pv[0].visitor_hash === sha([salt, IP1, UA1, "pranjalsapkota.com.np"].join("\n")), "the stored hash is sha256(salt + ip + user_agent + site), recomputed independently");
const dump = JSON.stringify(await q("select to_jsonb(p) j from public.page_views p")) + JSON.stringify(await q("select to_jsonb(s) j from public.daily_salts s"));
ok(!dump.includes(IP1) && !dump.includes(IP2) && !dump.includes("Mozilla") && !dump.includes("iPhone") && !dump.includes("Linux") && !dump.includes("secret") && !dump.includes("utm") && !dump.includes("Kathmandu"), "no IP, user-agent text, search words or query string anywhere in page_views / daily_salts");
const payloads = sent.filter(s => s.url.endsWith("/page_views")).map(s => s.body).join(" ");
ok(!payloads.includes(IP1) && !payloads.includes(IP2) && !payloads.includes("Mozilla") && !payloads.includes("iPhone"), "no IP or user-agent in any insert payload sent to the database");
const everySent = JSON.stringify(sent);
ok(!everySent.includes(IP1) && !everySent.includes(UA1), "no IP or user-agent in anything the function sent to the database API (salt call included)");
// the whole database, every text column of every table, for the two IPs
const all = [];
for (const t of await q("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")) all.push(JSON.stringify(await q(`select to_jsonb(x) j from public."${t.table_name}" x`)));
ok(!all.join("").includes(IP1) && !all.join("").includes(IP2), "scanned every table in the schema: the IP addresses appear nowhere");
// a second day: yesterday's hash can't be recomputed because the salt is gone
await db.exec("delete from public.daily_salts"); resetSaltCache(); await post({ path: "/", referrer: "" });
const salt2 = (await q("select salt from public.daily_salts"))[0].salt;
const last = (await q("select visitor_hash from public.page_views order by id desc limit 1"))[0].visitor_hash;
ok(salt2 !== salt && last !== pv[0].visitor_hash && (await q("select count(*)::int n from public.daily_salts"))[0].n === 1, "after the salt rotates, the same visitor gets a different hash and only one salt exists");

// route mode, end to end into pglite: a page GET passes through and is recorded with the country from cf, nothing identifying stored
{
  resetSaltCache();
  const routeW = makeWorker({ fetch: fakeFetch, origin: async () => new Response("<html>page</html>", { status: 200, headers: { "content-type": "text/html" } }) });
  const before = (await q("select count(*)::int n from public.page_views"))[0].n;
  const rq = new Request("https://pranjalsapkota.com.np/post.html?id=fluxapply", { headers: { accept: "text/html", "user-agent": UA2, "cf-connecting-ip": IP2, "sec-fetch-dest": "document", referer: "https://news.ycombinator.com/item?id=1" } });
  Object.defineProperty(rq, "cf", { value: { country: "JP", city: "Tokyo" } });
  const rres = await routeW.fetch(rq, ENVW, { waitUntil: p => pendW.push(p) }); await Promise.all(pendW.splice(0));
  const asset = new Request("https://pranjalsapkota.com.np/data/posts.json", { headers: { accept: "*/*", "user-agent": UA2, "cf-connecting-ip": IP2 } });
  await routeW.fetch(asset, ENVW, { waitUntil: p => pendW.push(p) }); await Promise.all(pendW.splice(0));
  const last2 = (await q("select path, post_id, referrer_domain, device, country from public.page_views order by id desc limit 1"))[0];
  ok(rres.status === 200 && (await rres.text()) === "<html>page</html>" && (await q("select count(*)::int n from public.page_views"))[0].n === before + 1, "route mode: the page passes through and exactly one row is added (the asset request adds none)");
  ok(last2.path === "/post" && last2.post_id === "fluxapply" && last2.referrer_domain === "news.ycombinator.com" && last2.device === "desktop" && last2.country === "JP", "route mode: row is /post + fluxapply, news.ycombinator.com, desktop, country JP from request.cf");
  const dump2 = JSON.stringify(await q("select to_jsonb(p) j from public.page_views p")) + JSON.stringify(await q("select to_jsonb(s) j from public.daily_salts s"));
  ok(!dump2.includes(IP2) && !dump2.includes("Tokyo") && !dump2.includes("X11") && !dump2.includes("item?id"), "route mode: no IP, city, user-agent text or referrer URL anywhere in the database");
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
