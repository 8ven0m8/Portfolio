/* r/PranjalSapkota: interface languages (display only).
 *
 * Loaded first, in <head>, on every page. Only the INTERFACE is translated (menus, buttons, labels, placeholders, toasts, modals,
 * empty states, aria-labels, dates, numbers). Post titles and bodies, comments, usernames, subreddit names, the sidebar content
 * from data/*.json and admin/ (Decap) are never touched.
 *
 *   data/i18n/<code>.json   flat string tables; en.json is the source of truth, any key a language lacks falls back to English.
 *                           A value is a string, or an object of plural forms { one, other, ... } picked with Intl.PluralRules.
 *                           Keys that start with "_" are notes for translators, never shown.
 *   {name}                  placeholder. Numbers are formatted with the language's Intl.NumberFormat. {count} also picks the plural form.
 *   {nameHtml}              placeholder that is inserted as markup (only with th(); the caller built and escaped it).
 *
 * Window API (window.RPS_I18N):
 *   t(key, vars)            plain text (use for textContent, placeholder, document.title, aria via esc())
 *   th(key, vars)           HTML-safe: the template and every var are escaped, except vars whose name ends in "Html"
 *   num(n)  compact(n)      Intl number formats for the current language ("12k" style above 10,000)
 *   ago(iso)  date(iso, opts)  relative times (Intl.RelativeTimeFormat) and dates (Intl.DateTimeFormat)
 *   lang  locale  langs     current code ("en"), BCP-47 tag, and the picker list [{code, name, locale}]
 *   setLang(code)           saves rps:lang and reloads (the UI is built imperatively, so a reload is the clean switch)
 *   apply(root)             fills static markup:  data-i18n="key"  data-i18n-html="key"  data-i18n-attr="attr:key;attr2:key2"
 *   ready                   Promise: tables loaded and the static markup translated. Page scripts wait on it through RPS_DATA (js/data.js).
 *
 * Default is always English. navigator.language is deliberately NOT used.
 */
(function () {
  "use strict";

  var KEY = "rps:lang";
  var LANGS = [
    { code: "en", name: "English", locale: "en-US" },
    { code: "ne", name: "\u0928\u0947\u092a\u093e\u0932\u0940", locale: "ne-NP" },
    { code: "hi", name: "\u0939\u093f\u0928\u094d\u0926\u0940", locale: "hi-IN" },
    { code: "es", name: "Espa\u00f1ol", locale: "es" },
    { code: "it", name: "Italiano", locale: "it" },
    { code: "fr", name: "Fran\u00e7ais", locale: "fr" },
    { code: "de", name: "Deutsch", locale: "de" },
    { code: "ja", name: "\u65e5\u672c\u8a9e", locale: "ja" }
  ];
  /* Reddit Sans has no Devanagari or Japanese glyphs, so those two Noto families are requested only when the language needs them. */
  var FONTS = {
    ne: "https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap",
    hi: "https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap",
    ja: "https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;600;700&display=swap"
  };

  function find(code) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i].code === code) return LANGS[i]; return null; }
  function saved() {
    try { var v = localStorage.getItem(KEY); return find(v) ? v : "en"; } catch (e) { return "en"; }
  }

  var lang = saved();
  var locale = find(lang).locale;
  var root = document.documentElement;
  root.setAttribute("lang", lang);                       // before first paint

  if (FONTS[lang]) {
    var link = document.createElement("link");
    link.rel = "stylesheet"; link.href = FONTS[lang]; link.id = "i18nFont";
    document.head.appendChild(link);
  }
  /* Non-English: hold the first paint until the static markup is translated (a flash of English is worse than ~100ms of blank). English never waits. */
  if (lang !== "en") {
    root.classList.add("i18n-wait");
    setTimeout(function () { root.classList.remove("i18n-wait"); }, 2500);   // never leave the page hidden
  }

  /* ---------- tables ---------- */
  var EN = {}, TBL = {};
  function load(code) {
    return fetch("data/i18n/" + code + ".json", { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(code + " " + r.status);
      return r.json();
    });
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }

  /* ---------- Intl helpers (cached per locale) ----------
     Browsers ship their own copy of the Unicode locale data and a few builds lack a language (this project's headless Chrome has no 'ne').
     Intl then silently answers in English, which would put English numbers, dates and "3 min. ago" into a Nepali page. So each formatter
     checks support first and falls back: numbers to a close locale (+ Devanagari digits for ne), "x ago" and month names to small tables
     in the language file (time.fallback.*, date.fallbackMonths). Browsers with the data never touch the fallbacks. */
  function sup(kind) { try { return Intl[kind].supportedLocalesOf([locale]).length > 0; } catch (e) { return false; } }
  var HAS = { nf: sup("NumberFormat"), dtf: sup("DateTimeFormat"), rtf: typeof Intl.RelativeTimeFormat === "function" && sup("RelativeTimeFormat") };
  var nfLocale = HAS.nf ? locale : (lang === "ne" ? "en-IN" : "en-US");          // en-IN groups like Nepali (12,34,567)
  var DEVA = lang === "ne" && !HAS.nf;                                           // map 0-9 to Devanagari digits ourselves
  function digits(s) { return DEVA ? String(s).replace(/\d/g, function (d) { return "\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f".charAt(d); }) : String(s); }
  var nf, cf, pr, rtf, dtf = {};
  function NF() { return nf || (nf = new Intl.NumberFormat(nfLocale)); }
  function num(n) { return digits(NF().format(n)); }
  /* a year or an id-like number: no thousands separator ("2026", not "2,026") */
  function year(n) { return digits(new Intl.NumberFormat(nfLocale, { useGrouping: false }).format(n)); }
  /* 12,400 -> "12k" (English keeps the lowercase k it always had); other languages use their own CLDR compact form. */
  function compact(n) {
    if (Math.abs(n) < 10000) return num(n);
    if (!HAS.nf) return num(Math.round(n / 1000)) + (DEVA ? " \u0939\u091c\u093e\u0930" : "k");
    try {
      cf = cf || new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 0 });
      var s = cf.format(n);
      return lang === "en" ? s.replace(/K$/, "k") : s;
    } catch (e) { return Math.round(n / 1000) + "k"; }
  }
  function PR() { return pr || (pr = new Intl.PluralRules(sup("PluralRules") ? locale : (lang === "ne" ? "hi" : "en"))); }
  function fallbackDate(d, opts) {
    opts = opts || {};
    var utc = opts.timeZone === "UTC", mi = utc ? d.getUTCMonth() : d.getMonth(), di = utc ? d.getUTCDate() : d.getDate(), yi = utc ? d.getUTCFullYear() : d.getFullYear();
    var m = String(entry("date.fallbackMonths") || "").split(","), mon = m.length === 12 ? m[mi] : String(mi + 1);
    var out = (opts.day || opts.dateStyle ? digits(di) + " " : "") + mon + " " + year(yi);
    if (opts.timeStyle) out += ", " + digits(("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2));
    return out;
  }
  function date(v, opts) {
    var d = v instanceof Date ? v : new Date(v);
    if (isNaN(d)) return "";
    if (!HAS.dtf) return fallbackDate(d, opts);
    var k = JSON.stringify(opts || {});
    dtf[k] = dtf[k] || new Intl.DateTimeFormat(locale, opts || { dateStyle: "medium" });
    return dtf[k].format(d);
  }
  /* "3 min. ago" / "vor 3 Min." / "3分前" with real plural rules. Under 45s -> the translated "just now"; over 30 days -> a plain date. */
  function ago(iso) {
    var d = new Date(iso), s = (Date.now() - d.getTime()) / 1000;
    if (isNaN(s)) return "";
    if (s < 45) return t("time.justNow");
    var unit, n;
    if (s < 3600) { unit = "minute"; n = Math.max(1, Math.round(s / 60)); }
    else if (s < 86400) { unit = "hour"; n = Math.round(s / 3600); }
    else if (s < 86400 * 30) { unit = "day"; n = Math.round(s / 86400); }
    else return date(d, { month: "short", day: "numeric", year: "numeric" });
    if (!HAS.rtf) return t("time.fallback." + unit + "s", { count: n });
    rtf = rtf || new Intl.RelativeTimeFormat(locale, { numeric: "always", style: "short" });
    return rtf.format(-n, unit);
  }

  /* ---------- t / th ---------- */
  function entry(key) {
    var v = TBL[key];
    if (v === undefined) v = EN[key];
    return v;
  }
  function pick(v, vars) {
    if (v && typeof v === "object") {
      var c = vars && typeof vars.count === "number" ? PR().select(vars.count) : "other";
      return v[c] !== undefined ? v[c] : (v.other !== undefined ? v.other : "");
    }
    return v;
  }
  function show(x) { return typeof x === "number" ? num(x) : String(x); }
  function t(key, vars) {
    var tpl = pick(entry(key), vars);
    if (tpl === undefined) return key;
    return String(tpl).replace(/\{(\w+)\}/g, function (m, name) { return vars && vars[name] !== undefined ? show(vars[name]) : ""; });
  }
  function th(key, vars) {
    var tpl = pick(entry(key), vars);
    if (tpl === undefined) return esc(key);
    var out = "", last = 0, re = /\{(\w+)\}/g, m;
    tpl = String(tpl);
    while ((m = re.exec(tpl))) {
      out += esc(tpl.slice(last, m.index));
      var v = vars && vars[m[1]];
      out += v === undefined ? "" : (/Html$/.test(m[1]) ? String(v) : esc(show(v)));
      last = re.lastIndex;
    }
    return out + esc(tpl.slice(last));
  }

  /* ---------- static markup ---------- */
  function apply(scope) {
    scope = scope || document;
    Array.prototype.forEach.call(scope.querySelectorAll("[data-i18n]"), function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
    Array.prototype.forEach.call(scope.querySelectorAll("[data-i18n-html]"), function (el) { el.innerHTML = t(el.getAttribute("data-i18n-html")); });
    Array.prototype.forEach.call(scope.querySelectorAll("[data-i18n-attr]"), function (el) {
      el.getAttribute("data-i18n-attr").split(";").forEach(function (pair) {
        var i = pair.indexOf(":");
        if (i > 0) el.setAttribute(pair.slice(0, i).trim(), t(pair.slice(i + 1).trim()));
      });
    });
  }

  function domReady() {
    return new Promise(function (res) {
      if (document.readyState !== "loading") res(); else document.addEventListener("DOMContentLoaded", res, { once: true });
    });
  }

  var ready = Promise.all([
    load("en").catch(function () { return {}; }),
    lang === "en" ? Promise.resolve(null) : load(lang).catch(function () { return null; }),   // a missing table just means English
    domReady()
  ]).then(function (r) {
    EN = r[0] || {};
    TBL = lang === "en" ? EN : (r[1] || EN);
    apply(document);
    root.classList.remove("i18n-wait");
  });

  function setLang(code) {
    if (!find(code) || code === lang) return false;
    try { localStorage.setItem(KEY, code); } catch (e) { return false; }   // storage blocked: the choice cannot be kept, so stay as is
    location.reload();
    return true;
  }
  /* another tab changed the language: follow it, so two open tabs never disagree */
  window.addEventListener("storage", function (e) { if (e.key === KEY && saved() !== lang) location.reload(); });

  window.RPS_I18N = {
    lang: lang, locale: locale, langs: LANGS, ready: ready,
    t: t, th: th, esc: esc, num: num, year: year, compact: compact, date: date, ago: ago, setLang: setLang, apply: apply
  };
})();
