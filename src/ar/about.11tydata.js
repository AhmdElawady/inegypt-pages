// Arabic About page structured data: same AboutPage, app, and maker as src/about.11tydata.js, in Arabic.
import fs from "node:fs";
const facts = JSON.parse(fs.readFileSync(new URL("../_data/facts.json", import.meta.url), "utf8"));
const base = facts.site.url.value + facts.site.pathPrefix.value;
export default {
  jsonld: {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    url: base + "ar/about/",
    name: "عن InEgypt",
    inLanguage: "ar",
    about: {
      "@type": "SoftwareApplication",
      "@id": base + "#app",
      name: facts.app.name.value,
      softwareVersion: "3.14",
      applicationCategory: "TravelApplication",
      operatingSystem: "iOS 18 or later",
      downloadUrl: facts.app.appStoreUrl.value,
      sameAs: [facts.app.appStoreUrl.value, facts.site.social.instagram.value, facts.site.social.facebook.value],
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    author: {
      "@type": "Person",
      name: "Ahmed Elawady",
      alternateName: "أحمد العوضي",
      description: "مؤسّس ومطوّر مستقل في مصر، صانع InEgypt",
    },
  },
};
