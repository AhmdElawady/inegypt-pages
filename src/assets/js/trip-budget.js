// Multi-day Egypt Trip Budget Calculator (5, 7, 10, 14+ days).
// Reuses normalizeCurrencyCode from budget-calc.js for Cyrillic/symbol currency inputs.
import { normalizeCurrencyCode } from "./budget-calc.js";

const fmtNum = (n) => new Intl.NumberFormat("en-US").format(Math.round(n));
const fmtRange = (min, max, unit = "EGP") => {
  const num = min === max ? fmtNum(min) : `${fmtNum(min)}–${fmtNum(max)}`;
  return unit ? `${num} ${unit}` : num;
};
const fmtFx = (n, refMax) => (refMax >= 100 ? fmtNum(Math.round(n)) : Number(n).toFixed(2));
const escHtml = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

const atomMapFrom = (list) => Object.fromEntries((list || []).map((a) => [a.id, a]));
const parseQuote = (raw) => {
  if (raw === "" || raw == null) return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= 500000 ? Math.round(n) : 0;
};

// Missing is distinct from an explicitly free pickup. Store route IDs so a
// saved transfer can be rendered in whichever language the traveler selects.
function readArrival(data, raw) {
  if (!raw || typeof raw !== "object") return null;
  const { airportId, districtId, methodId } = raw;
  if (!["cai", "hrg", "ssh"].includes(airportId)) return null;
  const district = data.arrivalDistricts?.find((d) => d.airportId === airportId && d.id === districtId);
  const method = data.arrivalMethods?.find((m) => m.id === methodId);
  const value = typeof raw.amount === "string" && raw.amount.trim() ? Number(raw.amount) : raw.amount;
  const amount = Number.isFinite(value) && value >= 0 && value <= 50000 ? Math.round(value) : null;
  if (!district || !method) {
    // Budgets saved before route IDs were stored only had a label and a positive quote.
    if (districtId || methodId || !(amount > 0)) return null;
    return { airportId, amount, label: raw.label || data.copy?.arrivalTransferLabel };
  }
  const badge = amount != null ? ` (${data.copy.customQuoteBadge})` : "";
  const label = `${airportId.toUpperCase()} → ${district.label} · ${method.label}${badge}`;
  return { airportId, districtId, methodId, amount, label, central: !!district.central };
}

export function importArrivalPlan(data, fd) {
  if (!fd || typeof fd !== "object") return null;
  const airportId = ["cai", "hrg", "ssh"].includes(fd.airportId) ? fd.airportId : "cai";
  const region = airportId === "cai" ? "cairo" : "red_sea";
  const travelers = Number.isFinite(fd.travelers) ? Math.max(1, Math.min(12, Math.floor(fd.travelers))) : 2;
  const routeKey = `${airportId}:${fd.districtId || ""}:${fd.methodId || ""}`;
  const amount = fd.customQuotes ? fd.customQuotes[routeKey] : fd.customQuote;
  const arrivalTransfer = readArrival(data, { airportId, districtId: fd.districtId, methodId: fd.methodId, amount });
  return arrivalTransfer ? { airportId, region, travelers, arrivalTransfer } : null;
}

export function arrivalPlanChanged(state, imp) {
  return imp.travelers !== state.adults + state.children ||
    !state.cities.includes(imp.region) ||
    ["airportId", "districtId", "methodId", "amount"].some((key) => imp.arrivalTransfer[key] !== state.arrivalTransfer?.[key]);
}

export function calculateTripBudget(data, state = {}) {
  const map = atomMapFrom(data.atoms);
  const c = data.copy || {};
  const days = Math.max(1, Math.min(30, Math.floor(Number(state.days) || 7)));
  const nights = Math.max(0, days - 1);
  const adults = Math.max(1, Math.min(12, Math.floor(Number(state.adults) || 2)));
  const children = Math.max(0, Math.min(8, Math.floor(Number(state.children) || 0)));
  const totalTravelers = adults + children;
  const style = ["budget", "midrange", "comfort"].includes(state.style) ? state.style : "midrange";
  const cities = Array.isArray(state.cities) ? state.cities : ["cairo", "luxor", "aswan"];
  const addons = state.addons || { sim_card: true, restaurant_tip: true, visa_usd: true };

  const cats = {
    food: { min: 0, max: 0 },
    localTransit: { min: 0, max: 0 },
    attractions: { min: 0, max: 0 },
    tipsAndSim: { min: 0, max: 0 },
    quotes: { min: 0, max: 0 },
  };
  const lines = [];
  const pushLine = (catKey, id, title, count, unitMin, unitMax) => {
    const min = unitMin * count;
    const max = unitMax * count;
    cats[catKey].min += min;
    cats[catKey].max += max;
    lines.push({ category: catKey, id, title, count, min, max });
  };
  const addAtom = (catKey, id, count) => {
    const a = map[id];
    if (!a || count <= 0) return;
    pushLine(catKey, id, a.title, count, a.min, a.max);
  };

  // 1. Daily food, water & coffee (scales with totalTravelers * days)
  const pd = totalTravelers * days;
  if (style === "budget") {
    addAtom("food", "price_street_food", pd);
    addAtom("food", "price_local_restaurant", pd);
    addAtom("food", "price_bottled_water", pd * 2);
    addAtom("food", "price_coffee_tea", pd);
  } else if (style === "comfort") {
    addAtom("food", "price_midrange_restaurant", pd * 2);
    addAtom("food", "price_bottled_water", pd * 3);
    addAtom("food", "price_coffee_tea", pd * 2);
  } else {
    addAtom("food", "price_local_restaurant", pd);
    addAtom("food", "price_midrange_restaurant", pd);
    addAtom("food", "price_bottled_water", pd * 2);
    addAtom("food", "price_coffee_tea", pd);
  }

  // 2. Local transit & arrival airport taxi (shared vehicles NEVER multiplied by travelers)
  const hasCairo = cities.includes("cairo");
  const defaultCairoDays = hasCairo
    ? (cities.length <= 1 ? days : Math.min(days, Math.max(2, Math.round(days / cities.length))))
    : 0;
  const cairoDays = hasCairo
    ? (Number.isFinite(Number(state.cairoDays)) && Number(state.cairoDays) > 0
      ? Math.max(1, Math.min(days, Math.floor(Number(state.cairoDays))))
      : defaultCairoDays)
    : 0;
  const imported = readArrival(data, state.arrivalTransfer);
  const arrivalRegion = imported?.airportId === "cai" ? "cairo" : "red_sea";
  const arrivalTransfer = cities.includes(arrivalRegion) ? imported : null;
  const unknowns = [];
  if (arrivalTransfer?.amount != null) {
    pushLine("localTransit", "arrival_transfer", arrivalTransfer.label, 1, arrivalTransfer.amount, arrivalTransfer.amount);
  } else if (hasCairo && (!arrivalTransfer ||
    (arrivalTransfer.airportId === "cai" && arrivalTransfer.central && arrivalTransfer.methodId !== "hotel"))) {
    addAtom("localTransit", "price_airport_taxi", 1);
  } else if (arrivalTransfer) {
    unknowns.push(arrivalTransfer.label);
  }
  if (style === "budget") {
    if (hasCairo) addAtom("localTransit", "price_metro_single_journey", totalTravelers * cairoDays * 2);
    addAtom("localTransit", "price_city_taxi_metered", days);
  } else if (style === "comfort") {
    addAtom("localTransit", "price_private_driver_day", days);
    addAtom("tipsAndSim", "price_housekeeping_day", nights);
  } else {
    addAtom("localTransit", "price_city_taxi_metered", days * 2);
    addAtom("tipsAndSim", "price_housekeeping_day", nights);
  }

  // 3. Verified city attraction baselines (adult count only for entry fees; shared boats per group)
  if (cities.includes("cairo")) {
    addAtom("attractions", "price_giza_plateau_area_entry_foreign_adult", adults);
    addAtom("attractions", "price_museums", adults);
  }
  if (cities.includes("luxor")) {
    addAtom("attractions", "price_major_sites", adults * 2);
  }
  if (cities.includes("aswan")) {
    addAtom("attractions", "price_temples", adults);
    addAtom("attractions", "price_felucca_hour", 1);
  }
  if (cities.includes("alexandria")) {
    addAtom("attractions", "price_temples", adults);
  }

  // 4. Optional verified add-ons
  if (addons.sim_card) addAtom("tipsAndSim", "price_sim_card_tourist", 1);
  if (addons.restaurant_tip && map.price_restaurant_tip) {
    const tAtom = map.price_restaurant_tip;
    const tMin = Math.round((cats.food.min * tAtom.min) / 100);
    const tMax = Math.round((cats.food.max * tAtom.max) / 100);
    pushLine("tipsAndSim", "restaurant_tip", `${tAtom.title} (${tAtom.min}–${tAtom.max}%)`, 1, tMin, tMax);
  }
  if (addons.nile_cruise) addAtom("attractions", "price_nile_dinner_cruise", totalTravelers);
  if (addons.tour_guide) addAtom("attractions", "price_tour_guide_day", 1);
  if (addons.camel_ride) addAtom("attractions", "price_camel_ride_short", totalTravelers);

  const visaAtom = map.price_visa_on_arrival;
  const visaUsd = addons.visa_usd && visaAtom ? visaAtom.min * totalTravelers : 0;

  // 5. User-entered EGP quotes & live unknowns disclosure
  const hotelNight = parseQuote(state.hotelNight);
  const intercity = parseQuote(state.intercity);
  const excursions = parseQuote(state.excursions);

  const nightsUnit = (data.lang || "en") === "en" && nights === 1 ? "night" : (c.nightsUnit || "nights");
  if (hotelNight > 0 && nights > 0) {
    pushLine("quotes", "hotel", `${c.unknownHotel || "Accommodation"} (${nights} ${nightsUnit})`, nights, hotelNight, hotelNight);
  } else if (nights > 0) {
    unknowns.push(`${c.unknownHotel || "Accommodation"} (${nights} ${nightsUnit})`);
  }
  if (intercity > 0) {
    pushLine("quotes", "intercity", c.unknownIntercity || "Intercity transport", 1, intercity, intercity);
  } else if (cities.length > 1) {
    unknowns.push(c.unknownIntercity || "Intercity transport");
  }
  if (excursions > 0) {
    pushLine("quotes", "excursions", c.excursionsLabel || "Extra excursions", 1, excursions, excursions);
  } else if (cities.includes("red_sea")) {
    unknowns.push(arrivalTransfer && arrivalRegion === "red_sea"
      ? c.unknownExcursions
      : c.unknownRedSea || "Red Sea transfers & excursions");
  }

  const totalMin = Object.values(cats).reduce((acc, v) => acc + v.min, 0);
  const totalMax = Object.values(cats).reduce((acc, v) => acc + v.max, 0);
  const perPerson = { min: Math.round(totalMin / totalTravelers), max: Math.round(totalMax / totalTravelers) };
  const perDay = { min: Math.round(totalMin / days), max: Math.round(totalMax / days) };

  const fxCode = normalizeCurrencyCode(state.fxCode);
  const rawFxRate = (state.fxRates && Object.prototype.hasOwnProperty.call(state.fxRates, fxCode))
    ? state.fxRates[fxCode]
    : state.fxRate;
  const fxRate = rawFxRate !== "" && rawFxRate != null ? Number(rawFxRate) : NaN;
  const converted = Number.isFinite(fxRate) && fxRate > 0 ? {
    code: fxCode,
    rate: fxRate,
    min: +(totalMin / fxRate).toFixed(2),
    max: +(totalMax / fxRate).toFixed(2),
    perPersonMin: +((totalMin / totalTravelers) / fxRate).toFixed(2),
    perPersonMax: +((totalMax / totalTravelers) / fxRate).toFixed(2),
  } : null;

  const lang = data.lang || "en";
  const isEn = lang === "en";
  const daysWord = isEn ? (days === 1 ? "day" : "days") : (c.daysUnit || "days");
  const styleLabel = (data.styles || []).find((s) => s.id === style)?.label || style;
  const cityLabels = (data.cities || []).filter((ct) => cities.includes(ct.id)).map((ct) => ct.label);
  const adultsWord = isEn ? (adults === 1 ? "adult" : "adults") : (c.adultsWord || "adults");
  const childrenWord = isEn ? (children === 1 ? "child" : "children") : (c.childrenWord || "children");
  const travelersText = children > 0
    ? `${adults} ${adultsWord} + ${children} ${childrenWord}`
    : `${adults} ${adultsWord}`;
  const assumptions = [
    cityLabels.join(", "),
    arrivalTransfer ? arrivalTransfer.label : "",
    hasCairo && style === "budget" ? `${c.cairoDaysLabel || "Cairo days"}: ${cairoDays}` : "",
    `${nights} ${nightsUnit}`,
  ].filter(Boolean).join(" · ");
  const paceWarning = cities.length > days
    ? (c.paceWarn || "More destinations selected than trip days. Consider adding days or trimming cities.")
    : "";

  return {
    lang,
    days,
    daysWord,
    nights,
    cairoDays,
    adults,
    children,
    totalTravelers,
    travelersText,
    style,
    styleLabel,
    cities,
    cityLabels,
    arrivalTransfer,
    assumptions,
    paceWarning,
    childCaveat: children > 0 ? (c.childNote || "Meals and drinks include children; adult attraction tickets count adults only because child/youth discounts vary by site.") : "",
    categories: cats,
    lines,
    total: { min: totalMin, max: totalMax },
    perPerson,
    perDay,
    visaUsd,
    unknowns,
    converted,
    latestCheck: data.latestCheck || "",
    pageUrl: data.pageUrl || "https://inegypt.app/guides/egypt-trip-budget-calculator/",
  };
}

export function formatTripText(plan, data) {
  const c = data.copy || {};
  const out = [
    `${c.outTitle || "Egypt Trip Budget"} (${plan.days} ${plan.daysWord || c.daysUnit || "days"}, ${plan.travelersText}, ${plan.styleLabel || plan.style})`,
    `${c.totalLabel || "Total"}: ${fmtRange(plan.total.min, plan.total.max, "EGP")}`,
    `${fmtRange(plan.perPerson.min, plan.perPerson.max, "EGP")} ${c.perPersonLabel || "per person"} | ${fmtRange(plan.perDay.min, plan.perDay.max, "EGP")} ${c.perDayLabel || "per day"}`,
  ];
  if (plan.assumptions) out.push(`${c.assumptionsLabel || "Route & assumptions"}: ${plan.assumptions}`);
  if (plan.visaUsd > 0) out.push(`+ ${plan.visaUsd} USD · ${c.visaSeparate || "Visa on Arrival"}`);
  if (plan.childCaveat) out.push(plan.childCaveat);
  if (plan.converted) {
    out.push(`${c.fxUsing || "Using your rate"} (1 ${plan.converted.code} = ${plan.converted.rate} EGP): ${fmtFx(plan.converted.min, plan.converted.max)}–${fmtFx(plan.converted.max, plan.converted.max)} ${plan.converted.code}`);
  }
  out.push("");
  for (const l of plan.lines) out.push(`- ${l.title} (×${l.count}): ${fmtRange(l.min, l.max, "EGP")}`);
  if (plan.unknowns.length) out.push("", `${c.unknownsLabel || "Not yet included"}: ${plan.unknowns.join(", ")}`);
  out.push("", `${c.checkedLabel || "Checked"}: ${plan.latestCheck}`, plan.pageUrl);
  return out.join("\n");
}

export function buildTripCsv(plan, data) {
  const c = data.copy || {};
  const h = c.csvHeaders || {
    category: "Category",
    item: "Item",
    qty: "Quantity",
    min: "Min",
    max: "Max",
    currency: "Currency",
    total: "Total",
    visa: "Visa (USD)",
    excluded: "Excluded",
    note: "Note",
  };
  const rows = [[h.category, h.item, h.qty, h.min, h.max, h.currency]];
  const catNames = {
    food: c.catFood || "Food",
    localTransit: c.catTransit || "Local transit",
    attractions: c.catAttractions || "Attractions",
    tipsAndSim: c.catTipsSim || "Tips & SIM",
    quotes: c.catQuotes || "Custom quotes",
  };
  for (const l of plan.lines) rows.push([catNames[l.category] || l.category, l.title, l.count, l.min, l.max, "EGP"]);
  rows.push([h.total, c.totalLabel || "EGP Total", 1, plan.total.min, plan.total.max, "EGP"]);
  if (plan.visaUsd > 0) rows.push([h.visa, c.visaSeparate || "Visa on Arrival", plan.totalTravelers, plan.visaUsd, plan.visaUsd, "USD"]);
  if (plan.assumptions) rows.push([c.assumptionsLabel || "Assumptions", `${plan.travelersText} · ${plan.assumptions}`, "", "", "", ""]);
  if (plan.childCaveat) rows.push([h.note, plan.childCaveat, "", "", "", ""]);
  if (plan.unknowns.length) rows.push([h.excluded, plan.unknowns.join("; "), "", "", "", ""]);
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

export function buildTripOfflineHtml(plan, data) {
  const c = data.copy || {};
  const dir = plan.lang === "ar" ? "rtl" : "ltr";
  const rowsHtml = plan.lines
    .map((l) => `<li><span>${escHtml(l.title)} (×${l.count})</span><strong dir="ltr">${escHtml(fmtRange(l.min, l.max, "EGP"))}</strong></li>`)
    .join("");
  const visaBlock = plan.visaUsd > 0 ? `<p class="visa">+ ${plan.visaUsd} USD · ${escHtml(c.visaSeparate || "Visa on Arrival")}</p>` : "";
  const childBlock = plan.childCaveat ? `<p class="note">${escHtml(plan.childCaveat)}</p>` : "";
  const unkBlock = plan.unknowns.length ? `<p class="note">${escHtml(c.unknownsLabel || "Not yet included")}: ${escHtml(plan.unknowns.join(", "))}</p>` : "";
  const assumpBlock = plan.assumptions ? `<p class="meta">${escHtml(c.assumptionsLabel || "Route & assumptions")}: ${escHtml(plan.assumptions)}</p>` : "";
  const fxBlock = plan.converted
    ? `<p class="meta">${escHtml(c.fxUsing || "Using your rate")} (1 ${escHtml(plan.converted.code)} = ${escHtml(plan.converted.rate)} EGP): <strong dir="ltr">${escHtml(fmtFx(plan.converted.min, plan.converted.max))}–${escHtml(fmtFx(plan.converted.max, plan.converted.max))} ${escHtml(plan.converted.code)}</strong></p>`
    : "";

  return `<!doctype html>
<html lang="${escHtml(plan.lang)}" dir="${dir}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(c.outTitle || "Egypt Trip Budget")} | InEgypt</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:18px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;background:#f5f5f7;color:#111318;line-height:1.5}
.wrap{max-width:740px;margin:0 auto;display:grid;gap:14px}
.head{background:#090b0f;color:#fff;padding:20px;border-radius:18px;border-bottom:4px solid #f25c00}
.head h1{margin:4px 0 6px;font-size:24px}.head p{margin:0;color:#d1d5db;font-size:14px}.brand{color:#f25c00;font-weight:700;font-size:13px}
.card{background:#fff;border-radius:16px;padding:18px;border:1px solid #e5e7eb;display:grid;gap:10px}
.tot strong{font-size:28px}.sub{color:#1d6d43;font-weight:600;font-size:15px}
.visa{background:#eef3f9;border:1px solid #c5d6ea;padding:8px 12px;border-radius:10px;font-size:13.5px;margin:0;font-weight:600}
.note{background:#fff3ec;border:1px solid #f5c2a3;padding:8px 12px;border-radius:10px;font-size:13.5px;margin:0}
ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
li{display:flex;justify-content:space-between;gap:12px;font-size:14px;border-bottom:1px solid #f0f1f4;padding-bottom:5px}
.meta{margin:0;font-size:13px;color:#525866}.foot{text-align:center;font-size:12px;color:#525866}
</style>
</head>
<body>
<main class="wrap">
  <header class="head">
    <div class="brand">${escHtml(c.offlineBrand || "InEgypt · Offline Trip Budget")}</div>
    <h1>${escHtml(c.outTitle || "Egypt Trip Budget")}</h1>
    <p>${plan.days} ${escHtml(plan.daysWord || c.daysUnit || "days")} · ${escHtml(plan.travelersText)} · ${escHtml(plan.styleLabel || plan.style)}</p>
  </header>
  <section class="card">
    <div class="tot"><strong dir="ltr">${escHtml(fmtRange(plan.total.min, plan.total.max, "EGP"))}</strong></div>
    <p class="sub" dir="ltr">${escHtml(fmtRange(plan.perPerson.min, plan.perPerson.max, "EGP"))} ${escHtml(c.perPersonLabel || "")} · ${escHtml(fmtRange(plan.perDay.min, plan.perDay.max, "EGP"))} ${escHtml(c.perDayLabel || "")}</p>
    ${visaBlock}${unkBlock}${childBlock}${assumpBlock}${fxBlock}
  </section>
  <section class="card"><ul>${rowsHtml}</ul><p class="meta">${escHtml(c.checkedLabel || "Checked")}: ${escHtml(plan.latestCheck)}. ${escHtml(c.exclusions || "")}</p></section>
  <footer class="foot">InEgypt · ${escHtml(plan.pageUrl)}</footer>
</main>
</body>
</html>`;
}

function enhance(root) {
  const dataEl = document.getElementById("trip-budget-data");
  if (!dataEl || !root) return;
  const data = JSON.parse(dataEl.textContent);
  const c = data.copy || {};
  const STORE_KEY = "inegypt_trip_budget";
  const cityIds = new Set(data.cities.map((x) => x.id));
  const styleIds = new Set(data.styles.map((x) => x.id));

  const defaults = () => ({
    days: 7,
    cairoDays: null,
    adults: 2,
    children: 0,
    style: "midrange",
    cities: data.cities.filter((x) => x.defaultOn).map((x) => x.id),
    addons: Object.fromEntries(data.addons.map((a) => [a.id, !!a.defaultOn])),
    arrivalTransfer: null,
    hotelNight: "",
    intercity: "",
    excursions: "",
    fxCode: "USD",
    fxRate: "",
    fxRates: {},
  });

  const buildArrivalImport = () => {
    try {
      const fd = JSON.parse(sessionStorage.getItem("inegypt_first_day") || "null");
      return importArrivalPlan(data, fd);
    } catch { return null; }
  };

  let hadSavedBudget = false;
  const urlParams = new URLSearchParams(location.search);
  const fromFirstDay = urlParams.get("from") === "first-day";
  if (fromFirstDay) {
    urlParams.delete("from");
    try {
      const qs = urlParams.toString();
      history.replaceState(null, "", location.pathname + (qs ? `?${qs}` : "") + location.hash);
    } catch { /* ignore */ }
  }

  const loadState = () => {
    const base = defaults();
    try {
      const s = JSON.parse(sessionStorage.getItem(STORE_KEY) || "null");
      if (s && typeof s === "object") {
        hadSavedBudget = true;
        if (Number.isFinite(s.days)) base.days = Math.max(1, Math.min(30, Math.floor(s.days)));
        if (Number.isFinite(s.cairoDays) && s.cairoDays > 0) base.cairoDays = Math.floor(s.cairoDays);
        if (Number.isFinite(s.adults)) base.adults = Math.max(1, Math.min(12, Math.floor(s.adults)));
        if (Number.isFinite(s.children)) base.children = Math.max(0, Math.min(8, Math.floor(s.children)));
        if (styleIds.has(s.style)) base.style = s.style;
        if (Array.isArray(s.cities)) base.cities = s.cities.filter((id) => cityIds.has(id));
        if (s.addons && typeof s.addons === "object") {
          for (const a of data.addons) if (typeof s.addons[a.id] === "boolean") base.addons[a.id] = s.addons[a.id];
        }
        base.arrivalTransfer = readArrival(data, s.arrivalTransfer);
        for (const k of ["hotelNight", "intercity", "excursions"]) {
          if (typeof s[k] === "string" || typeof s[k] === "number") base[k] = String(s[k]);
        }
        if (typeof s.fxCode === "string") base.fxCode = normalizeCurrencyCode(s.fxCode);
        if (s.fxRates && typeof s.fxRates === "object") {
          for (const [k, v] of Object.entries(s.fxRates)) {
            if (typeof v === "string" || typeof v === "number") base.fxRates[normalizeCurrencyCode(k)] = String(v);
          }
          base.fxRate = base.fxRates[base.fxCode] || "";
        } else if (typeof s.fxRate === "string" || typeof s.fxRate === "number") {
          base.fxRate = String(s.fxRate);
          if (base.fxRate) base.fxRates[base.fxCode] = base.fxRate;
        }
      } else if (fromFirstDay) {
        // New trip budget arriving directly from the arrival planner: consume ONCE using the arrival region & quote.
        const imp = buildArrivalImport();
        if (imp) {
          base.cities = [imp.region];
          base.adults = imp.travelers;
          base.children = 0;
          base.arrivalTransfer = imp.arrivalTransfer;
        }
      }
    } catch { /* sessionStorage unavailable */ }
    return base;
  };

  let state = loadState();
  const saveState = () => { try { sessionStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* ignore */ } };

  const dayPresetBtns = [...root.querySelectorAll("[data-tb-day-preset]")];
  const dMinus = root.querySelector("[data-tb-days-minus]");
  const dOut = root.querySelector("[data-tb-days-out]");
  const dPlus = root.querySelector("[data-tb-days-plus]");
  const cairoWrap = root.querySelector("[data-tb-cairo-days-wrap]");
  const cdMinus = root.querySelector("[data-tb-cairo-days-minus]");
  const cdOut = root.querySelector("[data-tb-cairo-days-out]");
  const cdPlus = root.querySelector("[data-tb-cairo-days-plus]");
  const aMinus = root.querySelector("[data-tb-adults-minus]");
  const aOut = root.querySelector("[data-tb-adults-out]");
  const aPlus = root.querySelector("[data-tb-adults-plus]");
  const cMinus = root.querySelector("[data-tb-children-minus]");
  const cOut = root.querySelector("[data-tb-children-out]");
  const cPlus = root.querySelector("[data-tb-children-plus]");
  const styleBtns = [...root.querySelectorAll("[data-tb-style]")];
  const cityChecks = [...root.querySelectorAll("[data-tb-city]")];
  const addonChecks = [...root.querySelectorAll("[data-tb-addon]")];
  const hotelInput = root.querySelector("#tb-hotel-night");
  const intercityInput = root.querySelector("#tb-intercity");
  const excursionsInput = root.querySelector("#tb-excursions");
  const fxCodeInput = root.querySelector("#tb-fx-code");
  const fxRateInput = root.querySelector("#tb-fx-rate");
  const fxPresetBtns = [...root.querySelectorAll("[data-tb-fx-preset]")];
  const outSection = root.querySelector("#trip-budget-output");
  const stickyBar = root.querySelector(".budget-sticky");
  const finalCard = root.querySelector(".fd-budget");
  const stickyTotal = root.querySelector("[data-tb-sticky-total]");
  const stickyPp = root.querySelector("[data-tb-sticky-pp]");
  const metaEl = root.querySelector("[data-tb-meta]");
  const totalEl = root.querySelector("[data-tb-total]");
  const ppEl = root.querySelector("[data-tb-pp]");
  const perDayEl = root.querySelector("[data-tb-per-day]");
  const visaEl = root.querySelector("[data-tb-visa]");
  const unknownsEl = root.querySelector("[data-tb-unknowns]");
  const assumptionsEl = root.querySelector("[data-tb-assumptions]");
  const paceWarnEl = root.querySelector("[data-tb-pace-warn]");
  const childNoteEl = root.querySelector("[data-tb-child-note]");
  const handoffBanner = root.querySelector("[data-tb-handoff]");
  const classicPresetBtn = root.querySelector("[data-tb-classic-preset]");
  const fxEl = root.querySelector("[data-tb-fx]");
  const catsEl = root.querySelector("[data-tb-categories]");
  const linesEl = root.querySelector("[data-tb-lines]");
  const statusEl = root.querySelector("[data-tb-status]");

  const flash = (msg) => {
    if (!statusEl) return;
    statusEl.textContent = msg;
    setTimeout(() => { if (statusEl.textContent === msg) statusEl.textContent = ""; }, 2600);
  };

  function syncInputs() {
    cityChecks.forEach((cb) => { cb.checked = state.cities.includes(cb.dataset.tbCity); });
    addonChecks.forEach((cb) => { cb.checked = !!state.addons[cb.dataset.tbAddon]; });
    hotelInput.value = state.hotelNight;
    intercityInput.value = state.intercity;
    excursionsInput.value = state.excursions;
    fxCodeInput.value = state.fxCode || "USD";
    fxRateInput.value = state.fxRate;
  }

  function render() {
    saveState();
    const plan = calculateTripBudget(data, state);
    dayPresetBtns.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.tbDayPreset) === plan.days)));
    styleBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tbStyle === plan.style)));
    const activeFx = normalizeCurrencyCode(state.fxCode);
    fxPresetBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tbFxPreset === activeFx)));
    dOut.textContent = String(plan.days); dMinus.disabled = plan.days <= 1; dPlus.disabled = plan.days >= 30;
    const hasCairo = plan.cities.includes("cairo");
    if (cairoWrap) cairoWrap.hidden = !hasCairo;
    if (cdOut) cdOut.textContent = String(plan.cairoDays);
    if (cdMinus) cdMinus.disabled = plan.cairoDays <= 1;
    if (cdPlus) cdPlus.disabled = plan.cairoDays >= plan.days;
    aOut.textContent = String(plan.adults); aMinus.disabled = plan.adults <= 1; aPlus.disabled = plan.adults >= 12;
    cOut.textContent = String(plan.children); cMinus.disabled = plan.children <= 0; cPlus.disabled = plan.children >= 8;

    const styleLabel = plan.styleLabel || plan.style;
    metaEl.textContent = `${plan.days} ${plan.daysWord || c.daysUnit} · ${plan.travelersText} · ${styleLabel}`;
    if (assumptionsEl) assumptionsEl.textContent = `${c.assumptionsLabel || "Route & assumptions"}: ${plan.assumptions}`;
    if (paceWarnEl) {
      paceWarnEl.hidden = !plan.paceWarning;
      paceWarnEl.textContent = plan.paceWarning || "";
    }

    const tStr = fmtRange(plan.total.min, plan.total.max, "EGP");
    const ppStr = `${fmtRange(plan.perPerson.min, plan.perPerson.max, "EGP")} ${c.perPersonLabel}`;
    totalEl.textContent = tStr;
    stickyTotal.textContent = tStr;
    ppEl.textContent = ppStr;
    stickyPp.textContent = ppStr;
    perDayEl.textContent = `${fmtRange(plan.perDay.min, plan.perDay.max, "EGP")} ${c.perDayLabel}`;

    if (plan.visaUsd > 0) {
      visaEl.hidden = false;
      const bdi = document.createElement("bdi");
      bdi.setAttribute("dir", "ltr");
      bdi.textContent = `+ ${plan.visaUsd} USD`;
      visaEl.replaceChildren(bdi, document.createTextNode(` · ${c.visaSeparate}`));
    } else {
      visaEl.hidden = true;
    }
    if (plan.unknowns.length) {
      unknownsEl.hidden = false;
      unknownsEl.textContent = `${c.unknownsLabel}: ${plan.unknowns.join(", ")}`;
    } else {
      unknownsEl.hidden = true;
    }
    childNoteEl.hidden = plan.children === 0;
    if (plan.children > 0) childNoteEl.textContent = c.childNote;

    if (plan.converted) {
      fxEl.hidden = false;
      fxEl.textContent = `${c.fxUsing} (1 ${plan.converted.code} = ${plan.converted.rate} EGP): ${fmtFx(plan.converted.min, plan.converted.max)}–${fmtFx(plan.converted.max, plan.converted.max)} ${plan.converted.code} · ${fmtFx(plan.converted.perPersonMin, plan.converted.max)}–${fmtFx(plan.converted.perPersonMax, plan.converted.max)} ${plan.converted.code} ${c.perPersonLabel}`;
    } else {
      fxEl.hidden = true;
    }

    const catLabels = [
      ["food", c.catFood],
      ["localTransit", c.catTransit],
      ["attractions", c.catAttractions],
      ["tipsAndSim", c.catTipsSim],
      ["quotes", c.catQuotes],
    ];
    catsEl.replaceChildren(...catLabels.filter(([k]) => plan.categories[k].max > 0).map(([k, label]) => {
      const row = document.createElement("div");
      row.className = "tb-cat-row";
      const s = document.createElement("span");
      s.textContent = label;
      const v = document.createElement("strong");
      v.setAttribute("dir", "ltr");
      v.textContent = fmtRange(plan.categories[k].min, plan.categories[k].max, "EGP");
      row.append(s, v);
      return row;
    }));

    linesEl.replaceChildren(...plan.lines.map((l) => {
      const li = document.createElement("li");
      const s = document.createElement("span");
      s.textContent = `${l.title} (×${l.count})`;
      const v = document.createElement("bdi");
      v.setAttribute("dir", "ltr");
      v.textContent = fmtRange(l.min, l.max, "EGP");
      li.append(s, v);
      return li;
    }));
  }

  dayPresetBtns.forEach((b) => b.addEventListener("click", () => { state.days = Number(b.dataset.tbDayPreset); if (state.cairoDays > state.days) state.cairoDays = state.days; render(); }));
  dMinus?.addEventListener("click", () => { state.days = Math.max(1, state.days - 1); if (state.cairoDays > state.days) state.cairoDays = state.days; render(); });
  dPlus?.addEventListener("click", () => { state.days = Math.min(30, state.days + 1); render(); });
  cdMinus?.addEventListener("click", () => {
    const cur = calculateTripBudget(data, state).cairoDays;
    state.cairoDays = Math.max(1, cur - 1);
    render();
  });
  cdPlus?.addEventListener("click", () => {
    const cur = calculateTripBudget(data, state).cairoDays;
    state.cairoDays = Math.min(state.days, cur + 1);
    render();
  });
  aMinus?.addEventListener("click", () => { state.adults = Math.max(1, state.adults - 1); render(); });
  aPlus?.addEventListener("click", () => { state.adults = Math.min(12, state.adults + 1); render(); });
  cMinus?.addEventListener("click", () => { state.children = Math.max(0, state.children - 1); render(); });
  cPlus?.addEventListener("click", () => { state.children = Math.min(8, state.children + 1); render(); });
  styleBtns.forEach((b) => b.addEventListener("click", () => { state.style = b.dataset.tbStyle; render(); }));
  cityChecks.forEach((cb) => cb.addEventListener("change", () => {
    state.cities = cityChecks.filter((x) => x.checked).map((x) => x.dataset.tbCity);
    render();
  }));
  addonChecks.forEach((cb) => cb.addEventListener("change", () => {
    state.addons[cb.dataset.tbAddon] = cb.checked;
    render();
  }));
  hotelInput?.addEventListener("input", () => { state.hotelNight = hotelInput.value; render(); });
  intercityInput?.addEventListener("input", () => { state.intercity = intercityInput.value; render(); });
  excursionsInput?.addEventListener("input", () => { state.excursions = excursionsInput.value; render(); });
  const applyFxCode = (nextCode) => {
    state.fxCode = nextCode;
    state.fxRate = state.fxRates[nextCode] || "";
    if (fxRateInput) fxRateInput.value = state.fxRate;
    render();
  };
  fxCodeInput?.addEventListener("input", () => applyFxCode(normalizeCurrencyCode(fxCodeInput.value)));
  fxPresetBtns.forEach((b) => b.addEventListener("click", () => {
    if (fxCodeInput) fxCodeInput.value = b.dataset.tbFxPreset;
    applyFxCode(b.dataset.tbFxPreset);
  }));
  fxRateInput?.addEventListener("input", () => {
    const code = normalizeCurrencyCode(state.fxCode);
    state.fxRate = fxRateInput.value;
    state.fxRates[code] = fxRateInput.value;
    render();
  });
  root.querySelector("[data-tb-jump]")?.addEventListener("click", () => outSection?.scrollIntoView({ behavior: "smooth", block: "start" }));

  const triggerDownload = (content, mime, filename) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  root.querySelector("[data-tb-save-html]")?.addEventListener("click", () => {
    const plan = calculateTripBudget(data, state);
    triggerDownload(buildTripOfflineHtml(plan, data), "text/html;charset=utf-8", `inegypt-trip-budget-${plan.lang}.html`);
    flash(c.savedHtmlMsg || "Downloaded");
  });
  root.querySelector("[data-tb-save-csv]")?.addEventListener("click", () => {
    const plan = calculateTripBudget(data, state);
    triggerDownload(buildTripCsv(plan, data), "text/csv;charset=utf-8", `inegypt-trip-budget-${plan.lang}.csv`);
    flash(c.savedCsvMsg || "CSV exported");
  });
  root.querySelector("[data-tb-copy]")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(formatTripText(calculateTripBudget(data, state), data));
      flash(c.copiedMsg || "Copied");
    } catch { /* clipboard unavailable */ }
  });
  root.querySelector("[data-tb-reset]")?.addEventListener("click", () => {
    state = defaults();
    try { sessionStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
    syncInputs();
    render();
  });

  syncInputs();
  classicPresetBtn?.addEventListener("click", () => {
    state.days = 7;
    state.cairoDays = 2;
    state.cities = ["cairo", "luxor", "aswan"];
    syncInputs();
    render();
  });
  if (handoffBanner && hadSavedBudget && fromFirstDay) {
    const imp = buildArrivalImport();
    if (imp && arrivalPlanChanged(state, imp)) {
      handoffBanner.hidden = false;
      handoffBanner.querySelector("[data-tb-handoff-apply]")?.addEventListener("click", () => {
        if (state.adults + state.children !== imp.travelers) {
          state.adults = imp.travelers;
          state.children = 0;
        }
        if (!state.cities.includes(imp.region)) state.cities = [...state.cities, imp.region];
        state.arrivalTransfer = imp.arrivalTransfer;
        syncInputs();
        handoffBanner.hidden = true;
        render();
      });
      handoffBanner.querySelector("[data-tb-handoff-keep]")?.addEventListener("click", () => {
        handoffBanner.hidden = true;
      });
    }
  }
  if (stickyBar && finalCard && "IntersectionObserver" in window) {
    const obs = new IntersectionObserver((entries) => {
      for (const e of entries) stickyBar.classList.toggle("is-hidden", e.isIntersecting);
    }, { threshold: 0.15 });
    obs.observe(finalCard);
  }
  render();
}

if (typeof document !== "undefined") enhance(document.getElementById("trip-budget-planner"));
