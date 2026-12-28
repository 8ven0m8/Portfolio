// The bot rules (worker/visits/src/classify.js): node --test tests/classify.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { classify, isBot, headerOddities } from "../worker/visits/src/classify.js";
import { isHostingNetwork } from "../worker/visits/src/hosting-asns.js";

const CHROME = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const WEBVIEW = "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36";
const FULL = { "user-agent": CHROME, "accept-language": "en-US,en;q=0.9", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", "sec-fetch-site": "none", "sec-ch-ua": '"Chromium";v="126"' };
const HOME = { asn: 17501, asOrganization: "WorldLink Communications Pvt Ltd" };
const req = (headers = FULL, cf = HOME, method = "GET") => { const r = new Request("https://pranjalsapkota.com.np/", { method, headers }); Object.defineProperty(r, "cf", { value: cf }); return r; };
const without = (...names) => Object.fromEntries(Object.entries(FULL).filter(([k]) => !names.includes(k)));
const verdict = (r, o) => { const v = classify(r, o); return v.kind === "human" ? (assert.equal(v.bot_reason, null), "human") : v.bot_reason; };

test("datacenter networks are bots, by ASN", () => {
  for (const asn of [16509, 14618, 396982, 8075, 14061, 24940, 16276, 63949, 20473, 51167, 31898, 45102, 37963, 132203, 136907, 12876, 60781, 9009])
    assert.equal(verdict(req(FULL, { asn, asOrganization: "whatever" })), "datacenter", String(asn));
  assert.equal(verdict(req(FULL, { asn: "24940" })), "datacenter", "ASN as a string");
});

test("datacenter networks are bots, by organisation name when the ASN is not listed", () => {
  for (const org of ["Amazon.com, Inc.", "Amazon Technologies Inc.", "Hetzner Online GmbH", "Alibaba (US) Technology Co., Ltd.", "OVHcloud", "Google Cloud", "DigitalOcean, LLC", "Some Web Hosting Ltd", "Acme Data Center", "Cheap VPS Services"])
    assert.equal(isHostingNetwork(65000, org), true, org);
});

test("access ISPs, mobile carriers, Google consumer and privacy relays are people", () => {
  const isps = [[17501, "WorldLink Communications Pvt Ltd"], [23752, "Nepal Telecommunications Corporation"], [55836, "Reliance Jio Infocomm Limited"], [7922, "Comcast Cable Communications, LLC"],
    [4134, "China Telecom"], [3320, "Deutsche Telekom AG"], [16591, "Google Fiber Inc."], [15169, "Google LLC"], [13335, "Cloudflare, Inc."], [36183, "Akamai Technologies"], [54113, "Fastly, Inc."], [701, "Verizon Business"], [45650, "Vianet Communications Pvt. Ltd."]];
  for (const [asn, asOrganization] of isps) assert.equal(verdict(req(FULL, { asn, asOrganization })), "human", asOrganization);
  for (const cf of [{}, undefined, { asn: null, asOrganization: undefined }]) assert.equal(verdict(req(FULL, cf)), "human", "no network information");
});

test("verified bots win over everything else; Bot Management is optional", () => {
  assert.equal(verdict(req(FULL, { ...HOME, botManagement: { verifiedBot: true, score: 99 } })), "verified_bot");
  assert.equal(verdict(req(FULL, { asn: 16509, verifiedBotCategory: "Search Engine Crawler" })), "verified_bot");
  assert.equal(verdict(req(FULL, { ...HOME, verifiedBotCategory: "" })), "human");
  assert.equal(verdict(req(FULL, { ...HOME, botManagement: { score: 5 } })), "headers");
  for (const score of [0, 30, 80]) assert.equal(verdict(req(FULL, { ...HOME, botManagement: { score } })), "human", "score " + score);
});

test("automated user-agents", () => {
  for (const ua of ["", "Googlebot/2.1", CHROME.replace("Chrome", "HeadlessChrome"), "okhttp/4.12", "axios/1.6.0", "Scrapy/2.11", "Mozilla/5.0 zgrab/0.x"])
    assert.equal(verdict(req({ ...FULL, "user-agent": ua })), "ua", ua);
  assert.equal(verdict(req({ ...FULL, "sec-ch-ua": '"HeadlessChrome";v="126"' })), "ua");
  assert.equal(isBot("Mozilla/5.0 (Linux; Android 11; CUBOT P40) Chrome/120 Mobile"), false, "Cubot phones");
});

test("headers: one oddity is a person, two are a bot", () => {
  for (const h of ["accept-language", "sec-ch-ua", "sec-fetch-mode"]) assert.equal(verdict(req(without(h))), "human", "without " + h);
  assert.equal(verdict(req(without("sec-fetch-mode", "sec-fetch-dest", "sec-fetch-site"))), "human", "Sec-Fetch family only");
  assert.equal(verdict(req(without("accept-language", "sec-ch-ua"))), "headers");
  assert.equal(verdict(req(without("sec-ch-ua", "sec-fetch-mode", "sec-fetch-dest", "sec-fetch-site"))), "headers", "a script wearing a Chrome user-agent");
  assert.equal(verdict(req({ "user-agent": CHROME })), "headers");
  assert.equal(verdict(req({ ...without("accept-language"), "sec-fetch-mode": "cors" })), "headers");
});

test("headers: Safari, Android WebView and old Chrome are not expected to send Chromium headers", () => {
  for (const ua of [SAFARI, WEBVIEW, CHROME.replace("Chrome/126", "Chrome/80")]) {
    assert.equal(verdict(req({ "user-agent": ua, "accept-language": "ne-NP" })), "human", ua);
    assert.equal(headerOddities(new Headers({ "user-agent": ua }), ua), 1, "only the missing language");
  }
});

test("HEAD is a bot; the beacon skips header oddities but keeps the network and user-agent checks", () => {
  assert.equal(verdict(req(FULL, HOME, "HEAD")), "headers");
  const bare = { "user-agent": CHROME };
  assert.equal(verdict(req(bare, HOME, "POST"), { beacon: true }), "human");
  assert.equal(verdict(req(bare, { asn: 16509 }, "POST"), { beacon: true }), "datacenter");
  assert.equal(verdict(req({ "user-agent": "Googlebot/2.1" }, HOME, "POST"), { beacon: true }), "ua");
});
