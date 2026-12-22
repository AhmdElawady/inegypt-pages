// Pure arrival-pack builder + offline HTML/PNG exporters + progressive UI for My First Day in Egypt.
// Reuses normalizeCurrencyCode from budget-calc.js so Russian/symbol currency input works consistently.
import { normalizeCurrencyCode } from "./budget-calc.js";

const fmtNum = (n) => new Intl.NumberFormat("en-US").format(Math.round(n));
const fmtRange = (min, max, unit = "EGP") => {
  const num = min === max ? fmtNum(min) : `${fmtNum(min)}–${fmtNum(max)}`;
  return unit ? `${num} ${unit}` : num;
};
const fmtFx = (n, refMax) => (refMax >= 100 ? fmtNum(Math.round(n)) : Number(n).toFixed(2));

const escapeHtml = (str) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export function buildArrivalPlan(data, state = {}) {
  const airports = Array.isArray(data.airports) && data.airports.length
    ? data.airports
    : [{ id: "cai", code: "CAI", label: "Cairo (CAI)", districts: data.districts || [] }];
  const airport = airports.find((a) => a.id === state.airportId) || airports[0];
  const districts = airport.districts || data.districts || [];
  const methods = data.methods || [];
  const times = data.arrivalTimes || [];
  const extrasDef = data.extras || [];
  const copy = data.copy || {};

  const district = districts.find((d) => d.id === state.districtId) || districts[0];
  const method = methods.find((m) => m.id === state.methodId) || methods[0];
  const arrivalTime = times.find((t) => t.id === state.timeId) || times[0];
  const travelers = Math.max(1, Math.min(12, Math.floor(Number(state.travelers) || 2)));
  const hotelName = String(state.hotelName || "").trim().slice(0, 80);
  const selectedExtras = state.extras || Object.fromEntries(extrasDef.map((e) => [e.id, !!e.defaultOn]));
  const routeKey = `${airport.id}:${district.id}:${method.id}`;

  // Transfer pricing rule: ONLY apply verified central-Cairo airport taxi range to central Cairo districts
  // and non-hotel transfers unless the traveler enters a custom quote for this exact route.
  const hasScopedQuote = state.customQuotes && Object.prototype.hasOwnProperty.call(state.customQuotes, routeKey);
  const rawQuote = hasScopedQuote ? state.customQuotes[routeKey] : state.customQuote;
  const parsedQuote = rawQuote !== "" && rawQuote != null ? Number(rawQuote) : NaN;
  const hasCustomQuote = Number.isFinite(parsedQuote) && parsedQuote >= 0 && parsedQuote <= 50000;

  let transfer = { min: 0, max: 0, source: "quote_needed" };
  let transferNeedsQuote = false;
  if (hasCustomQuote) {
    const q = Math.round(parsedQuote);
    transfer = { min: q, max: q, source: "custom" };
  } else if (airport.id === "cai" && district?.downtownEstimateValid && method?.id !== "hotel" && data.transferAtom) {
    transfer = { min: data.transferAtom.min, max: data.transferAtom.max, source: "verified" };
  } else {
    transferNeedsQuote = true;
  }

  const lines = [];
  let totalMin = 0;
  let totalMax = 0;

  if (!transferNeedsQuote) {
    const badge = transfer.source === "custom" ? (copy.customQuoteBadge || "Your quote") : (copy.verifiedQuoteBadge || "Verified range");
    const transferTitle = transfer.source === "custom"
      ? `${airport.code || "CAI"} → ${district.label} · ${method.label} (${badge})`
      : `${data.transferAtom?.title || "Airport transfer"} (${badge})`;
    lines.push({
      id: "transfer",
      title: transferTitle,
      count: 1,
      min: transfer.min,
      max: transfer.max,
    });
    totalMin += transfer.min;
    totalMax += transfer.max;
  }

  for (const ex of extrasDef) {
    if (!selectedExtras[ex.id]) continue;
    const count = ex.basis === "per_person" ? travelers : 1;
    const min = ex.min * count;
    const max = ex.max * count;
    lines.push({ id: ex.id, title: ex.title, count, min, max });
    totalMin += min;
    totalMax += max;
  }

  const perPerson = {
    min: Math.round(totalMin / travelers),
    max: Math.round(totalMax / travelers),
  };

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
    perPersonMin: +((totalMin / travelers) / fxRate).toFixed(2),
    perPersonMax: +((totalMax / travelers) / fxRate).toFixed(2),
  } : null;

  const driverAr = district.driverAr;
  const driverLocal = district.driverLocal;

  const steps = [method.pickup, copy.stepAtm, copy.stepSim];
  if (arrivalTime.id === "late") steps.push(copy.stepLateArrival);
  else if (arrivalTime.id === "evening") {
    if (copy.stepEveningArrival) steps.push(copy.stepEveningArrival);
    if (district.activityEvening && district.activityEvening !== copy.stepEveningArrival) steps.push(district.activityEvening);
  } else steps.push(district.activityMorning);
  steps.push(copy.stepSavePack);

  const quoteNote = transferNeedsQuote
    ? (airport.id !== "cai" ? (copy.quoteMissingRedSea || copy.quoteMissingNote || "") : (copy.quoteMissingNote || ""))
    : "";

  return {
    lang: data.lang || "en",
    airport,
    routeKey,
    district,
    method,
    arrivalTime,
    travelers,
    hotelName,
    transfer,
    transferNeedsQuote,
    quoteNote,
    lines,
    total: { min: totalMin, max: totalMax },
    perPerson,
    converted,
    driverAr,
    driverLocal,
    ruleAr: method.ruleAr,
    ruleLocal: method.ruleLocal,
    steps: steps.filter(Boolean),
    emergency: data.emergency || [],
    latestCheck: data.latestCheck || "",
    pageUrl: data.pageUrl || "https://inegypt.app/guides/first-day-in-egypt/",
  };
}

export function formatArrivalText(plan, data) {
  const c = data.copy || {};
  const out = [
    `${c.packTitle || "First-Day Arrival Pack"} (${plan.district.label} · ${plan.method.label} · ${c.travelersLabel || "Travelers"}: ${plan.travelers})`,
  ];
  if (plan.hotelName) out.push(`${c.hotelPrefix || "Hotel"}: ${plan.hotelName}`);
  out.push("", plan.driverAr, plan.ruleAr, "", plan.driverLocal, plan.ruleLocal, "");
  for (const l of plan.lines) out.push(`- ${l.title} (×${l.count}): ${fmtRange(l.min, l.max, "EGP")}`);
  out.push(`${c.totalLabel || "Total"}: ${fmtRange(plan.total.min, plan.total.max, "EGP")} (${fmtRange(plan.perPerson.min, plan.perPerson.max, "EGP")} ${c.perPersonLabel || "per person"})`);
  if (plan.transferNeedsQuote && plan.quoteNote) out.push(`${c.notePrefix || "Note"}: ${plan.quoteNote}`);
  if (plan.converted) {
    const cMin = fmtFx(plan.converted.min, plan.converted.max);
    const cMax = fmtFx(plan.converted.max, plan.converted.max);
    out.push(`${c.fxUsing || "Using your rate"} (1 ${plan.converted.code} = ${plan.converted.rate} EGP): ${cMin}–${cMax} ${plan.converted.code}`);
  }
  out.push("", c.emergencyTitle || "Emergency numbers:");
  for (const e of plan.emergency) out.push(`- ${e.number} · ${e.title} (${e.arTitle})`);
  out.push("", `${c.checkedLabel || "Checked"}: ${plan.latestCheck}`, plan.pageUrl);
  return out.join("\n");
}

export function buildOfflineHtml(plan, data) {
  const c = data.copy || {};
  const isRtl = plan.lang === "ar";
  const dir = isRtl ? "rtl" : "ltr";
  const title = escapeHtml(c.packTitle || "First-Day Arrival Pack");
  const linesHtml = plan.lines
    .map((l) => `<li><span>${escapeHtml(l.title)} (×${l.count})</span><strong dir="ltr">${escapeHtml(fmtRange(l.min, l.max, "EGP"))}</strong></li>`)
    .join("");
  const stepsHtml = plan.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("");
  const emHtml = plan.emergency
    .map((e) => `<a class="em${e.visitor ? " vis" : ""}" href="tel:${escapeHtml(e.number)}"><span><strong>${escapeHtml(e.title)}</strong><br><small lang="ar" dir="rtl">${escapeHtml(e.arTitle)}</small></span><b dir="ltr">${escapeHtml(e.number)}</b></a>`)
    .join("");
  const hotelBlock = plan.hotelName ? `<p class="meta"><strong>${escapeHtml(plan.hotelName)}</strong></p>` : "";
  const quoteNote = plan.transferNeedsQuote ? `<p class="note">${escapeHtml(plan.quoteNote || "")}</p>` : "";
  const fxNote = plan.converted
    ? `<p class="meta">${escapeHtml(c.fxUsing || "Using your rate")} (1 ${escapeHtml(plan.converted.code)} = ${escapeHtml(plan.converted.rate)} EGP): <strong dir="ltr">${escapeHtml(fmtFx(plan.converted.min, plan.converted.max))}–${escapeHtml(fmtFx(plan.converted.max, plan.converted.max))} ${escapeHtml(plan.converted.code)}</strong></p>`
    : "";

  return `<!doctype html>
<html lang="${escapeHtml(plan.lang)}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | InEgypt</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:18px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;background:#f5f5f7;color:#111318;line-height:1.5}
.wrap{max-width:720px;margin:0 auto;display:grid;gap:14px}
.head{background:#090b0f;color:#fff;padding:20px;border-radius:18px;border-bottom:4px solid #f25c00}
.head h1{margin:4px 0 6px;font-size:24px}.head p{margin:0;color:#d1d5db;font-size:14px}.brand{color:#f25c00;font-weight:700;font-size:13px}
.card{background:#fff;border-radius:16px;padding:18px;border:1px solid #e5e7eb;display:grid;gap:10px}
.driver{border-inline-start:5px solid #2e4a78}.ar{font-size:22px;font-weight:700;margin:0}.en{font-size:15px;color:#4b5563;margin:0}
.rule{border-top:1px solid #e5e7eb;padding-top:10px;display:grid;gap:4px}
.tot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px}
.tot strong{font-size:26px}.pp{color:#1d6d43;font-weight:600;font-size:15px}
ul.lines{list-style:none;margin:0;padding:0;display:grid;gap:6px;border-top:1px solid #e5e7eb;padding-top:10px}
ul.lines li{display:flex;justify-content:space-between;gap:12px;font-size:14px}
.note{background:#fff3ec;border:1px solid #f5c2a3;padding:10px 12px;border-radius:10px;font-size:13.5px;margin:0}
.meta{margin:0;font-size:13px;color:#525866}
h2{margin:0;font-size:17px}ol{margin:0;padding-inline-start:1.3em;display:grid;gap:6px;font-size:14.5px}
.em-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}
.em{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;border:1px solid #d1d5db;border-inline-start:4px solid #b42318;text-decoration:none;color:#111318}
.em.vis{border-inline-start-color:#2e4a78}.em b{font-size:22px}.em small{color:#525866}
.foot{text-align:center;font-size:12px;color:#525866;padding-bottom:8px}
</style>
</head>
<body>
<main class="wrap">
  <header class="head">
    <div class="brand">${escapeHtml(c.offlineBrand || "InEgypt · Offline Arrival Pack")}</div>
    <h1>${title}</h1>
    <p>${escapeHtml(plan.district.label)} · ${escapeHtml(plan.method.label)} · ${escapeHtml(plan.arrivalTime.label)} · ${escapeHtml(c.travelersLabel || "Travelers")}: ${plan.travelers}</p>
  </header>
  <section class="card driver">
    ${hotelBlock}
    <p class="ar" lang="ar" dir="rtl">${escapeHtml(plan.driverAr)}</p>
    <p class="en">${escapeHtml(plan.driverLocal)}</p>
    <div class="rule">
      <p class="ar" lang="ar" dir="rtl" style="font-size:17px">${escapeHtml(plan.ruleAr)}</p>
      <p class="en" style="font-size:13.5px">${escapeHtml(plan.ruleLocal)}</p>
    </div>
  </section>
  <section class="card">
    <h2>${escapeHtml(c.totalLabel || "Estimated total")}</h2>
    <div class="tot"><strong dir="ltr">${escapeHtml(fmtRange(plan.total.min, plan.total.max, "EGP"))}</strong><span class="pp" dir="ltr">${escapeHtml(fmtRange(plan.perPerson.min, plan.perPerson.max, "EGP"))} ${escapeHtml(c.perPersonLabel || "")}</span></div>
    ${quoteNote}
    ${fxNote}
    <ul class="lines">${linesHtml}</ul>
    <p class="meta">${escapeHtml(c.checkedLabel || "Checked")}: ${escapeHtml(plan.latestCheck)}. ${escapeHtml(c.exclusions || "")}</p>
  </section>
  <section class="card">
    <h2>${escapeHtml(c.checklistTitle || "Checklist")}</h2>
    <ol>${stepsHtml}</ol>
  </section>
  <section class="card">
    <h2>${escapeHtml(c.emergencyTitle || "Emergency numbers")}</h2>
    <div class="em-grid">${emHtml}</div>
  </section>
  <footer class="foot">InEgypt · ${escapeHtml(plan.pageUrl)}</footer>
</main>
</body>
</html>`;
}

function wrapLines(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth || !current) {
      current = test;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  const used = lines.join(" ").split(/\s+/).filter(Boolean).length;
  const rest = words.slice(used).join(" ");
  if (rest) {
    let tail = rest;
    if (lines.length >= maxLines - 1 && ctx.measureText(tail).width > maxWidth) {
      while (tail.length > 3 && ctx.measureText(tail + "…").width > maxWidth) tail = tail.slice(0, -1);
      tail = tail.trimEnd() + "…";
    }
    lines.push(tail);
  }
  return lines.slice(0, maxLines);
}

function downloadPngCard(plan, data) {
  const c = data.copy || {};
  const W = 1080;
  const pad = 64, cardW = W - pad * 2;
  const isRtl = plan.lang === "ar";
  const sans = isRtl
    ? '"IBM Plex Sans Arabic", "Helvetica Neue", Arial, sans-serif'
    : '"Rubik", "Helvetica Neue", Arial, sans-serif';
  const arFont = '"IBM Plex Sans Arabic", "Helvetica Neue", Arial, sans-serif';

  // Measure dynamic card height so long hotel names and Russian labels never compress into 1 line.
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return;
  probe.font = `700 32px ${arFont}`;
  const arLines = wrapLines(probe, plan.driverAr, cardW - 76, 2);
  probe.font = `600 24px ${arFont}`;
  const ruleArLines = wrapLines(probe, plan.ruleAr, cardW - 76, 2);
  probe.font = `600 24px ${sans}`;
  const hotelLines = plan.hotelName ? wrapLines(probe, plan.hotelName, cardW - 76, 2) : [];
  probe.font = `500 23px ${sans}`;
  const localLines = wrapLines(probe, plan.driverLocal, cardW - 76, 2);
  probe.font = `400 21px ${sans}`;
  const ruleLocalLines = wrapLines(probe, plan.ruleLocal, cardW - 76, 2);
  const noteRaw = plan.transferNeedsQuote
    ? (plan.quoteNote || "")
    : `${c.checkedLabel || "Checked"}: ${plan.latestCheck} · ${plan.lines.map((l) => `${l.title} ×${l.count}`).join(", ")}`;
  probe.font = `500 20px ${sans}`;
  const noteLines = wrapLines(probe, noteRaw, cardW - 76, 3);

  const driverH = 54 + (hotelLines.length ? hotelLines.length * 34 + 14 : 0) + arLines.length * 46 + ruleArLines.length * 36 + 24 + localLines.length * 32 + ruleLocalLines.length * 30 + 20;
  const costH = 228 + noteLines.length * 28;
  const emRowH = 148, eGap = 20;
  const H = 276 + driverH + 30 + costH + 36 + (emRowH * 3 + eGap * 2) + 86;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const rr = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  ctx.fillStyle = "#F5F5F7";
  ctx.fillRect(0, 0, W, H);
  // Header
  ctx.fillStyle = "#090B0F";
  ctx.fillRect(0, 0, W, 232);
  ctx.fillStyle = "#F25C00";
  ctx.fillRect(0, 224, W, 8);
  const hx = isRtl ? W - pad : pad;
  ctx.direction = isRtl ? "rtl" : "ltr";
  ctx.textAlign = isRtl ? "right" : "left";
  ctx.fillStyle = "#F25C00";
  ctx.font = `700 26px ${sans}`;
  ctx.fillText("InEgypt", hx, 72);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 46px ${sans}`;
  ctx.fillText(c.packTitle || "First-Day Arrival Pack", hx, 134, cardW);
  ctx.fillStyle = "#D1D5DB";
  ctx.font = `400 23px ${sans}`;
  ctx.fillText(`${plan.airport?.code || "CAI"} · ${plan.district.label} · ${plan.method.label} · ${plan.travelers}`, hx, 184, cardW);

  // Driver Card block
  const driverY = 276;
  rr(pad, driverY, cardW, driverH, 24);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#E5E7EB";
  ctx.stroke();
  ctx.fillStyle = "#2E4A78";
  rr(isRtl ? pad + cardW - 12 : pad, driverY + 22, 12, driverH - 44, 6);
  ctx.fill();

  const tx = isRtl ? pad + cardW - 38 : pad + 38;
  let cy = driverY + 50;
  if (hotelLines.length) {
    ctx.direction = "ltr";
    ctx.textAlign = isRtl ? "right" : "left";
    ctx.fillStyle = "#2E4A78";
    ctx.font = `600 24px ${sans}`;
    for (const line of hotelLines) { ctx.fillText(line, tx, cy); cy += 34; }
    cy += 14;
  }
  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.fillStyle = "#111318";
  ctx.font = `700 32px ${arFont}`;
  for (const line of arLines) { ctx.fillText(line, pad + cardW - 38, cy); cy += 46; }
  ctx.font = `600 24px ${arFont}`;
  ctx.fillStyle = "#2E4A78";
  for (const line of ruleArLines) { ctx.fillText(line, pad + cardW - 38, cy); cy += 36; }
  cy += 20;
  ctx.direction = isRtl ? "rtl" : "ltr";
  ctx.textAlign = isRtl ? "right" : "left";
  ctx.fillStyle = "#525866";
  ctx.font = `500 23px ${sans}`;
  for (const line of localLines) { ctx.fillText(line, tx, cy); cy += 32; }
  ctx.font = `400 21px ${sans}`;
  for (const line of ruleLocalLines) { ctx.fillText(line, tx, cy); cy += 30; }

  // Cost Summary block
  const costY = driverY + driverH + 30;
  rr(pad, costY, cardW, costH, 24);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = "#E5E7EB";
  ctx.stroke();
  ctx.fillStyle = "#1D6D43";
  rr(isRtl ? pad + cardW - 12 : pad, costY + 22, 12, costH - 44, 6);
  ctx.fill();
  ctx.fillStyle = "#525866";
  ctx.font = `600 24px ${sans}`;
  ctx.fillText(c.totalLabel || "Estimated total", tx, costY + 62);
  ctx.direction = "ltr";
  ctx.textAlign = isRtl ? "right" : "left";
  ctx.fillStyle = "#111318";
  ctx.font = `700 56px "Rubik", "Helvetica Neue", Arial, sans-serif`;
  ctx.fillText(fmtRange(plan.total.min, plan.total.max, "EGP"), tx, costY + 130);
  ctx.fillStyle = "#1D6D43";
  ctx.font = `600 26px ${sans}`;
  ctx.fillText(`${fmtRange(plan.perPerson.min, plan.perPerson.max, "EGP")} ${c.perPersonLabel || ""}`, tx, costY + 178);
  ctx.direction = isRtl ? "rtl" : "ltr";
  ctx.fillStyle = plan.transferNeedsQuote ? "#B84400" : "#525866";
  ctx.font = `500 20px ${sans}`;
  let ny = costY + 226;
  for (const line of noteLines) { ctx.fillText(line, tx, ny); ny += 28; }

  // Emergency 2x3 grid with wrapped titles for long RU/AR labels
  const emY = costY + costH + 36, ew = (cardW - eGap) / 2;
  plan.emergency.slice(0, 6).forEach((e, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = isRtl ? pad + cardW - ew - col * (ew + eGap) : pad + col * (ew + eGap);
    const y = emY + row * (emRowH + eGap);
    rr(x, y, ew, emRowH, 18);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = "#E5E7EB";
    ctx.stroke();
    ctx.fillStyle = e.visitor ? "#2E4A78" : "#B42318";
    rr(isRtl ? x + ew - 10 : x, y + 16, 10, emRowH - 32, 5);
    ctx.fill();
    const etx = isRtl ? x + ew - 24 : x + 24;
    const textMax = ew - 178;
    ctx.direction = isRtl ? "rtl" : "ltr";
    ctx.textAlign = isRtl ? "right" : "left";
    ctx.fillStyle = "#111318";
    ctx.font = `700 22px ${sans}`;
    const tLines = wrapLines(ctx, e.title, textMax, 2);
    tLines.forEach((ln, li) => ctx.fillText(ln, etx, y + 48 + li * 27));
    ctx.fillStyle = "#525866";
    ctx.font = `500 18px ${arFont}`;
    ctx.fillText(e.arTitle, etx, y + (tLines.length > 1 ? 108 : 88), textMax);
    ctx.direction = "ltr";
    ctx.textAlign = isRtl ? "left" : "right";
    ctx.fillStyle = e.visitor ? "#2E4A78" : "#B42318";
    ctx.font = `700 40px "Rubik", "Helvetica Neue", Arial, sans-serif`;
    ctx.fillText(String(e.number), isRtl ? x + 20 : x + ew - 20, y + 84);
  });

  ctx.direction = "ltr";
  ctx.textAlign = "center";
  ctx.fillStyle = "#525866";
  ctx.font = `500 22px "Rubik", "Helvetica Neue", Arial, sans-serif`;
  ctx.fillText(plan.pageUrl, W / 2, H - 36);

  const link = document.createElement("a");
  link.download = `inegypt-first-day-${plan.lang}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function enhance(root) {
  const dataEl = document.getElementById("first-day-data");
  if (!dataEl || !root) return;
  const data = JSON.parse(dataEl.textContent);
  const c = data.copy || {};
  const STORE_KEY = "inegypt_first_day";
  const airports = Array.isArray(data.airports) && data.airports.length
    ? data.airports
    : [{ id: "cai", code: "CAI", label: "Cairo (CAI)", districts: data.districts || [] }];
  const findAirport = (id) => airports.find((a) => a.id === id) || airports[0];
  const currentRouteKey = (s) => `${s.airportId}:${s.districtId}:${s.methodId}`;

  const currentDestKey = (s) => `${s.airportId}:${s.districtId}`;

  const defaults = () => ({
    airportId: airports[0].id,
    districtId: airports[0].districts[0].id,
    methodId: data.methods[0].id,
    timeId: data.arrivalTimes[0].id,
    travelers: 2,
    hotelName: "",
    hotelNames: {},
    customQuote: "",
    customQuotes: {},
    extras: Object.fromEntries(data.extras.map((e) => [e.id, !!e.defaultOn])),
    fxCode: "USD",
    fxRate: "",
    fxRates: {},
  });

  const readDriverHandoff = () => {
    try {
      const dc = JSON.parse(sessionStorage.getItem("inegypt_driver_card") || "null");
      if (!dc || typeof dc !== "object") return null;
      const cai = findAirport("cai");
      const validDist = cai.districts.some((d) => d.id === dc.areaId) ? dc.areaId : null;
      const validMethod = data.methods.some((m) => m.id === dc.methodId) ? dc.methodId : null;
      if (!validDist && !validMethod) return null;
      return { airportId: "cai", districtId: validDist || cai.districts[0].id, methodId: validMethod || data.methods[0].id };
    } catch { return null; }
  };

  let hadSavedPlan = false;
  const loadState = () => {
    const base = defaults();
    try {
      const s = JSON.parse(sessionStorage.getItem(STORE_KEY) || "null");
      if (s && typeof s === "object") {
        hadSavedPlan = true;
        const ap = findAirport(s.airportId);
        base.airportId = ap.id;
        if (ap.districts.some((d) => d.id === s.districtId)) base.districtId = s.districtId;
        else base.districtId = ap.districts[0].id;
        if (data.methods.some((m) => m.id === s.methodId)) base.methodId = s.methodId;
        if (data.arrivalTimes.some((t) => t.id === s.timeId)) base.timeId = s.timeId;
        if (Number.isFinite(s.travelers)) base.travelers = Math.max(1, Math.min(12, Math.floor(s.travelers)));
        if (s.hotelNames && typeof s.hotelNames === "object") {
          for (const [k, v] of Object.entries(s.hotelNames)) {
            if (typeof v === "string") base.hotelNames[k] = v.slice(0, 80);
          }
          base.hotelName = base.hotelNames[currentDestKey(base)] || "";
        } else if (typeof s.hotelName === "string") {
          base.hotelName = s.hotelName.slice(0, 80);
          if (base.hotelName) base.hotelNames[currentDestKey(base)] = base.hotelName;
        }
        if (s.customQuotes && typeof s.customQuotes === "object") {
          for (const [k, v] of Object.entries(s.customQuotes)) {
            if (typeof v === "string" || typeof v === "number") base.customQuotes[k] = String(v);
          }
          base.customQuote = base.customQuotes[currentRouteKey(base)] || "";
        } else if (typeof s.customQuote === "string" || typeof s.customQuote === "number") {
          base.customQuote = String(s.customQuote);
          if (base.customQuote) base.customQuotes[currentRouteKey(base)] = base.customQuote;
        }
        if (s.extras && typeof s.extras === "object") {
          for (const ex of data.extras) {
            if (typeof s.extras[ex.id] === "boolean") base.extras[ex.id] = s.extras[ex.id];
          }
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
      } else {
        // First visit: automatically seed from Cairo driver card if traveler already chose a route there.
        const handoff = readDriverHandoff();
        if (handoff) {
          base.airportId = handoff.airportId;
          base.districtId = handoff.districtId;
          base.methodId = handoff.methodId;
        }
      }
    } catch { /* sessionStorage unavailable */ }
    return base;
  };

  let state = loadState();
  // Deep-link ?airport=hrg|ssh (strip ONLY airport param afterward).
  const urlParams = new URLSearchParams(location.search);
  const reqAirport = urlParams.get("airport");
  const validReqAirport = reqAirport && airports.some((a) => a.id === reqAirport) ? reqAirport : null;
  const fromDriverParam = urlParams.get("from") === "driver";
  if (validReqAirport || fromDriverParam) {
    if (validReqAirport) urlParams.delete("airport");
    if (fromDriverParam) urlParams.delete("from");
    try {
      const qs = urlParams.toString();
      history.replaceState(null, "", location.pathname + (qs ? `?${qs}` : "") + location.hash);
    } catch { /* ignore */ }
  }
  if (validReqAirport && !hadSavedPlan) {
    const ap = findAirport(validReqAirport);
    state.airportId = ap.id;
    state.districtId = ap.districts[0].id;
    state.hotelName = state.hotelNames[currentDestKey(state)] || "";
    state.customQuote = state.customQuotes[currentRouteKey(state)] || "";
  }

  const saveState = (plan) => {
    try {
      const transferLine = plan?.lines?.find((l) => l.id === "transfer" && plan.transfer?.source === "custom");
      const lastRouteSummary = plan ? {
        airportId: plan.airport.id,
        airportCode: plan.airport.code,
        districtId: plan.district.id,
        districtLabel: plan.district.label,
        methodId: plan.method.id,
        methodLabel: plan.method.label,
        amount: transferLine ? transferLine.min : 0,
        transferTitle: transferLine ? transferLine.title : "",
      } : null;
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ ...state, lastRouteSummary }));
    } catch { /* ignore */ }
  };

  const airportBtns = [...root.querySelectorAll("[data-fd-airport]")];
  const districtGroup = root.querySelector("[data-fd-district-group]");
  const methodBtns = [...root.querySelectorAll("[data-fd-method]")];
  const timeBtns = [...root.querySelectorAll("[data-fd-time]")];
  const tMinus = root.querySelector("[data-fd-travelers-minus]");
  const tOut = root.querySelector("[data-fd-travelers-out]");
  const tPlus = root.querySelector("[data-fd-travelers-plus]");
  const hotelInput = root.querySelector("#fd-hotel");
  const quoteInput = root.querySelector("#fd-custom-quote");
  const quoteHint = root.querySelector("[data-fd-quote-hint]");
  const extraChecks = [...root.querySelectorAll("[data-fd-extra]")];
  const fxCodeInput = root.querySelector("#fd-fx-code");
  const fxRateInput = root.querySelector("#fd-fx-rate");
  const fxPresetBtns = [...root.querySelectorAll("[data-fd-fx-preset]")];
  const metaEl = root.querySelector("[data-fd-pack-meta]");
  const driverHotelEl = root.querySelector("[data-fd-driver-hotel]");
  const driverArEl = root.querySelector("[data-fd-driver-ar]");
  const driverLocalEl = root.querySelector("[data-fd-driver-local]");
  const ruleArEl = root.querySelector("[data-fd-rule-ar]");
  const ruleLocalEl = root.querySelector("[data-fd-rule-local]");
  const totalEl = root.querySelector("[data-fd-total]");
  const ppEl = root.querySelector("[data-fd-pp]");
  const quoteNoteEl = root.querySelector("[data-fd-quote-note]");
  const fxEl = root.querySelector("[data-fd-fx]");
  const linesEl = root.querySelector("[data-fd-lines]");
  const stepsEl = root.querySelector("[data-fd-steps]");
  const statusEl = root.querySelector("[data-fd-status]");
  const handoffBanner = root.querySelector("[data-fd-handoff]");

  const syncRouteFields = () => {
    state.customQuote = state.customQuotes[currentRouteKey(state)] || "";
    if (quoteInput) quoteInput.value = state.customQuote;
    state.hotelName = state.hotelNames[currentDestKey(state)] || "";
    if (hotelInput) hotelInput.value = state.hotelName;
  };
  const syncRouteQuote = () => {
    state.customQuote = state.customQuotes[currentRouteKey(state)] || "";
    if (quoteInput) quoteInput.value = state.customQuote;
  };
  const rebuildDistrictBtns = () => {
    if (!districtGroup) return;
    const ap = findAirport(state.airportId);
    districtGroup.replaceChildren(...ap.districts.map((d) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "driver-pill";
      btn.dataset.fdDistrict = d.id;
      btn.setAttribute("aria-pressed", String(d.id === state.districtId));
      btn.textContent = d.label;
      btn.addEventListener("click", () => {
        if (d.id === state.districtId) return;
        state.districtId = d.id;
        syncRouteFields();
        render();
      });
      return btn;
    }));
  };

  const flash = (msg) => {
    if (!statusEl) return;
    statusEl.textContent = msg;
    setTimeout(() => { if (statusEl.textContent === msg) statusEl.textContent = ""; }, 2600);
  };

  function syncInputs() {
    rebuildDistrictBtns();
    syncRouteFields();
    fxCodeInput.value = state.fxCode || "USD";
    fxRateInput.value = state.fxRate;
    const activeFx = normalizeCurrencyCode(state.fxCode);
    fxPresetBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fdFxPreset === activeFx)));
    extraChecks.forEach((cb) => { cb.checked = !!state.extras[cb.dataset.fdExtra]; });
  }

  function render() {
    const plan = buildArrivalPlan(data, state);
    saveState(plan);
    airportBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fdAirport === plan.airport.id)));
    root.querySelectorAll("[data-fd-district]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fdDistrict === plan.district.id)));
    methodBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fdMethod === plan.method.id)));
    timeBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fdTime === plan.arrivalTime.id)));
    const activeFx = normalizeCurrencyCode(state.fxCode);
    fxPresetBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fdFxPreset === activeFx)));
    tOut.textContent = String(plan.travelers);
    tMinus.disabled = plan.travelers <= 1;
    tPlus.disabled = plan.travelers >= 12;

    const isRedSea = plan.airport.id !== "cai";
    const needsDowntownHint = !isRedSea && plan.district.downtownEstimateValid && plan.method.id !== "hotel";
    quoteHint.textContent = isRedSea ? (c.quoteHintRedSea || c.quoteHintNeeded) : (needsDowntownHint ? c.quoteHintVerified : c.quoteHintNeeded);
    metaEl.textContent = `${plan.airport.code} · ${plan.district.label} · ${plan.method.label} · ${c.travelersLabel}: ${plan.travelers}`;

    if (driverHotelEl) {
      driverHotelEl.hidden = !plan.hotelName;
      driverHotelEl.textContent = plan.hotelName || "";
    }
    driverArEl.textContent = plan.driverAr;
    driverLocalEl.textContent = plan.driverLocal;
    ruleArEl.textContent = plan.ruleAr;
    ruleLocalEl.textContent = plan.ruleLocal;

    totalEl.textContent = fmtRange(plan.total.min, plan.total.max, "EGP");
    ppEl.textContent = `${fmtRange(plan.perPerson.min, plan.perPerson.max, "EGP")} ${c.perPersonLabel}`;
    if (plan.transferNeedsQuote) {
      quoteNoteEl.hidden = false;
      quoteNoteEl.textContent = plan.quoteNote;
    } else {
      quoteNoteEl.hidden = true;
      quoteNoteEl.textContent = "";
    }
    if (plan.converted) {
      fxEl.hidden = false;
      const cMin = fmtFx(plan.converted.min, plan.converted.max);
      const cMax = fmtFx(plan.converted.max, plan.converted.max);
      const ppMin = fmtFx(plan.converted.perPersonMin, plan.converted.max);
      const ppMax = fmtFx(plan.converted.perPersonMax, plan.converted.max);
      fxEl.textContent = `${c.fxUsing} (1 ${plan.converted.code} = ${plan.converted.rate} EGP): ${cMin}–${cMax} ${plan.converted.code} · ${ppMin}–${ppMax} ${plan.converted.code} ${c.perPersonLabel}`;
    } else {
      fxEl.hidden = true;
      fxEl.textContent = "";
    }

    linesEl.replaceChildren(...plan.lines.map((l) => {
      const li = document.createElement("li");
      const nameSpan = document.createElement("span");
      nameSpan.textContent = `${l.title} (×${l.count})`;
      const val = document.createElement("bdi");
      val.setAttribute("dir", "ltr");
      val.textContent = fmtRange(l.min, l.max, "EGP");
      li.append(nameSpan, val);
      return li;
    }));
    stepsEl.replaceChildren(...plan.steps.map((s) => {
      const li = document.createElement("li");
      li.textContent = s;
      return li;
    }));
  }

  airportBtns.forEach((b) => b.addEventListener("click", () => {
    const ap = findAirport(b.dataset.fdAirport);
    if (ap.id === state.airportId) return;
    state.airportId = ap.id;
    state.districtId = ap.districts[0].id;
    rebuildDistrictBtns();
    syncRouteFields();
    render();
  }));
  methodBtns.forEach((b) => b.addEventListener("click", () => {
    state.methodId = b.dataset.fdMethod;
    syncRouteQuote();
    render();
  }));
  timeBtns.forEach((b) => b.addEventListener("click", () => { state.timeId = b.dataset.fdTime; render(); }));
  tMinus?.addEventListener("click", () => { state.travelers = Math.max(1, state.travelers - 1); render(); });
  tPlus?.addEventListener("click", () => { state.travelers = Math.min(12, state.travelers + 1); render(); });
  hotelInput?.addEventListener("input", () => {
    const val = hotelInput.value.slice(0, 80);
    state.hotelName = val;
    state.hotelNames[currentDestKey(state)] = val;
    render();
  });
  quoteInput?.addEventListener("input", () => {
    state.customQuote = quoteInput.value;
    state.customQuotes[currentRouteKey(state)] = quoteInput.value;
    render();
  });
  extraChecks.forEach((cb) => cb.addEventListener("change", () => { state.extras[cb.dataset.fdExtra] = cb.checked; render(); }));
  const applyFxCode = (nextCode) => {
    state.fxCode = nextCode;
    state.fxRate = state.fxRates[nextCode] || "";
    if (fxRateInput) fxRateInput.value = state.fxRate;
    render();
  };
  fxCodeInput?.addEventListener("input", () => applyFxCode(normalizeCurrencyCode(fxCodeInput.value)));
  fxPresetBtns.forEach((b) => b.addEventListener("click", () => {
    if (fxCodeInput) fxCodeInput.value = b.dataset.fdFxPreset;
    applyFxCode(b.dataset.fdFxPreset);
  }));
  fxRateInput?.addEventListener("input", () => {
    const code = normalizeCurrencyCode(state.fxCode);
    state.fxRate = fxRateInput.value;
    state.fxRates[code] = fxRateInput.value;
    render();
  });

  // Non-destructive handoff banner when arriving from Cairo driver card OR an airport link with an existing saved plan.
  if (handoffBanner && hadSavedPlan && (fromDriverParam || validReqAirport)) {
    const handoff = fromDriverParam
      ? readDriverHandoff()
      : { airportId: validReqAirport, districtId: findAirport(validReqAirport).districts[0].id, methodId: state.methodId };
    if (handoff && (handoff.airportId !== state.airportId || handoff.districtId !== state.districtId || (fromDriverParam && handoff.methodId !== state.methodId))) {
      handoffBanner.hidden = false;
      handoffBanner.querySelector("[data-fd-handoff-apply]")?.addEventListener("click", () => {
        state.airportId = handoff.airportId;
        state.districtId = handoff.districtId;
        if (fromDriverParam) state.methodId = handoff.methodId;
        syncInputs();
        handoffBanner.hidden = true;
        render();
      });
      handoffBanner.querySelector("[data-fd-handoff-keep]")?.addEventListener("click", () => {
        handoffBanner.hidden = true;
      });
    }
  }

  root.querySelector("[data-fd-save-html]")?.addEventListener("click", () => {
    const plan = buildArrivalPlan(data, state);
    const blob = new Blob([buildOfflineHtml(plan, data)], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `inegypt-first-day-${plan.lang}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash(c.savedHtmlMsg || "Offline HTML downloaded");
  });
  root.querySelector("[data-fd-save-png]")?.addEventListener("click", () => {
    downloadPngCard(buildArrivalPlan(data, state), data);
    flash(c.savedPngMsg || "PNG card downloaded");
  });
  root.querySelector("[data-fd-copy]")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(formatArrivalText(buildArrivalPlan(data, state), data));
      flash(c.copiedMsg || "Copied");
    } catch { /* clipboard unavailable */ }
  });
  root.querySelector("[data-fd-reset]")?.addEventListener("click", () => {
    state = defaults();
    try { sessionStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
    syncInputs();
    render();
  });

  syncInputs();
  render();
}

if (typeof document !== "undefined") enhance(document.getElementById("first-day-planner"));
