// Run after npm run build. Verifies My First Day in Egypt planner pricing rules,
// non-central transfer quote gating, Russian translations, FX normalization, XSS-safe offline HTML, and zero-CLS markup.
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildArrivalPlan, buildOfflineHtml, formatArrivalText } from "../src/assets/js/first-day.js";

function loadData(prefix) {
  const html = fs.readFileSync(`_site/${prefix}guides/first-day-in-egypt/index.html`, "utf8");
  assert.ok(!/<section[^>]*id="first-day-form"[^>]*\bhidden\b/.test(html), `${prefix} #first-day-form must not be hidden (zero CLS)`);
  assert.ok(!/<section[^>]*id="first-day-pack"[^>]*\bhidden\b/.test(html), `${prefix} #first-day-pack must not be hidden (zero CLS)`);
  const raw = html.match(/<script id="first-day-data" type="application\/json">(.+?)<\/script>/)?.[1];
  assert.ok(raw, `${prefix} missing #first-day-data`);
  return JSON.parse(raw);
}

const en = loadData("");
const ar = loadData("ar/");
const ru = loadData("ru/");

// 1. All Russian item & emergency titles must contain Cyrillic (zero English fallbacks).
assert.ok(/[а-яё]/i.test(ru.transferAtom.title), `RU transfer title not Cyrillic: ${ru.transferAtom.title}`);
for (const ex of ru.extras) {
  assert.ok(/[а-яё]/i.test(ex.title), `RU extra ${ex.id} not Cyrillic: ${ex.title}`);
}
for (const em of ru.emergency) {
  assert.ok(/[а-яё]/i.test(em.title), `RU emergency ${em.id} not Cyrillic: ${em.title}`);
}
assert.equal(ar.emergency.length, 6);

// 2. Downtown & Zamalek apply verified central-Cairo airport taxi range (200–500 EGP).
for (const dist of ["downtown", "zamalek"]) {
  const plan = buildArrivalPlan(en, { districtId: dist, methodId: "app", travelers: 2 });
  assert.equal(plan.transferNeedsQuote, false, `${dist} should use verified central estimate`);
  assert.equal(plan.transfer.source, "verified");
  assert.deepEqual({ min: plan.transfer.min, max: plan.transfer.max }, { min: 200, max: 500 });
}

// 3. Giza, Maadi, New Cairo and pre-booked hotel car MUST NOT silently apply Downtown estimate.
for (const [dist, method] of [["giza", "app"], ["maadi", "meter"], ["newcairo", "app"], ["downtown", "hotel"]]) {
  const plan = buildArrivalPlan(en, { districtId: dist, methodId: method, travelers: 2 });
  assert.equal(plan.transferNeedsQuote, true, `${dist}/${method} must require custom quote`);
  assert.equal(plan.transfer.source, "quote_needed");
  assert.equal(plan.lines.some((l) => l.id === "transfer"), false);
}

// 4. Custom quote 600 EGP for Giza applies ONCE (NOT multiplied by 4 travelers).
const giza4 = buildArrivalPlan(en, {
  districtId: "giza",
  methodId: "app",
  travelers: 4,
  customQuote: "600",
});
assert.equal(giza4.transferNeedsQuote, false);
assert.equal(giza4.transfer.source, "custom");
const tLine = giza4.lines.find((l) => l.id === "transfer");
assert.equal(tLine.count, 1);
assert.deepEqual({ min: tLine.min, max: tLine.max }, { min: 600, max: 600 });

// 5. Russian currency normalization (РУБ -> RUB) & exact per-person FX rounding.
const ruPlan = buildArrivalPlan(ru, {
  districtId: "downtown",
  travelers: 3,
  fxCode: "РУБ",
  fxRate: "0.5",
});
assert.equal(ruPlan.converted.code, "RUB");
assert.equal(ruPlan.converted.perPersonMin, +((ruPlan.total.min / 3) / 0.5).toFixed(2));
const brief = formatArrivalText(ruPlan, ru);
assert.ok(brief.includes("RUB") && !brief.includes("USD"));

// 6. Offline HTML escapes XSS payload in hotelName, has zero external requests, and includes key facts.
const xssPlan = buildArrivalPlan(en, {
  districtId: "downtown",
  travelers: 2,
  hotelName: '<script>alert(1)</script> Nile Hotel',
});
const offline = buildOfflineHtml(xssPlan, en);
assert.ok(!offline.includes("<script>alert(1)</script>"), "Offline HTML must escape script tags in hotelName");
assert.ok(offline.includes("&lt;script&gt;alert(1)&lt;/script&gt; Nile Hotel"));
assert.ok(!/<link\b/i.test(offline) && !/<script\s+src=/i.test(offline), "Offline HTML must have zero external assets");
assert.ok(offline.includes(xssPlan.district.driverAr) && offline.includes("112") && offline.includes("126"));

// 7. Guides Hub links directly to First-Day Planner, and AR/RU have zero English placeholder leaks.
for (const prefix of ["", "ar/", "ru/"]) {
  const hub = fs.readFileSync(`_site/${prefix}guides/index.html`, "utf8");
  assert.ok(hub.includes(`/${prefix}guides/first-day-in-egypt/`), `${prefix} guides hub missing First-Day Planner link`);
  const html = fs.readFileSync(`_site/${prefix}guides/first-day-in-egypt/index.html`, "utf8");
  for (const cur of ["USD", "EUR", "GBP", "RUB", "SAR"]) {
    assert.ok(html.includes(`data-fd-fx-preset="${cur}"`), `${prefix} first-day planner missing FX preset ${cur}`);
  }
  if (prefix) {
    assert.ok(!html.includes('placeholder="e.g. 50"'), `${prefix} first-day planner leaked English FX placeholder`);
  }
}

// 8. RU & AR text briefs and offline HTML use localized prefixes & include district.activityEvening.
for (const [label, data] of [["ar", ar], ["ru", ru]]) {
  const p = buildArrivalPlan(data, { districtId: "giza", methodId: "app", timeId: "evening", hotelName: "Test Hotel" });
  const t = formatArrivalText(p, data);
  const h = buildOfflineHtml(p, data);
  assert.ok(!/^Hotel:/m.test(t) && !/^Note:/m.test(t), `${label} leaked English Hotel:/Note: prefix`);
  assert.ok(!h.includes("Offline Arrival Pack"), `${label} leaked English 'Offline Arrival Pack'`);
  const giza = data.districts.find((d) => d.id === "giza");
  assert.ok(p.steps.includes(giza.activityEvening), `${label} evening arrival must include district.activityEvening`);
}

// 9. HRG & SSH airports available, never apply Cairo estimate, and custom quotes use route-specific label.
assert.ok(en.airports.length === 3 && en.airports.map((a) => a.id).join(",") === "cai,hrg,ssh");
const hrgPlan = buildArrivalPlan(en, { airportId: "hrg", districtId: "el_gouna", methodId: "hotel", travelers: 3 });
assert.equal(hrgPlan.transferNeedsQuote, true, "HRG must require custom quote");
assert.equal(hrgPlan.quoteNote, en.copy.quoteMissingRedSea, "HRG plan must carry Red Sea quote note");
assert.ok(formatArrivalText(hrgPlan, en).includes(en.copy.quoteMissingRedSea), "HRG copy must use Red Sea quote note");
assert.ok(buildOfflineHtml(hrgPlan, en).includes(en.copy.quoteMissingRedSea), "HRG offline HTML must use Red Sea quote note");
const gizaHotel = buildArrivalPlan(en, { airportId: "cai", districtId: "giza", methodId: "hotel", travelers: 3, customQuote: "600" });
assert.ok(!/city cent/i.test(gizaHotel.lines.find((l) => l.id === "transfer").title), "Giza hotel custom quote must not use city-center label");

console.log("First-day planner: EN/AR/RU markup, HRG/SSH airports, route-specific labels, RU Cyrillic checks, localization, evening step, central-only transfer gating, custom quotes, RUB FX & XSS-safe offline HTML passed.");
