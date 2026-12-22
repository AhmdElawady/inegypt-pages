// Run after npm run build. Verifies Multi-day Egypt Trip Budget Calculator math,
// style scaling, shared-cost rules, separate USD visa, RUB FX, Russian Cyrillic titles, offline HTML, and CSV export.
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildArrivalPlan } from "../src/assets/js/first-day.js";
import { importArrivalPlan, arrivalPlanChanged, calculateTripBudget, buildTripOfflineHtml, buildTripCsv, formatTripText } from "../src/assets/js/trip-budget.js";

function loadData(prefix) {
  const html = fs.readFileSync(`_site/${prefix}guides/egypt-trip-budget-calculator/index.html`, "utf8");
  assert.ok(!/<section[^>]*id="trip-budget-form"[^>]*\bhidden\b/.test(html), `${prefix} #trip-budget-form must not be hidden`);
  assert.ok(!/<section[^>]*id="trip-budget-output"[^>]*\bhidden\b/.test(html), `${prefix} #trip-budget-output must not be hidden`);
  const raw = html.match(/<script id="trip-budget-data" type="application\/json">(.+?)<\/script>/)?.[1];
  assert.ok(raw, `${prefix} missing #trip-budget-data`);
  return JSON.parse(raw);
}

const en = loadData("");
const ar = loadData("ar/");
const ru = loadData("ru/");

// 1. All Russian atom titles must be Cyrillic (zero English fallbacks).
for (const a of ru.atoms) {
  assert.ok(/[а-яё]/i.test(a.title), `RU atom ${a.id} title not Cyrillic: ${a.title}`);
}
assert.equal(en.atoms.length, ar.atoms.length);
assert.equal(en.atoms.length, ru.atoms.length);

// 2. Default 7-day, 2-adult, mid-range Cairo+Luxor+Aswan keeps Visa USD separate & flags unknowns.
const base = calculateTripBudget(en, { days: 7, adults: 2, children: 0, style: "midrange", cities: ["cairo", "luxor", "aswan"] });
assert.equal(base.nights, 6);
assert.equal(base.visaUsd, 60);
assert.ok(base.total.min > 0 && base.total.max > base.total.min);
assert.equal(base.unknowns.length, 2, "Default should flag Accommodation + Intercity transport");

// 3. Adding hotelNight: 3000 adds exact 6 * 3000 = 18000 EGP (NOT multiplied by travelers) and clears Accommodation unknown.
const withHotel = calculateTripBudget(en, { days: 7, adults: 2, children: 0, style: "midrange", cities: ["cairo", "luxor", "aswan"], hotelNight: "3000" });
assert.equal(withHotel.total.min - base.total.min, 18000);
assert.equal(withHotel.total.max - base.total.max, 18000);
assert.equal(withHotel.unknowns.length, 1);

// 4. Travel style ordering: budget < midrange < comfort.
const b = calculateTripBudget(en, { days: 7, adults: 2, style: "budget", cities: ["cairo", "luxor", "aswan"] });
const m = calculateTripBudget(en, { days: 7, adults: 2, style: "midrange", cities: ["cairo", "luxor", "aswan"] });
const c = calculateTripBudget(en, { days: 7, adults: 2, style: "comfort", cities: ["cairo", "luxor", "aswan"] });
assert.ok(b.total.min < m.total.min && m.total.min < c.total.min, `Expected budget < midrange < comfort, got ${b.total.min}, ${m.total.min}, ${c.total.min}`);

// 5. Scaling adults 2 -> 4 does NOT multiply shared airport taxi, housekeeping, or hotelNight.
const four = calculateTripBudget(en, { days: 7, adults: 4, style: "midrange", cities: ["cairo", "luxor", "aswan"], hotelNight: "3000" });
assert.equal(four.lines.find((l) => l.id === "price_airport_taxi").count, 1);
assert.equal(four.lines.find((l) => l.id === "price_housekeeping_day").count, 6);
assert.equal(four.lines.find((l) => l.id === "hotel").min, 18000);
assert.equal(four.visaUsd, 120);

// 6. Red Sea flags transfers/excursions until quote entered.
const rs = calculateTripBudget(en, { days: 7, adults: 2, cities: ["red_sea"] });
assert.ok(rs.unknowns.some((u) => /Red Sea/i.test(u)));

// 7. Russian РУБ normalization + exact per-person FX rounding + plain-text brief.
const ruFx = calculateTripBudget(ru, { days: 7, adults: 3, style: "midrange", cities: ["cairo", "luxor", "aswan"], fxCode: "РУБ", fxRate: "0.5" });
assert.equal(ruFx.converted.code, "RUB");
assert.equal(ruFx.converted.perPersonMin, +((ruFx.total.min / 3) / 0.5).toFixed(2));
const brief = formatTripText(ruFx, ru);
assert.ok(brief.includes("RUB") && !brief.includes("USD)") && brief.includes("90 USD"));

// 8. Offline HTML (zero external assets) & CSV (UTF-8 BOM).
const htmlOut = buildTripOfflineHtml(base, en);
assert.ok(!/<link\b/i.test(htmlOut) && !/<script\s+src=/i.test(htmlOut), "Offline HTML must have zero external assets");
assert.ok(htmlOut.includes("+ 60 USD"));
const csvOut = buildTripCsv(base, en);
assert.ok(csvOut.startsWith("\uFEFF"), "CSV must start with UTF-8 BOM");
assert.ok(csvOut.includes('"Total"') && csvOut.includes('"Visa (USD)"') && csvOut.includes('"Currency"') && csvOut.includes('"USD"'));
assert.ok(!/Min \(EGP\)/.test(csvOut.split("\n")[0]), "CSV header must not hardcode (EGP) when USD visa row is present");

// 8b. Cairo days assumption & family caveat in ALL 3 exports.
const fam = calculateTripBudget(en, { days: 7, adults: 2, children: 1, style: "budget", cities: ["cairo", "luxor", "aswan"] });
assert.equal(fam.cairoDays, 2, "7-day 3-city trip must default to 2 Cairo days, not 7");
assert.equal(fam.lines.find((l) => l.id === "price_metro_single_journey").count, 12, "3 travelers * 2 Cairo days * 2 rides = 12, not 42");
for (const out of [formatTripText(fam, en), buildTripOfflineHtml(fam, en), buildTripCsv(fam, en)]) {
  assert.ok(/children|youth|child/i.test(out), "Family export missing child ticket caveat");
}

// 9. Guides hub links to Multi-day Trip Budget on EN/AR/RU, and AR/RU have zero English placeholder leaks.
for (const prefix of ["", "ar/", "ru/"]) {
  const hub = fs.readFileSync(`_site/${prefix}guides/index.html`, "utf8");
  assert.ok(hub.includes(`/${prefix}guides/egypt-trip-budget-calculator/`), `${prefix} guides hub missing trip budget link`);
  const html = fs.readFileSync(`_site/${prefix}guides/egypt-trip-budget-calculator/index.html`, "utf8");
  for (const cur of ["USD", "EUR", "GBP", "RUB", "SAR"]) {
    assert.ok(html.includes(`data-tb-fx-preset="${cur}"`), `${prefix} trip budget missing FX preset ${cur}`);
  }
  if (prefix) {
    assert.ok(!html.includes('placeholder="e.g. 50"'), `${prefix} trip budget leaked English FX placeholder`);
  }
}

// 10. RU & AR text briefs, CSV and offline HTML contain zero hardcoded English "nights", raw "midrange", "Offline Trip Budget", or English CSV headers.
for (const [label, data] of [["ar", ar], ["ru", ru]]) {
  const p = calculateTripBudget(data, { days: 7, adults: 2, style: "midrange", cities: ["cairo", "luxor"], hotelNight: "3000" });
  const t = formatTripText(p, data);
  const h = buildTripOfflineHtml(p, data);
  const cOut = buildTripCsv(p, data);
  assert.ok(!/\bnights\b/i.test(t) && !/\bnights\b/i.test(h), `${label} leaked English 'nights'`);
  assert.ok(!t.includes("midrange") && !h.includes("midrange"), `${label} leaked raw 'midrange' style id`);
  assert.ok(!h.includes("Offline Trip Budget"), `${label} leaked English 'Offline Trip Budget'`);
  assert.ok(!cOut.split("\n")[0].includes('"Category"'), `${label} CSV leaked English header row`);
}

// 11. English singularization & pace warning + imported arrival transfer deduplication.
const oneDay = calculateTripBudget(en, { days: 1, adults: 1, children: 1, cities: ["cairo", "luxor", "aswan"] });
assert.equal(oneDay.daysWord, "day");
assert.equal(oneDay.travelersText, "1 adult + 1 child");
assert.ok(oneDay.paceWarning.length > 0, "1 day across 3 cities must show pace warning");
const impCai = calculateTripBudget(en, { days: 3, adults: 2, cities: ["cairo"], arrivalTransfer: { airportId: "cai", amount: 650, label: "CAI → Giza" } });
assert.equal(impCai.lines.filter((l) => l.id === "price_airport_taxi").length, 0, "Imported CAI transfer must not double-count default airport taxi");
assert.equal(impCai.lines.find((l) => l.id === "arrival_transfer").min, 650);

// 12. llms-full.txt includes Free Web Travel Tools.
const llmsFull = fs.readFileSync("_site/llms-full.txt", "utf8");
for (const slug of ["first-day-in-egypt", "egypt-trip-budget-calculator", "cairo-metro-fare-calculator"]) {
  assert.ok(llmsFull.includes(slug), `llms-full.txt missing tool ${slug}`);
}

console.log("Multi-day trip budget: EN/AR/RU markup, RU Cyrillic checks, localization, style scaling, shared-cost rules, USD visa, RUB FX, offline HTML, CSV & llms-full passed.");

// 13. The planner and the budget must agree after a reload or change of locale.
let transferCases = 0;
for (const [prefix, data] of [["", en], ["ar/", ar], ["ru/", ru]]) {
  const html = fs.readFileSync(`_site/${prefix}guides/first-day-in-egypt/index.html`, "utf8");
  const planner = JSON.parse(html.match(/<script id="first-day-data" type="application\/json">(.+?)<\/script>/)[1]);
  for (const airport of planner.airports) for (const district of airport.districts) for (const method of planner.methods) {
    const key = [airport.id, district.id, method.id].join(":");
    for (const value of ["", "0", "875", "50001"]) {
      const fd = { airportId: airport.id, districtId: district.id, methodId: method.id, travelers: 3, customQuotes: { [key]: value } };
      const expected = buildArrivalPlan(planner, fd);
      const imp = importArrivalPlan(data, fd);
      const cities = imp.region === "red_sea" ? ["red_sea", "cairo"] : ["cairo"];
      const state = { days: 2, adults: 2, children: 1, cities, arrivalTransfer: imp.arrivalTransfer };
      const p = calculateTripBudget(data, JSON.parse(JSON.stringify(state)));
      assert.equal(arrivalPlanChanged(state, imp), false);
      const lines = p.lines.filter((l) => ["arrival_transfer", "price_airport_taxi"].includes(l.id));
      assert.equal(lines.length, expected.transferNeedsQuote ? 0 : 1, key);
      if (lines.length) {
        assert.equal(lines[0].min, expected.transfer.min, key);
        assert.equal(lines[0].max, expected.transfer.max, key);
      }
      assert.equal(p.unknowns.includes(p.arrivalTransfer.label), expected.transferNeedsQuote);
      assert.ok(!p.unknowns.includes(data.copy.unknownRedSea));
      for (const output of [formatTripText(p, data), buildTripCsv(p, data), buildTripOfflineHtml(p, data)]) {
        assert.ok(output.replaceAll("&amp;", "&").includes(district.label), key);
        if (!prefix) assert.ok(!output.includes("1 nights"));
      }
      transferCases++;
    }
  }
}
const hrg = { airportId: "hrg", districtId: "el_gouna", methodId: "hotel", customQuotes: { "hrg:el_gouna:hotel": "875" } };
const saved = { adults: 2, children: 0, cities: ["red_sea"], arrivalTransfer: importArrivalPlan(en, hrg).arrivalTransfer };
const ssh = { airportId: "ssh", districtId: "nabq", methodId: "hotel", customQuote: "875" };
assert.equal(arrivalPlanChanged(saved, importArrivalPlan(en, ssh)), true);
assert.equal(arrivalPlanChanged(saved, importArrivalPlan(en, { ...hrg, methodId: "app", customQuotes: { "hrg:el_gouna:app": "875" } })), true);
assert.equal(importArrivalPlan(en, { ...hrg, methodId: "app", customQuote: "875" }).arrivalTransfer.amount, null);
assert.match(calculateTripBudget(ru, saved).arrivalTransfer.label, /[а-яё]/i);
assert.ok(!calculateTripBudget(en, { ...saved, cities: ["cairo"] }).lines.some((l) => l.id === "arrival_transfer"));
assert.match(calculateTripBudget(en, { days: 2, hotelNight: "100" }).lines.find((l) => l.id === "hotel").title, /1 night\)/);
console.log(`Arrival handoff: ${transferCases} route, quote and locale combinations passed, including exports.`);
