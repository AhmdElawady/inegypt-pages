// InEgypt website (Plan 47 §10.1). Source in src/, output in _site/.
// The site address lives in one place: src/_data/facts.json → site.url + site.pathPrefix (§9.5).
import crypto from "node:crypto";
import fs from "node:fs";
import { fillFacts, proPrices } from "./src/_lib/facts-text.js";
import { lastmod } from "./src/_lib/lastmod.js";

const facts = JSON.parse(fs.readFileSync("src/_data/facts.json", "utf8"));
const SITE_URL = facts.site.url.value;            // https://inegypt.app
const PATH_PREFIX = facts.site.pathPrefix.value;  // /

/** Use the App Store Connect campaign URL format once the provider token is configured.
 *  Apple hides campaigns under 5 first-time downloads, so granular tags are grouped into 4 buckets;
 *  remove the bucket map to restore per-page tags later. */
export function appLink(ct) {
  const base = facts.app.appStoreUrl.value;
  if (!ct) return base;
  const bucket = ct.endsWith("_qr") ? "web_qr"
    : ct.includes("guide") ? "web_guides"
    : ct.includes("pro") ? "web_pro"
    : "web_site";
  const pt = facts.app.campaignProviderId_pt.value;
  const link = pt ? new URL(`/app/apple-store/id${facts.app.appStoreId.value}`, base) : new URL(base);
  if (pt) {
    link.searchParams.set("pt", String(pt));
    link.searchParams.set("mt", "8");
  }
  link.searchParams.set("ct", bucket);
  return link.href;
}

export default function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "src/assets/fonts": "assets/fonts" });
  eleventyConfig.addPassthroughCopy({ "src/assets/img": "assets/img" });
  eleventyConfig.addPassthroughCopy({ "src/assets/audio": "assets/audio" });
  eleventyConfig.addPassthroughCopy({ "src/assets/js": "assets/js" });
  eleventyConfig.addPassthroughCopy({ "src/assets/badges": "assets/badges" });
  eleventyConfig.addPassthroughCopy({ "src/assets/logo": "assets/logo" });
  eleventyConfig.addPassthroughCopy({ "src/favicon.ico": "favicon.ico" });
  eleventyConfig.addPassthroughCopy({ "src/app-ads.txt": "app-ads.txt" }); // for app versions before 3.14, which still show ads
  eleventyConfig.addPassthroughCopy({ "src/assets/icons": "assets/icons" });
  eleventyConfig.addPassthroughCopy({ "src/assets/share": "assets/share" });
  eleventyConfig.addPassthroughCopy({ "src/assets/press": "assets/press" });
  eleventyConfig.addPassthroughCopy({ "src/.well-known": ".well-known" });

  // Bundled legal copies are data, not templates.
  eleventyConfig.ignores.add("src/legal/**");
  eleventyConfig.watchIgnores.add("src/assets/img/**");

  eleventyConfig.addGlobalData("siteUrl", SITE_URL);
  eleventyConfig.addGlobalData("pathPrefix", PATH_PREFIX);

  // Cache busting: ?v=<hash of the sources> on site.css and site.js, so a long browser cache never serves an old file.
  const hashOf = (files) => crypto.createHash("sha256").update(files.map((f) => fs.readFileSync(f)).join("")).digest("hex").slice(0, 10);
  const CSS_DIR = "src/_includes/css/";
  eleventyConfig.addGlobalData("assetVersion", () => ({
    css: hashOf(fs.readdirSync(CSS_DIR).filter((f) => f.endsWith(".css")).sort().map((f) => CSS_DIR + f)),
    js: hashOf(["src/assets/js/site.js"]),
    metro: hashOf(["src/assets/js/metro-fare.js"]),
    budget: fs.existsSync("src/assets/js/budget-calc.js") ? hashOf(["src/assets/js/budget-calc.js"]) : "dev",
    driver: fs.existsSync("src/assets/js/driver-card.js") ? hashOf(["src/assets/js/driver-card.js"]) : "dev",
    itinerary: fs.existsSync("src/assets/js/itinerary-check.js") ? hashOf(["src/assets/js/itinerary-check.js"]) : "dev",
    firstDay: fs.existsSync("src/assets/js/first-day.js") ? hashOf(["src/assets/js/first-day.js"]) : "dev",
    tripBudget: fs.existsSync("src/assets/js/trip-budget.js") ? hashOf(["src/assets/js/trip-budget.js"]) : "dev",
  }));

  // Minify the one stylesheet: drop comments and collapse whitespace. Conservative on purpose: spaces around ":" are kept,
  // because ".a :is(.b)" and ".a:is(.b)" are different selectors.
  eleventyConfig.addTransform("minify-css", function (content) {
    if (!this.page.outputPath || !this.page.outputPath.endsWith(".css")) return content;
    return content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{};,>])\s*/g, "$1").replace(/;}/g, "}").trim();
  });

  // Any localized URL can be the input. Keep queries and fragments intact.
  const translations = new Map();
  eleventyConfig.addCollection("i18nPairs", (api) => {
    translations.clear();
    for (const { data: { altUrls } } of api.getAll()) {
      if (!altUrls) continue;
      for (const path of Object.values(altUrls)) translations.set(path, altUrls);
    }
    return [];
  });
  eleventyConfig.addFilter("localUrl", (path, lang) => {
    const base = String(path).split(/[?#]/, 1)[0];
    const urls = translations.get(base);
    return urls && Object.hasOwn(urls, lang) ? urls[lang] + path.slice(base.length) : path;
  });
  // Both outputs use the same default, even for a group without an English edition.
  eleventyConfig.addFilter("alternates", (urls) => {
    const fallback = urls.en || urls[Object.keys(urls).sort()[0]];
    return { ...urls, "x-default": fallback };
  });
  eleventyConfig.addFilter("languageSwitch", (urls, lang, nav) => {
    const preferred = nav.langOtherCode;
    if (!urls || (preferred !== lang && urls[preferred])) return { code: preferred, label: nav.langOther };
    const code = Object.keys(urls).find(key => key !== lang);
    return code && { code, label: new Intl.DisplayNames([code], { type: "language" }).of(code) };
  });
  const LANG_META = [
    { code: "en", label: "English", short: "EN", home: "/" },
    { code: "ar", label: "العربية", short: "AR", home: "/ar/" },
    { code: "ru", label: "Русский", short: "RU", home: "/ru/" },
  ];
  eleventyConfig.addFilter("languageOptions", (altUrls, lang) =>
    LANG_META.map((m) => ({
      code: m.code,
      label: m.label,
      short: m.short,
      href: (altUrls && altUrls[m.code]) || m.home,
      current: m.code === lang,
      fallback: !(altUrls && altUrls[m.code]),
    }))
  );
  eleventyConfig.addFilter("atomText", (atom, lang = "en", atomsRu = null, id = null) => {
    if (!atom) return {};
    const key = atom.id || id;
    if (lang === "ru" && atomsRu && key && atomsRu[key]) return atomsRu[key];
    return atom[lang] || atom.en || {};
  });
  eleventyConfig.addFilter("ogLocale", (lang) => {
    const locale = new Intl.Locale(lang).maximize();
    return locale.language + "_" + locale.region;
  });

  eleventyConfig.addFilter("appLink", appLink);
  eleventyConfig.addFilter("absUrl", (path) => SITE_URL + PATH_PREFIX.replace(/\/$/, "") + path);
  eleventyConfig.addFilter("lastmod", lastmod);
  eleventyConfig.addFilter("json", (v) => JSON.stringify(v));
  eleventyConfig.addFilter("formatNum", (n) => new Intl.NumberFormat("en-US").format(Math.round(Number(n) || 0)));
  // Price text from an atom: "250–500 EGP", "700 EGP", "10–15 %" (never typed by hand, Plan 46 §4.1 rule 3).
  const formatPriceAtom = (a) => {
    if (!a || a.min == null) return "";
    const range = a.min === a.max ? `${a.min}` : `${a.min}–${a.max}`;
    return a.unit === "percent" ? `${range} %` : `${range} ${a.currency || ""}`.trim();
  };
  eleventyConfig.addFilter("priceText", formatPriceAtom);
  // Replace {atom_id} tokens with live formatted prices from atoms.json so summaries, Arabic pages and JSON-LD never drift.
  eleventyConfig.addFilter("fillAtoms", (text, atomsMap) => {
    if (!text || !atomsMap) return text;
    return String(text).replace(/\{([a-z0-9_]+)\}/g, (match, id) => {
      const a = atomsMap[id];
      return a && a.min != null ? formatPriceAtom(a) : match;
    });
  });
  // Specific pricing guidance instead of a blunt Yes/No haggle column.
  eleventyConfig.addFilter("pricingMethod", (atom, lang = "en") => {
    if (!atom) return "";
    if (lang === "ru") {
      if (atom.id === "price_city_taxi_metered") return "Счетчик или приложение";
      if (atom.id === "price_airport_taxi") return "Приложение, счетчик или стоянка";
      if (atom.id === "price_microbus") return "Фиксированный тариф";
      if (atom.evidence === "official") return "Официальный тариф";
      if (atom.evidence === "operator_published") return "Цена оператора";
      if (["price_restaurant_tip", "price_hotel_porter", "price_housekeeping_day", "price_bathroom_attendant"].includes(atom.id)) {
        return "Обычные чаевые";
      }
      if (atom.negotiable) return "Договоритесь заранее";
      return "По меню или прейскуранту";
    }
    const ar = lang === "ar";
    if (atom.id === "price_city_taxi_metered") return ar ? "العداد أو سعر التطبيق" : "Meter or app quote";
    if (atom.id === "price_airport_taxi") return ar ? "التطبيق أو العداد أو الموقف" : "App quote, meter or rank";
    if (atom.id === "price_microbus") return ar ? "أجرة المسار" : "Fixed route fare";
    if (atom.evidence === "official") return ar ? "تعريفة رسمية ثابتة" : "Fixed official tariff";
    if (atom.evidence === "operator_published") return ar ? "سعر معلن من المشغّل" : "Published operator price";
    if (["price_restaurant_tip", "price_hotel_porter", "price_housekeeping_day", "price_bathroom_attendant"].includes(atom.id)) {
      return ar ? "بقشيش معتاد" : "Customary tip";
    }
    if (atom.negotiable) return ar ? "اتفق على السعر أولًا" : "Agree price first";
    return ar ? "حسب القائمة أو السعر المعلن" : "Menu or posted price";
  });
  // "Official" only when the fact itself is official or published by the operator, and the link goes to them. A price range
  // checked against Numbeo, Lonely Planet or Viator is labelled "Source", whatever kind of site the link is.
  eleventyConfig.addFilter("isOfficial", (a) =>
    ["official", "operator_published"].includes(a?.evidence) && ["national_authority", "operator_site"].includes(a?.source?.kind));
  eleventyConfig.addFilter("unitText", (u, lang = "en") => ({
    en: { per_hour: "per hour", per_day: "per day", percent: "of the bill" },
    ar: { per_hour: "في الساعة", per_day: "في اليوم", percent: "من الحساب" },
    ru: { per_hour: "в час", per_day: "в день", percent: "от счета" } }[lang] || {})[u] || "");
  // Metro fare bands parsed from the published atom's own note ("1–9 stations: 10 · 10–16: 12 · …").
  eleventyConfig.addFilter("fareBands", (note) => {
    const bands = [...String(note).matchAll(/(\d+)(?:–(\d+)|\+)(?: stations)?: (\d+)/g)]
      .map(([, from, to, fare]) => ({ from: Number(from), to: to ? Number(to) : null, fare: Number(fare) }));
    if (bands.length !== 4 || bands.some((b, i) => b.from !== (i ? bands[i - 1].to + 1 : 1)
        || (b.to == null ? i !== bands.length - 1 : b.to < b.from) || b.fare <= 0)) {
      throw new Error("Review the published metro fare bands before building");
    }
    return bands;
  });
  // Price atoms for the price guide, grouped by topic, without the ones kept off the site (facts.knowledge.notForTheSite).
  eleventyConfig.addFilter("priceGroups", (atoms, groups, exclude = []) => {
    const off = new Set(exclude);
    return groups.map((g) => ({ ...g, rows: Object.entries(atoms)
      .filter(([id, a]) => a.kind === "price" && a.topic === g.topic && a.siteUsable && !off.has(id))
      .sort((x, y) => (x[1].rank ?? 999) - (y[1].rank ?? 999))
      .map(([id, a]) => ({ id, ...a })) })).filter((g) => g.rows.length);
  });
  // Guide cards. Arabic pages link to the Arabic guide when index[slug].ar exists, otherwise to the English one, marked as such.
  const fillTextAtoms = (text, atomsMap) => {
    if (!text || !atomsMap) return text;
    return String(text).replace(/\{([a-z0-9_]+)\}/g, (match, id) => {
      const a = atomsMap[id];
      return a && a.min != null ? formatPriceAtom(a) : match;
    });
  };
  const guideCard = (s, g, lang, atomsMap) => {
    if (lang !== "en" && g[lang]) {
      return { href: `/${lang}/guides/${s}/`, title: g[lang].title, meta: fillTextAtoms(g[lang].short, atomsMap) };
    }
    const enSuffix = lang === "ar" ? " · بالإنجليزية" : lang === "ru" ? " · на английском" : "";
    return { href: `/guides/${s}/`, title: g.title, meta: fillTextAtoms(g.short, atomsMap) + enSuffix, lang: lang === "en" ? "" : "en" };
  };
  eleventyConfig.addFilter("relatedGuides", (slugs, index, lang = "en", atomsMap = null) => slugs.map((s) => guideCard(s, index[s], lang, atomsMap)));
  eleventyConfig.addFilter("priceIds", (groups) => groups.flatMap((g) => g.rows.map((r) => r.id)));
  eleventyConfig.addFilter("guideList", (index, lang = "en", atomsMap = null) => Object.entries(index).filter(([k]) => !k.startsWith("_"))
    .map(([s, g]) => guideCard(s, g, lang, atomsMap)).sort((a, b) => (a.lang ? 1 : 0) - (b.lang ? 1 : 0)));
  eleventyConfig.addFilter("maxDate", (ids, atoms) => ids.map((id) => atoms[id]?.lastVerifiedAt).filter(Boolean).sort().pop());
  // "{cities}" / "{monthly}" style tokens and the Pro price phrase come from src/_lib/facts-text.js (facts.json).
  eleventyConfig.addFilter("fillFacts", fillFacts);
  eleventyConfig.addFilter("proPrices", (lang) => proPrices(lang));
  // "2026-08-21" → "Aug 2026" (en) / "أغسطس 2026" (ar) / "авг. 2026 г." (ru)
  const fmt = {
    en: new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }),
    ar: new Intl.DateTimeFormat("ar-EG-u-nu-latn", { month: "short", year: "numeric", timeZone: "UTC" }),
    ru: new Intl.DateTimeFormat("ru-RU", { month: "short", year: "numeric", timeZone: "UTC" }),
  };
  eleventyConfig.addFilter("monthYear", (iso, lang = "en") => (iso ? (fmt[lang] || fmt.en).format(new Date(iso + "T00:00:00Z")) : ""));

  // Icon from the generated external sprite (scripts/build-icons.mjs → assets/icons/sprite.svg, cached once).
  const iconVersion = hashOf(["scripts/build-icons.mjs", "package-lock.json"]);
  eleventyConfig.addShortcode("icon", (name, label = "") => {
    const a11y = label ? `role="img" aria-label="${label}"` : `aria-hidden="true" focusable="false"`;
    return `<svg class="icon" ${a11y}><use href="${PATH_PREFIX}assets/icons/sprite.svg?v=${iconVersion}#i-${name}"></use></svg>`;
  });

  return {
    dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
    pathPrefix: PATH_PREFIX,
    templateFormats: ["njk", "11ty.js", "md"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
  };
}
