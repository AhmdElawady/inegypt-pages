// Run after npm run build. Verifies Cairo First-Day Budget Calculator math, shared-cost rules,
// tip scoping, manual FX conversion, and both built EN/AR pages.
import assert from "node:assert/strict";
import fs from "node:fs";
import { calculateBudget, formatSummary, normalizeCurrencyCode } from "../src/assets/js/budget-calc.js";

function loadPageData(prefix) {
  const html = fs.readFileSync(`_site/${prefix}guides/egypt-prices/index.html`, "utf8");
  assert.ok(html.includes('id="budget-calculator"'), `${prefix} missing #budget-calculator`);
  for (const topic of ["transport", "food", "money", "attractions"]) {
    assert.ok(html.includes(`id="prices-${topic}"`), `${prefix} missing #prices-${topic}`);
    assert.ok(html.includes(`href="#prices-${topic}"`), `${prefix} missing jump link to #prices-${topic}`);
  }
  assert.ok(html.includes("520–1,260 EGP"), `${prefix} missing no-JS baseline total 520–1,260 EGP`);
  assert.ok(html.includes("260–630 EGP"), `${prefix} missing no-JS per-person 260–630 EGP`);
  assert.ok(!/Haggle\?|فصال؟/.test(html), `${prefix} still has old Haggle? column`);
  const raw = html.match(/<script id="budget-data" type="application\/json">(.+?)<\/script>/)?.[1];
  assert.ok(raw, `${prefix} missing #budget-data`);
  return JSON.parse(raw);
}

const enData = loadPageData("");
const arData = loadPageData("ar/");
const ruData = loadPageData("ru/");
const atomsRu = JSON.parse(fs.readFileSync("src/_data/atomsRu.json", "utf8"));
assert.equal(enData.items.length, arData.items.length);
assert.equal(enData.items.length, ruData.items.length);
// Every single Russian Cairo item title must be Cyrillic and match atomsRu.json (zero English fallbacks).
for (const item of ruData.items) {
  assert.ok(/[а-яё]/i.test(item.title), `Cairo RU item ${item.id} fell back to non-Cyrillic title: ${item.title}`);
  assert.equal(item.title, atomsRu[item.id].title, `Cairo RU item ${item.id} mismatch vs atomsRu.json`);
}
const ruBase = calculateBudget(ruData.items, { travelers: 2, tipMin: 10, tipMax: 15 });
const ruSummary = formatSummary(ruBase, ruData, { travelers: 2, fxCode: "USD" });
assert.ok(/[а-яё]/i.test(ruSummary) && ruSummary.includes(atomsRu.price_airport_taxi.title), "Copied RU budget summary must contain Cyrillic item names");

// 1. Default 2-adult arrival preset: 1 car (200–500) + 2 meals (300–700) + 2 water (20–60) = 520–1,260
const base = calculateBudget(enData.items, { travelers: 2, tipMin: 10, tipMax: 15 });
assert.deepEqual(base.total, { min: 520, max: 1260 });
assert.deepEqual(base.perPerson, { min: 260, max: 630 });
assert.equal(base.tip.active, false);
assert.equal(base.converted, null);

// 2. Increasing travelers from 2 -> 4 MUST NOT multiply shared airport car!
const four = calculateBudget(enData.items, { travelers: 4, tipMin: 10, tipMax: 15 });
const carLine = four.lines.find((l) => l.id === "price_airport_taxi");
assert.equal(carLine.count, 1);
assert.deepEqual({ min: carLine.min, max: carLine.max }, { min: 200, max: 500 });
// Meals: 4 * (150–350) = 600–1,400; Water: 4 * (10–30) = 40–120; Total: 840–2,020
assert.deepEqual(four.total, { min: 840, max: 2020 });
assert.deepEqual(four.perPerson, { min: 210, max: 505 });

// 3. Adding Giza Plateau entry (exact 700 EGP per person), metro (per person), SIM card (per item, NOT multiplied)
const extras = calculateBudget(enData.items, {
  travelers: 2,
  quantities: {
    price_airport_taxi: 1,
    price_local_restaurant: 1,
    price_bottled_water: 1,
    price_giza_plateau_area_entry_foreign_adult: 1,
    price_metro_single_journey: 2,
    price_sim_card_tourist: 1,
  },
  includeTip: true,
  tipMin: 10,
  tipMax: 15,
});
// Food subtotal is ONLY local restaurant (300–700). Tip = 10% of 300 (30) to 15% of 700 (105).
assert.deepEqual(extras.food, { min: 300, max: 700 });
assert.deepEqual({ min: extras.tip.min, max: extras.tip.max }, { min: 30, max: 105 });
const simLine = extras.lines.find((l) => l.id === "price_sim_card_tourist");
assert.equal(simLine.count, 1);
const gizaLine = extras.lines.find((l) => l.id === "price_giza_plateau_area_entry_foreign_adult");
assert.equal(gizaLine.count, 2);
assert.equal(gizaLine.min, 1400);
assert.equal(gizaLine.max, 1400);
// Total = 520–1260 + 1400–1400 + 40–80 + 200–600 + 30–105 = 2190–3445
assert.deepEqual(extras.total, { min: 2190, max: 3445 });

// 4. Manual currency conversion (fxRate = 50 divides cleanly; 0 or negative yields null)
const fx = calculateBudget(enData.items, { travelers: 2, fxRate: 50 });
assert.equal(fx.converted.min, 10.4);
assert.equal(fx.converted.max, 25.2);
assert.equal(calculateBudget(enData.items, { travelers: 2, fxRate: 0 }).converted, null);
assert.equal(calculateBudget(enData.items, { travelers: 2, fxRate: -5 }).converted, null);

// 5. Summary text includes URL, total, exclusions, and check date
const text = formatSummary(base, enData, { travelers: 2, fxCode: "USD" });
assert.ok(text.includes("520–1,260 EGP"));
assert.ok(text.includes("https://inegypt.app/guides/egypt-prices/#budget-calculator"));
assert.ok(text.includes(enData.copy.exclusions));

// 6. Giza & GEM sightseeing day estimator (reuses the same engine on EN, AR & RU pages)
for (const prefix of ["", "ar/", "ru/"]) {
  const gHtml = fs.readFileSync(`_site/${prefix}guides/gem-and-pyramids/index.html`, "utf8");
  assert.ok(gHtml.includes('id="giza-cost-calculator"'), `${prefix} missing #giza-cost-calculator`);
  assert.ok(gHtml.includes("1,470–1,610 EGP"), `${prefix} missing Giza no-JS total 1,470–1,610 EGP`);
  assert.ok(gHtml.includes("tickets.gem.eg"), `${prefix} missing GEM exclusion reference`);
  const gRaw = gHtml.match(/<script id="budget-data" type="application\/json">(.+?)<\/script>/)?.[1];
  assert.ok(gRaw, `${prefix} missing Giza #budget-data`);
  const gData = JSON.parse(gRaw);
  if (prefix === "ru/") {
    for (const item of gData.items) {
      assert.ok(/[а-яё]/i.test(item.title), `Giza RU item ${item.id} fell back to non-Cyrillic title: ${item.title}`);
      assert.equal(item.title, atomsRu[item.id].title, `Giza RU item ${item.id} mismatch vs atomsRu.json`);
    }
  }
  const gBase = calculateBudget(gData.items, { travelers: 2 });
  assert.deepEqual(gBase.total, { min: 1470, max: 1610 });
  assert.deepEqual(gBase.perPerson, { min: 735, max: 805 });
  const gFour = calculateBudget(gData.items, { travelers: 4 });
  const gTaxi = gFour.lines.find((l) => l.id === "price_city_taxi_metered");
  assert.equal(gTaxi.count, 1, "Shared Giza taxi must not scale with traveler count");
  assert.deepEqual(gFour.total, { min: 2890, max: 3070 });

  // 6b. Upgraded Giza & GEM estimator: categories, custom ticket quotes & unknown disclosure.
  assert.ok(gHtml.includes('href="#timed-plans"'), `${prefix} missing #timed-plans link in Giza estimator`);
  assert.equal(gData.categories.length, 3, `${prefix} expected 3 traveler categories`);
  assert.equal(gData.customTickets.length, 2, `${prefix} expected 2 custom tickets (GEM + pyramid interior)`);
  if (prefix === "ru/") {
    for (const c of gData.categories) assert.ok(/[а-яё]/i.test(c.label), `RU category not Cyrillic: ${c.label}`);
    for (const t of gData.customTickets) assert.ok(/[а-яё]/i.test(t.title), `RU custom ticket not Cyrillic: ${t.title}`);
  }
  const gUnknown = calculateBudget(gData.items, {
    travelers: 2,
    category: "foreign_adult",
    categoryTicketId: gData.categoryTicketId,
    customTickets: gData.customTickets,
    customQuotes: {},
  });
  assert.equal(gUnknown.unknowns.length, 2, "Default Giza estimate must disclose GEM + pyramid interior as unknown");
  const gWithGem = calculateBudget(gData.items, {
    travelers: 2,
    category: "foreign_adult",
    categoryTicketId: gData.categoryTicketId,
    customTickets: gData.customTickets,
    customQuotes: { gem_ticket: "1200" },
  });
  assert.deepEqual(gWithGem.total, { min: 3870, max: 4010 }); // 1470–1610 + (1200 * 2)
  assert.equal(gWithGem.unknowns.length, 1, "Adding GEM quote should leave only pyramid interior unknown");
  const gStudent = calculateBudget(gData.items, {
    travelers: 2,
    category: "foreign_student",
    categoryTicketId: gData.categoryTicketId,
    categoryQuote: "",
    customTickets: gData.customTickets,
    customQuotes: {},
  });
  // Removes verified 700*2=1400 EGP adult entry and adds Giza Plateau to unknowns!
  assert.deepEqual(gStudent.total, { min: 70, max: 210 });
  assert.equal(gStudent.unknowns.length, 3);
  const gStudentQuoted = calculateBudget(gData.items, {
    travelers: 2,
    category: "foreign_student",
    categoryTicketId: gData.categoryTicketId,
    categoryQuote: "350",
    customTickets: gData.customTickets,
    customQuotes: {},
  });
  assert.deepEqual(gStudentQuoted.total, { min: 770, max: 910 }); // 70–210 + (350 * 2)
  assert.equal(gStudentQuoted.unknowns.length, 2);
}

// 7. Emergency card Russian text + all 10 numbers inside data-copy-text across EN/AR/RU.
const expectedNums = ["112", "122", "123", "180", "126", "19654", "128", "129", "121", "15496"];
for (const prefix of ["", "ar/", "ru/"]) {
  const eHtml = fs.readFileSync(`_site/${prefix}guides/egypt-emergency-numbers/index.html`, "utf8");
  const copyAttr = eHtml.match(/data-copy-text="([^"]+)"/)?.[1] || "";
  for (const num of expectedNums) {
    assert.ok(copyAttr.includes(num), `${prefix} emergency data-copy-text missing ${num}`);
  }
  if (prefix === "ru/") {
    for (const name of ["Полиция", "Скорая помощь", "Туристическая полиция"]) {
      assert.ok(eHtml.includes(name), `RU emergency page missing "${name}"`);
    }
  }
}

// 8. llms.txt & llms-full.txt must have zero unresolved {price_...} or {enr...} placeholders.
for (const f of ["_site/llms.txt", "_site/llms-full.txt"]) {
  const txt = fs.readFileSync(f, "utf8");
  assert.ok(!/\{(?:price_|enr)[a-z0-9_]*\}/i.test(txt), `${f} contains unresolved placeholder`);
}

// 9. Currency code normalization (Russian РУБ / symbols) & exact per-person FX rounding.
assert.equal(normalizeCurrencyCode("РУБ"), "RUB");
assert.equal(normalizeCurrencyCode("руб."), "RUB");
assert.equal(normalizeCurrencyCode("₽"), "RUB");
assert.equal(normalizeCurrencyCode("ЕВРО"), "EUR");
assert.equal(normalizeCurrencyCode("USD"), "USD");
assert.equal(normalizeCurrencyCode(""), "USD");
const fxRub = calculateBudget(ruData.items, { travelers: 3, fxRate: 0.5 });
assert.equal(fxRub.converted.min, +((fxRub.total.min) / 0.5).toFixed(2));
assert.equal(fxRub.converted.perPersonMin, +((fxRub.total.min / 3) / 0.5).toFixed(2));
const ruRubSummary = formatSummary(fxRub, ruData, { travelers: 3, fxCode: "РУБ" });
assert.ok(ruRubSummary.includes("RUB") && !ruRubSummary.includes("USD"), `Expected RUB in summary, got: ${ruRubSummary}`);

// 10. Zero em dashes in atoms.json & atomsRu.json.
for (const f of ["src/_data/atoms.json", "src/_data/atomsRu.json"]) {
  assert.ok(!fs.readFileSync(f, "utf8").includes("\u2014"), `${f} must not contain em dash`);
}

// 11. Downloadable PNG emergency card data & Guides Hub multilingual search aliases.
for (const prefix of ["", "ar/", "ru/"]) {
  const eHtml = fs.readFileSync(`_site/${prefix}guides/egypt-emergency-numbers/index.html`, "utf8");
  assert.ok(eHtml.includes("data-download-emergency-png"), `${prefix} missing PNG card download button`);
  assert.ok(eHtml.includes('id="emergency-card-data"'), `${prefix} missing #emergency-card-data`);
}
const hubHtml = fs.readFileSync("_site/guides/index.html", "utf8");
for (const term of ["GEM", "SIM", "Giza tickets", "7 days"]) {
  assert.ok(hubHtml.includes(term), `Guides hub missing search alias "${term}"`);
}
const dHtml = fs.readFileSync("_site/guides/cairo-airport-to-city/index.html", "utf8");
assert.ok(dHtml.includes("driver-card__print-note"), "Driver card missing print-only note");

// 12. Currency preset selector in budget-calc.js & instant search results positioned before quick tools.
const budgetJs = fs.readFileSync("src/assets/js/budget-calc.js", "utf8");
for (const cur of ["USD", "EUR", "GBP", "RUB", "SAR"]) {
  assert.ok(budgetJs.includes(`"${cur}"`), `budget-calc.js missing FX preset ${cur}`);
}
for (const prefix of ["", "ar/", "ru/"]) {
  const h = fs.readFileSync(`_site/${prefix}guides/index.html`, "utf8");
  const resIdx = h.indexOf("data-hub-search-results");
  const quickIdx = h.indexOf("hub-quick-tools");
  assert.ok(resIdx > 0 && quickIdx > resIdx, `${prefix} guides hub must render instant search results before quick tools`);
}
assert.ok(fs.readFileSync("src/assets/js/site.js", "utf8").includes('el.matches("a[href]")'), "site.js must handle anchor .guide-card elements in instant search");
const ruHubHtml = fs.readFileSync("_site/ru/guides/index.html", "utf8");
for (const term of ["seven days", "пирамида", "сим-карта"]) {
  assert.ok(hubHtml.includes(term) || ruHubHtml.includes(term), `Guides hub missing search alias "${term}"`);
}
assert.ok(fs.readFileSync("_site/guides/apps-for-egypt/index.html", "utf8").includes('id="sim-esim"'), "apps-for-egypt missing #sim-esim comparison");
assert.ok(fs.readFileSync("_site/ru/guides/apps-for-egypt/index.html", "utf8").includes('id="sim-esim"'), "RU apps-for-egypt missing #sim-esim comparison");

console.log(`Budget calculator: Cairo arrival (${enData.items.length} items), Giza day (8 items), RU translations, RUB normalization, emergency PNG/10-number copy, hub aliases, FX presets, instant results & llms.txt checks passed.`);
