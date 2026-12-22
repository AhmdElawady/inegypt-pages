// Run after npm run build. Verifies Egypt Itinerary Reality Checker rules and built HTML.
import assert from "node:assert/strict";
import fs from "node:fs";
import { analyzeItinerary, formatReport } from "../src/assets/js/itinerary-check.js";

// 1. Empty input
const empty = analyzeItinerary("   ");
assert.equal(empty.dayCount, 0);
assert.equal(empty.findings.length, 0);

// 2. Crowded AI itinerary hits all 7 rules
const crowded = [
  "Day 1: Giza Pyramids, Grand Egyptian Museum, Khan el-Khalili and Mohamed Ali Mosque at the Citadel.",
  "Day 2 (Friday): Visit Al-Muizz Street mosques at noon, then take a day trip from Cairo to Luxor by train (book online on ENR).",
  "Day 3: Alexandria day trip, ride the historic Raml Tram along the corniche.",
].join("\n");
const bad = analyzeItinerary(crowded);
const ids = new Set(bad.findings.map((f) => f.id));
assert.equal(bad.dayCount, 3);
for (const expected of [
  "cairo_luxor_same_day",
  "giza_islamic_cairo_packed",
  "friday_mosques_markets",
  "overloaded_day",
  "alexandria_tram",
  "enr_online_foreigner",
  "gem_giza_cashless",
]) {
  assert.ok(ids.has(expected), `Expected rule ${expected} to trigger, got: ${[...ids].join(", ")}`);
}

// 3. Corrected 3-day Cairo plan triggers zero high-risk or timing conflicts
const corrected = [
  "Day 1: Giza Pyramids morning, lunch, Grand Egyptian Museum afternoon.",
  "Day 2: Saladin Citadel morning, Al-Muizz Street and Khan el-Khalili afternoon.",
  "Day 3: Coptic Cairo morning, Egyptian Museum at Tahrir midday, Nile walk.",
].join("\n");
const good = analyzeItinerary(corrected);
const badSeverities = good.findings.filter((f) => f.severity === "high" || f.severity === "timing");
assert.equal(badSeverities.length, 0, `Unexpected conflicts on corrected plan: ${JSON.stringify(badSeverities)}`);

// 4. Report formatting includes canonical URL
const report = formatReport(bad);
assert.ok(report.includes("https://inegypt.app/guides/check-your-egypt-itinerary/#itinerary-checker"));
assert.ok(report.includes("[HIGH]"));

// 5. Built HTML check
const html = fs.readFileSync("_site/guides/check-your-egypt-itinerary/index.html", "utf8");
assert.ok(html.includes('id="itinerary-checker"'));
assert.ok(html.includes('id="cairo-3-day-comparison"'));
assert.ok(html.includes("itinerary-check.js"));

// 6. Russian rules + report + built HTML check
const crowdedRu = [
  "День 1: Пирамиды Гизы, Большой Египетский музей (GEM), рынок Хан-эль-Халили и Цитадель Саладина.",
  "День 2 (пятница): Мечети улицы Аль-Муизз в полдень, затем однодневная поездка из Каира в Луксор на поезде (купить онлайн на ENR).",
  "День 3: Поездка в Александрию и прогулка на историческом трамвае Raml.",
].join("\n");
const badRu = analyzeItinerary(crowdedRu, "ru");
const idsRu = new Set(badRu.findings.map((f) => f.id));
assert.equal(badRu.dayCount, 3);
for (const expected of [
  "cairo_luxor_same_day",
  "giza_islamic_cairo_packed",
  "friday_mosques_markets",
  "overloaded_day",
  "alexandria_tram",
  "enr_online_foreigner",
  "gem_giza_cashless",
]) {
  assert.ok(idsRu.has(expected), `Expected RU rule ${expected} to trigger, got: ${[...idsRu].join(", ")}`);
}
const reportRu = formatReport(badRu, "ru");
assert.ok(reportRu.includes("https://inegypt.app/ru/guides/check-your-egypt-itinerary/#itinerary-checker"));
assert.ok(reportRu.includes("[ВЫСОКИЙ РИСК]") && !reportRu.includes("[HIGH]"), "RU report must localize severity labels");
const htmlRu = fs.readFileSync("_site/ru/guides/check-your-egypt-itinerary/index.html", "utf8");
assert.ok(htmlRu.includes('id="itinerary-checker"'));
assert.ok(htmlRu.includes("itinerary-check.js"));

// 7. Second-audit accuracy regressions
// 7a. Grand Egyptian Museum + Giza Pyramids + Saqqara = 3 sights (not 4).
const threeSights = analyzeItinerary("Day 1: Giza Pyramids, Grand Egyptian Museum, Saqqara");
assert.ok(!threeSights.findings.some((f) => f.id === "overloaded_day"), "GEM must not double-count as Egyptian Museum");

// 7b. Russian ё normalization: "перелёт" must be recognized as a flight (no false warning).
const ruFlight = analyzeItinerary("День 1: Каир, перелёт в Луксор", "ru");
assert.ok(!ruFlight.findings.some((f) => f.id === "cairo_luxor_same_day"), "Russian перелёт must be treated as flight");

// 7c. Deduplicate per-day rules by (dayIndex, ruleId): BOTH Day 1 and Day 2 must flag.
const twoBadDays = analyzeItinerary("Day 1: Cairo and Luxor.\nDay 2: Cairo and Aswan.");
const clCount = twoBadDays.findings.filter((f) => f.id === "cairo_luxor_same_day").length;
assert.equal(clCount, 2, `Expected 2 cairo_luxor_same_day findings, got ${clCount}`);

// 7d. Ignore introductory preamble before labeled days.
const withPreamble = analyzeItinerary("Our holiday\nDay 1: Giza Pyramids.\nDay 2: Karnak.");
assert.equal(withPreamble.dayCount, 2, `Expected 2 labeled days (ignoring preamble), got ${withPreamble.dayCount}`);

// 7e. Unrecognized text must NOT report "looks realistic" / positive assessment.
const gibberish = analyzeItinerary("hello");
assert.equal(gibberish.recognized, false);
assert.equal(gibberish.findings.length, 0);
const gibReport = formatReport(gibberish);
assert.ok(gibReport.includes("No recognizable Egypt places"), `Unexpected gibberish report: ${gibReport}`);

// 8. Expanded location & transport rules (no rail to Red Sea/Siwa; long-distance road pairs).
for (const [text, lang, expected] of [
  ["Day 1: Take the train from Cairo to Hurghada", "en", "no_rail_red_sea_siwa"],
  ["День 1: Поезд из Каира в Шарм-эль-Шейх", "ru", "no_rail_red_sea_siwa"],
  ["Day 1: Cairo and Sharm El-Sheikh by bus", "en", "long_distance_same_day"],
  ["Day 1: Luxor to Abu Simbel day trip", "en", "long_distance_same_day"],
  ["Day 1: Alexandria to Luxor", "en", "long_distance_same_day"],
]) {
  const res = analyzeItinerary(text, lang);
  assert.ok(res.findings.some((f) => f.id === expected), `Expected ${expected} for "${text}", got ${res.findings.map((f) => f.id).join(", ")}`);
}
// Negative cases: valid transfers must NOT trigger false distance/rail warnings.
for (const valid of [
  "Day 1: Luxor to Aswan by train",
  "Day 1: Aswan to Abu Simbel morning trip",
  "Day 1: Cairo to Alexandria by train",
  "Day 1: Hurghada to Luxor excursion by coach",
]) {
  const res = analyzeItinerary(valid);
  const badHits = res.findings.filter((f) => f.id === "cairo_luxor_same_day" || f.id === "long_distance_same_day" || f.id === "no_rail_red_sea_siwa");
  assert.equal(badHits.length, 0, `Unexpected distance/rail warning on "${valid}": ${badHits.map((f) => f.id).join(", ")}`);
}

// 9. Per-clause transport matching regressions (implementation recheck).
for (const [text, id, expect] of [
  ["Day 1: Cairo to Luxor by plane, then by taxi to my hotel", "cairo_luxor_same_day", false],
  ["Day 1: Drive to Cairo airport and fly to Luxor", "cairo_luxor_same_day", false],
  ["Day 1: Cairo to Luxor by train, evening flight from Luxor to Aswan", "cairo_luxor_same_day", true],
  ["Day 1: Train to Luxor from Qena, then bus to Hurghada", "no_rail_red_sea_siwa", false],
]) {
  const got = analyzeItinerary(text).findings.some((f) => f.id === id);
  assert.equal(got, expect, `Itinerary "${text}" (${id}): expected ${expect}, got ${got}`);
}

// 10. Draft persistence across language switches via sessionStorage.
const checkerJs = fs.readFileSync("src/assets/js/itinerary-check.js", "utf8");
assert.ok(checkerJs.includes("inegypt_itinerary_draft") && checkerJs.includes("sessionStorage.setItem"), "Itinerary checker must persist drafts in sessionStorage");

console.log(`Itinerary checker: all 7 EN & RU rules, 6 accuracy regressions, transport/distance rules, localized report formatting, draft persistence and built HTML checks passed.`);
