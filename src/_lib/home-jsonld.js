// Home page structured data for one language (Plan 47 §9.1): SoftwareApplication + WebSite + FAQPage.
// Values come from facts.json and the visible FAQ copy, word for word. No aggregateRating (§6.1).
import fs from "node:fs";
import { fillFacts } from "./facts-text.js";
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const LANGS = { English: "en", Arabic: "ar", German: "de", French: "fr", Spanish: "es", Italian: "it", Russian: "ru", Turkish: "tr", "Chinese (Simplified)": "zh-Hans" };

export function homeJsonld(lang) {
  const facts = read("../_data/facts.json");
  const factsRu = lang === "ru" ? read("../_data/factsRu.json") : null;
  const home = read(`../_data/home/${lang}.json`);
  const base = facts.site.url.value + facts.site.pathPrefix.value;
  const pageUrl = lang === "en" ? base : `${base}${lang}/`;
  const desc = facts.sentence[lang] || (factsRu && factsRu.sentence) || facts.sentence.en;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication", "@id": base + "#app",
        name: facts.app.name.value,
        softwareVersion: "3.14",
        description: desc, applicationCategory: "TravelApplication", operatingSystem: "iOS 18 or later",
        url: pageUrl, downloadUrl: facts.app.appStoreUrl.value,
        image: base + "assets/logo/icon-1024.png",
        screenshot: [
          base + "assets/img/screens/trip-dashboard-light-framed-540.webp",
          base + "assets/img/screens/route-result-light-framed-540.webp",
          base + "assets/img/screens/situations-light-framed-540.webp",
          base + "assets/img/screens/ipad-plan-light-framed-720.webp"
        ],
        sameAs: [facts.app.appStoreUrl.value, facts.site.social.instagram.value, facts.site.social.facebook.value],
        inLanguage: facts.app.languages.value.map((l) => LANGS[l]).filter(Boolean),
        featureList: [...facts.free.value, ...facts.paid.value],
        // Prices come from facts.json (US App Store), so the structured data never drifts from the page.
        offers: [
          { "@type": "Offer", price: "0", priceCurrency: "USD", description: "Free download. Unlimited online routes, Bring your plan, fair prices, Scam Shield and offline emergency numbers." },
          ...[
            [facts.prices.proMonthly.value, "InEgypt Pro Monthly (renews monthly, cancel anytime)."],
            [facts.prices.proYearly.value, "InEgypt Pro Yearly (Family Sharing included)."],
            [facts.prices.tripPass.value, "InEgypt Pro 14-day Trip Pass (one payment, no renewal)."],
            [facts.prices.lifetime.value, "InEgypt Pro Lifetime (one payment, Family Sharing included)."],
          ].map(([price, description]) => ({ "@type": "Offer", price: String(price).replace(/[^\d.]/g, ""), priceCurrency: "USD", description })),
        ],
        author: { "@type": "Person", name: "Ahmed Elawady" },
      },
      { "@type": "WebSite", "@id": pageUrl + "#site", url: pageUrl, name: facts.app.name.value, inLanguage: lang },
      { "@type": "FAQPage", inLanguage: lang, mainEntity: home.faq.items.map((it) => ({ "@type": "Question", name: it.q,
          acceptedAnswer: { "@type": "Answer", text: fillFacts(it.a) + (it.link ? " " + it.link.text : "") } })) },
    ],
  };
}
