// FAQPage data for /support.html, word for word from the visible questions, using full 3.14 facts expansion.
import fs from "node:fs";
import { fillFacts } from "./_lib/facts-text.js";
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const support = read("./_data/support.json"), home = read("./_data/home/en.json");
export default {
  jsonld: {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: "en",
    mainEntity: [...support.extra, ...home.faq.items].map((it) => ({
      "@type": "Question",
      name: it.q,
      acceptedAnswer: { "@type": "Answer", text: fillFacts(it.a) + (it.link ? " " + it.link.text : "") },
    })),
  },
};
