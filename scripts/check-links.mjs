// Every internal link resolves, every #anchor exists on its target page, and every hreflang pair points both ways.
// Runs on the built site (_site). Part of `npm run check`.
import fs from "node:fs";
import path from "node:path";

const facts = JSON.parse(fs.readFileSync("src/_data/facts.json", "utf8"));
const SITE = "_site";
const PREFIX = facts.site.pathPrefix.value;                      // /
const ORIGIN = facts.site.url.value + PREFIX.replace(/\/$/, ""); // https://inegypt.app

const pages = new Map(); // site-relative URL ("/ar/about/") → html
for (const rel of fs.readdirSync(SITE, { recursive: true })) {
  if (!rel.endsWith(".html")) continue;
  const url = "/" + rel.replace(/\\/g, "/").replace(/index\.html$/, "");
  pages.set(url, fs.readFileSync(path.join(SITE, rel), "utf8"));
}
const exists = (url) => pages.has(url) || fs.existsSync(path.join(SITE, decodeURIComponent(url)));
const ids = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
let fail = 0, links = 0;
const problem = (msg) => { fail++; console.log("FAIL " + msg); };

// Match regional and script tags as well as x-default. Each document in a
// translation group must carry the same complete set, including its own URL.
function alternates(markup, url) {
  const entries = new Map();
  for (const [, lang, href] of markup.matchAll(/<(?:xhtml:)?link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\s*\/?>/g)) {
    if (entries.has(lang)) problem(`${url}: duplicate hreflang ${lang}`);
    entries.set(lang, href);
  }
  return entries;
}
function sameLinks(a, b) {
  return b && a.size === b.size && [...a].every(([lang, href]) => b.get(lang) === href);
}
const groups = new Map([...pages].map(([url, html]) => [url, alternates(html, url)]));
const sitemap = new Map();
for (const [, loc, body] of fs.readFileSync(path.join(SITE, "sitemap.xml"), "utf8").matchAll(/<url>\s*<loc>([^<]+)<\/loc>([\s\S]*?)<\/url>/g)) {
  const links = alternates(body, "sitemap " + loc);
  const target = loc.startsWith(ORIGIN + "/") ? loc.slice(ORIGIN.length) : null;
  if (links.size && !sameLinks(links, groups.get(target))) problem(`${loc}: sitemap alternates differ from HTML`);
  sitemap.set(loc, links);
}

for (const [url, html] of pages) {
  // 1. internal links and their anchors
  for (const [, href] of html.matchAll(/\shref="([^"]+)"/g)) {
    let target;
    if (href.startsWith(PREFIX)) target = "/" + href.slice(PREFIX.length);
    else if (href.startsWith("#")) target = url + href;
    else continue; // external, mailto:, App Store
    links++;
    const [pq, hash] = target.split("#");
    const p = pq.split("?")[0];
    if (!exists(p)) { problem(`${url}: link to missing page ${href}`); continue; }
    if (hash && pages.has(p) && !ids(pages.get(p)).has(decodeURIComponent(hash))) problem(`${url}: link to missing anchor ${href}`);
  }
  // 2. Check the language of each target, not just whether it mentions the source.
  const alt = groups.get(url);
  if (alt.size) {
    const lang = html.match(/<html[^>]* lang="([^"]+)"/)?.[1];
    if (alt.get(lang) !== ORIGIN + url) problem(`${url}: missing self-reference for ${lang}`);
    const fallback = alt.has("en") ? "en" : [...alt.keys()].filter(k => k !== "x-default").sort()[0];
    if (!fallback || alt.get("x-default") !== alt.get(fallback)) problem(`${url}: invalid x-default`);
    if (!sameLinks(alt, sitemap.get(ORIGIN + url))) problem(`${url}: missing or different sitemap alternates`);
    for (const [code, href] of alt) {
      if (code === "x-default") continue;
      const target = href.startsWith(ORIGIN + "/") ? href.slice(ORIGIN.length) : null;
      if (!pages.has(target)) { problem(`${url}: hreflang ${code} points to missing ${href}`); continue; }
      if (pages.get(target).match(/<html[^>]* lang="([^"]+)"/)?.[1] !== code) problem(`${url}: wrong language for ${target}`);
      if (!sameLinks(alt, groups.get(target))) problem(`${url}: ${target} has a different hreflang group`);
    }
  }
  // 3. Arabic pages: a link marked "(بالإنجليزية)" must really go to an English page
  if (/<html lang="ar"/.test(html)) {
    for (const [, href, text] of html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]*بالإنجليزية[^<]*)<\/a>/g)) {
      if (href.startsWith(PREFIX + "ar/")) problem(`${url}: "${text.trim()}" is marked English but links to the Arabic page ${href}`);
    }
  }
}
if (fail) { console.error(`check-links: ${fail} problem(s)`); process.exit(1); }
console.log(`check-links: ${links} internal links and every hreflang pair resolve on ${pages.size} pages`);
