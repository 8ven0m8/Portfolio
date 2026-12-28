// Is this visit a person or a bot? The answer is stored as two short words (kind, bot_reason); the network number, its name and the
// headers looked at here are never stored.
//
// The first rule that matches wins:
//   1. verified_bot  Cloudflare says it is a known bot (cf.botManagement.verifiedBot or cf.verifiedBotCategory; usually absent on the free plan).
//   2. ua            The user-agent is empty, names a crawler / tool / headless browser, or sec-ch-ua says HeadlessChrome.
//   3. datacenter    The request comes from a hosting / cloud network (hosting-asns.js).
//   4. headers       Cloudflare Bot Management score under 30 (paid plans), a HEAD request, or, for page requests only, at least
//                    TWO header oddities a real browser would not show together:
//                      - no Accept-Language
//                      - Chrome 90+ (not an Android WebView) with no Sec-Fetch-* header at all
//                      - Chrome 90+ (not an Android WebView) with no sec-ch-ua
//                      - a Sec-Fetch-Mode that is not "navigate" on a page load
//                    ONE oddity is never enough: privacy tools and old browsers drop single headers.
//   Otherwise human.
//
// The JavaScript fallback (beacon) skips the header oddities of rule 4: the page's script really ran, which is strong evidence of a person,
// and a beacon's headers are not those of a page load. The bot, user-agent and datacenter rules still apply.
import { isHostingNetwork } from "./hosting-asns.js";

/** Crawlers, previewers, tools and headless browsers. An empty user-agent counts. ("Cubot" is a phone maker, not a bot.) */
export function isBot(ua) {
  return !ua || /(?<!cu)bot|crawl|spider|slurp|headless|lighthouse|prerender|phantom|facebookexternalhit|preview|monitor|python-requests|curl\/|wget\/|http-client|okhttp|axios\/|node-fetch|scrapy|libwww|zgrab/i.test(ua);
}

/** Desktop / Android Chromium 90 or newer, which always sends Sec-Fetch-* and sec-ch-ua over HTTPS. */
function modernChromium(ua) {
  const m = /Chrome\/(\d+)/.exec(ua);
  return !!m && Number(m[1]) >= 90 && !/; wv\)/.test(ua);   // iOS browsers say CriOS / EdgiOS, not Chrome/
}

export function headerOddities(headers, ua) {
  const has = (n) => !!headers.get(n);
  let n = 0;
  if (!has("accept-language")) n++;
  if (modernChromium(ua)) {
    if (!has("sec-fetch-mode") && !has("sec-fetch-dest") && !has("sec-fetch-site")) n++;
    if (!has("sec-ch-ua")) n++;
  }
  const mode = headers.get("sec-fetch-mode");
  if (mode && mode !== "navigate") n++;
  return n;
}

const bot = (bot_reason) => ({ kind: "bot", bot_reason });

/** @returns {{kind: "human"|"bot", bot_reason: null|"verified_bot"|"ua"|"datacenter"|"headers"}} */
export function classify(request, { beacon = false } = {}) {
  const h = request.headers, cf = request.cf || {}, ua = h.get("user-agent") || "", bm = cf.botManagement;
  if ((bm && bm.verifiedBot === true) || (typeof cf.verifiedBotCategory === "string" && cf.verifiedBotCategory)) return bot("verified_bot");
  if (isBot(ua) || /headless/i.test(h.get("sec-ch-ua") || "")) return bot("ua");
  if (isHostingNetwork(cf.asn, cf.asOrganization)) return bot("datacenter");
  if (bm && typeof bm.score === "number" && bm.score > 0 && bm.score < 30) return bot("headers");   // score 0 = not computed
  if (request.method === "HEAD") return bot("headers");
  if (!beacon && headerOddities(h, ua) >= 2) return bot("headers");
  return { kind: "human", bot_reason: null };
}
