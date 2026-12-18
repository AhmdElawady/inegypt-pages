// IndexNow (Bing, Yandex and others; Google does not use it): which pages changed in this publish?
// Compares the live sitemap with the one just built, before it goes live, and hands the request body to the deploy job
// (pages.yml), which sends it once the new pages are up. A page counts as changed when it is new, gone, or has another <lastmod>.
// Only public page addresses are sent. The key is public by design: it is served at /<key>.txt to prove we own the site.
import fs from "node:fs";

const { site } = JSON.parse(fs.readFileSync("src/_data/facts.json", "utf8"));
const base = site.url.value + site.pathPrefix.value; // https://inegypt.app/
const key = site.indexNowKey.value;

const read = (xml) => new Map([...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, body]) => [
  body.match(/<loc>(.*?)<\/loc>/)[1], body.match(/<lastmod>(.*?)<\/lastmod>/)?.[1] || ""]));

const res = await fetch(base + "sitemap.xml", { signal: AbortSignal.timeout(15000) });
if (!res.ok) throw new Error(`live sitemap: HTTP ${res.status}`);
const live = read(await res.text());
const next = read(fs.readFileSync("_site/sitemap.xml", "utf8"));

const changed = [
  ...[...next].filter(([url, date]) => !live.has(url) || live.get(url) !== date).map(([url]) => url),
  ...[...live.keys()].filter((url) => !next.has(url)),
];
console.log(changed.length ? `IndexNow, ${changed.length} changed:\n${changed.join("\n")}` : "IndexNow: no page changed");

if (changed.length && process.env.GITHUB_OUTPUT) {
  const body = JSON.stringify({ host: new URL(base).host, key, keyLocation: `${base}${key}.txt`, urlList: changed });
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `body=${body}\n`);
}
