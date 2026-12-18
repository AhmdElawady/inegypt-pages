// <lastmod> for sitemap.xml: the day a page's own text or facts last changed, never the build day.
// Search engines stop trusting the date when every page changes on every publish, so shared layout, CSS and template edits do not count.
// Sources: the last commit of the files that hold the page's text, the guide's updatedOn, and the newest check date of its facts.
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

// A shallow clone gives every file the date of the newest commit. Then no date is better than a wrong one
// (pages.yml checks out with fetch-depth: 0 for this reason).
let history;
const hasHistory = () => {
  if (history === undefined) {
    try { history = git("rev-parse", "--is-shallow-repository") === "false"; } catch { history = false; }
  }
  return history;
};

/** Files that hold the text of one page. */
function textFiles(item) {
  if (/^\/(privacy|terms)\.html$/.test(item.url)) return [`src/legal/${item.url.slice(1, -5)}.bundled.html`];
  const input = item.inputPath.replace(/^\.\//, "");
  const lang = item.data.lang || "en";
  const prefix = input.startsWith(`src/${lang}/`) ? `src/${lang}/` : "src/";
  const name = input.slice(prefix.length).replace(/\.njk$/, "");
  if (name === "guides/cairo-metro-fare-calculator") {
    return [input, "src/_includes/pages/metro-calculator.njk", "src/_data/metro.json",
      "src/_data/atoms.json", "src/assets/js/metro-fare.js"];
  }
  const data = {
    "index": `src/_data/home/${lang}.json`,
    "support": "src/_data/support.json",
    "whats-new": "src/_data/releases.json",
    "guides/index": "src/_data/guideIndex.json",
  }[name] || `src/_data/${name}/${lang}.json`;
  return [input, data].filter((f) => fs.existsSync(f));
}

/** "2026-12-12", or "" when the date is not known. `item` is an entry of collections.all. */
export function lastmod(item) {
  if (!hasHistory()) return "";
  const committed = git("log", "-1", "--format=%cs", "--", ...textFiles(item));
  if (!committed) return "";
  const { atoms, atomIds, atomIdsFrom, guideIndex, priceGuideExclude } = item.data;
  const facts = atoms?.atoms || {};
  const ids = atomIdsFrom === "prices"
    ? Object.keys(facts).filter((id) => facts[id].kind === "price" && facts[id].siteUsable && !(priceGuideExclude || []).includes(id))
    : atomIds || [];
  const updatedOn = item.url.includes("/guides/") ? guideIndex?.[item.fileSlug]?.updatedOn : undefined;
  return [committed, updatedOn, item.data.updatedOn, ...ids.map((id) => facts[id]?.lastVerifiedAt)].filter(Boolean).sort().pop();
}
