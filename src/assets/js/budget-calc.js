// Pure calculation + summary helpers for the Cairo First-Day Budget Calculator.
// Exported so scripts/test-budget-calc.mjs can verify all pricing rules independently of the DOM.

const fmtNum = (n) => new Intl.NumberFormat("en-US").format(Math.round(n));
export function normalizeCurrencyCode(raw) {
  const s = String(raw || "").trim().replace(/\.+$/, "").toUpperCase();
  if (!s) return "USD";
  if (/₽|^(?:РУБ\p{L}*|Р\.?)$/u.test(s)) return "RUB";
  if (/€|^ЕВР\p{L}*$/u.test(s)) return "EUR";
  if (/\$|^(?:ДОЛ\p{L}*|УСД)$/u.test(s)) return "USD";
  if (/£|^(?:ФУНТ\p{L}*|ГБП)$/u.test(s)) return "GBP";
  if (/^ДИР\p{L}*$/u.test(s)) return "AED";
  if (/^(?:РИАЛ\p{L}*|САР)$/u.test(s)) return "SAR";
  if (/₴|^ГРН\p{L}*$/u.test(s)) return "UAH";
  if (/₸|^ТЕНГЕ$/u.test(s)) return "KZT";
  const cleaned = s.replace(/[^\p{L}]/gu, "").slice(0, 4);
  return cleaned || "USD";
}

const fmtFx = (n, refMax) => (refMax >= 100 ? fmtNum(Math.round(n)) : Number(n).toFixed(2));
const fmtRange = (min, max, unit = "EGP") => {
  const num = min === max ? fmtNum(min) : `${fmtNum(min)}–${fmtNum(max)}`;
  return unit ? `${num} ${unit}` : num;
};

export function calculateBudget(items, state) {
  const travelers = Math.max(1, Math.min(12, Math.floor(Number(state.travelers) || 1)));
  const quantities = state.quantities || {};
  const includeTip = !!state.includeTip;
  const tipMinPct = Number(state.tipMin ?? 10);
  const tipMaxPct = Number(state.tipMax ?? 15);
  const fxCode = normalizeCurrencyCode(state.fxCode);
  const rawFxRate = (state.fxRates && Object.prototype.hasOwnProperty.call(state.fxRates, fxCode))
    ? state.fxRates[fxCode]
    : state.fxRate;
  const fxRate = rawFxRate !== "" && rawFxRate != null ? Number(rawFxRate) : NaN;
  const hasFx = Number.isFinite(fxRate) && fxRate > 0;
  const category = state.category || "foreign_adult";
  const categoryTicketId = state.categoryTicketId || null;
  const rawCatQuote = (state.categoryQuotes && Object.prototype.hasOwnProperty.call(state.categoryQuotes, category))
    ? state.categoryQuotes[category]
    : state.categoryQuote;
  const parsedCatQuote = rawCatQuote !== "" && rawCatQuote != null ? Number(rawCatQuote) : NaN;
  const hasCatQuote = Number.isFinite(parsedCatQuote) && parsedCatQuote > 0 && parsedCatQuote <= 50000;
  const categoriesList = Array.isArray(state.categories) ? state.categories : [];
  const activeCat = categoriesList.find((c) => c.id === category) || null;
  const FALLBACK_CAT_LABELS = {
    foreign_adult: "Foreign adult",
    foreign_student: "Foreign student",
    egyptian_arab: "Egyptian / Arab",
  };
  const catLabel = activeCat?.shortLabel || activeCat?.label || FALLBACK_CAT_LABELS[category] || category;
  const customTickets = Array.isArray(state.customTickets) ? state.customTickets : [];
  const customQuotes = state.customQuotes || {};

  let totalMin = 0;
  let totalMax = 0;
  let foodMin = 0;
  let foodMax = 0;
  const unknowns = [];

  const lines = items.map((item) => {
    const qty = Math.max(0, Math.min(20, Math.floor(Number(quantities[item.id] ?? item.defaultQty) || 0)));
    // Shared items (per_vehicle, per_item, per_day) are NEVER multiplied by traveler count.
    const count = item.basis === "per_person" ? qty * travelers : qty;
    let unitMin = item.min;
    let unitMax = item.max;
    let needsQuote = false;
    let lineTitle = item.title;
    if (categoryTicketId && item.id === categoryTicketId && category !== "foreign_adult") {
      lineTitle = `${state.ticketBaseTitle || "Giza Plateau area entry"} (${catLabel})`;
      if (hasCatQuote) {
        unitMin = Math.round(parsedCatQuote);
        unitMax = Math.round(parsedCatQuote);
      } else {
        unitMin = 0;
        unitMax = 0;
        needsQuote = true;
        if (qty > 0) unknowns.push(lineTitle);
      }
    }
    const min = unitMin * count;
    const max = unitMax * count;
    totalMin += min;
    totalMax += max;
    if (item.isFood) {
      foodMin += min;
      foodMax += max;
    }
    return { id: item.id, title: lineTitle, basis: item.basis, qty, count, unitMin, unitMax, min, max, active: qty > 0, isFood: !!item.isFood, needsQuote };
  });

  for (const ct of customTickets) {
    const raw = customQuotes[ct.id];
    const q = raw !== "" && raw != null ? Number(raw) : NaN;
    if (Number.isFinite(q) && q > 0 && q <= 50000) {
      const unit = Math.round(q);
      const count = ct.basis === "per_person" ? travelers : 1;
      const min = unit * count;
      const max = unit * count;
      totalMin += min;
      totalMax += max;
      lines.push({ id: ct.id, title: ct.title, basis: ct.basis || "per_person", qty: 1, count, min, max, active: true, isFood: false, isCustom: true });
    } else {
      unknowns.push(ct.title);
    }
  }

  const tipMin = includeTip && foodMax > 0 ? Math.round((foodMin * tipMinPct) / 100) : 0;
  const tipMax = includeTip && foodMax > 0 ? Math.round((foodMax * tipMaxPct) / 100) : 0;
  totalMin += tipMin;
  totalMax += tipMax;

  const perPerson = {
    min: Math.round(totalMin / travelers),
    max: Math.round(totalMax / travelers),
  };

  const converted = hasFx ? {
    rate: fxRate,
    min: +(totalMin / fxRate).toFixed(2),
    max: +(totalMax / fxRate).toFixed(2),
    perPersonMin: +((totalMin / travelers) / fxRate).toFixed(2),
    perPersonMax: +((totalMax / travelers) / fxRate).toFixed(2),
  } : null;

  return {
    travelers,
    lines,
    food: { min: foodMin, max: foodMax },
    tip: { min: tipMin, max: tipMax, active: includeTip && foodMax > 0 },
    total: { min: totalMin, max: totalMax },
    perPerson,
    converted,
    unknowns,
  };
}

export function formatSummary(result, data, state) {
  const { copy } = data;
  const code = normalizeCurrencyCode(state.fxCode);
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const activeCat = state.category ? categories.find((c) => c.id === state.category) : null;
  const catShort = activeCat?.shortLabel || activeCat?.label || "";
  const headerMeta = catShort
    ? `${copy.travelers}: ${result.travelers} · ${catShort}`
    : `${copy.travelers}: ${result.travelers}`;
  const rows = result.lines
    .filter((l) => l.active && !l.needsQuote)
    .map((l) => {
      let title = l.title;
      if (data.categoryTicketId && l.id === data.categoryTicketId && activeCat && copy.ticketBaseTitle) {
        title = `${copy.ticketBaseTitle} (${catShort})`;
      }
      return `- ${title} (×${l.count}): ${fmtRange(l.min, l.max, copy.currency)}`;
    });
  if (result.tip.active) {
    rows.push(`- ${copy.tipLabel}: ${fmtRange(result.tip.min, result.tip.max, copy.currency)}`);
  }
  const out = [
    `${copy.title} (${headerMeta})`,
    ...rows,
    `${copy.totalLabel}: ${fmtRange(result.total.min, result.total.max, copy.currency)} (${fmtRange(result.perPerson.min, result.perPerson.max, copy.currency)} ${copy.perPersonLabel})`,
  ];
  if (result.unknowns?.length && copy.unknownsLabel) {
    out.push(`${copy.unknownsLabel}: ${result.unknowns.join(", ")}`);
  }
  if (result.converted) {
    const cMin = fmtFx(result.converted.min, result.converted.max);
    const cMax = fmtFx(result.converted.max, result.converted.max);
    out.push(`${copy.fxUsing} (1 ${code} = ${result.converted.rate} ${copy.currency}): ${cMin}–${cMax} ${code}`);
  }
  out.push(`${copy.checkedLabel}: ${copy.latestCheck}`);
  out.push(data.customTickets?.length ? (copy.exclusionsBase || copy.exclusions) : copy.exclusions);
  out.push(copy.pageUrl);
  return out.join("\n");
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) if (c != null && c !== false) node.append(c);
  return node;
}

function enhance(mount) {
  const dataEl = document.getElementById("budget-data");
  const staticEl = document.querySelector("[data-budget-static]");
  if (!dataEl || !mount) return;
  const data = JSON.parse(dataEl.textContent);
  const { items, copy } = data;
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const customTickets = Array.isArray(data.customTickets) ? data.customTickets : [];
  const categoryTicketId = data.categoryTicketId || null;

  const hasTip = copy.tipMin != null && copy.tipMax != null;
  const hasAddons = items.some((i) => i.group === "addon");
  const initialTravelers = Math.max(1, Math.min(12, Math.floor(Number(copy.defaultTravelers) || 2)));

  const section = mount.closest("section");
  const storeKey = section?.id ? `inegypt_calc_${section.id}` : null;
  const itemIds = new Set(items.map((i) => i.id));
  const categoryIds = new Set(categories.map((c) => c.id));
  const defaultState = () => ({
    travelers: initialTravelers,
    quantities: Object.fromEntries(items.map((item) => [item.id, item.defaultQty])),
    includeTip: false,
    tipMin: hasTip ? copy.tipMin : 0,
    tipMax: hasTip ? copy.tipMax : 0,
    fxCode: "USD",
    fxRate: "",
    fxRates: {},
    category: categories[0]?.id || "foreign_adult",
    categoryTicketId,
    categoryQuote: "",
    categoryQuotes: {},
    categories,
    ticketBaseTitle: copy.ticketBaseTitle || "",
    customTickets,
    customQuotes: Object.fromEntries(customTickets.map((ct) => [ct.id, ""])),
  });
  const loadState = () => {
    const base = defaultState();
    if (!storeKey) return base;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storeKey) || "null");
      if (!saved || typeof saved !== "object") return base;
      if (Number.isFinite(saved.travelers)) base.travelers = Math.max(1, Math.min(12, Math.floor(saved.travelers)));
      if (saved.quantities && typeof saved.quantities === "object") {
        for (const [k, v] of Object.entries(saved.quantities)) {
          if (itemIds.has(k) && Number.isFinite(Number(v))) base.quantities[k] = Math.max(0, Math.min(20, Math.floor(Number(v))));
        }
      }
      if (hasTip && typeof saved.includeTip === "boolean") base.includeTip = saved.includeTip;
      if (typeof saved.fxCode === "string") base.fxCode = normalizeCurrencyCode(saved.fxCode);
      if (saved.fxRates && typeof saved.fxRates === "object") {
        for (const [k, v] of Object.entries(saved.fxRates)) {
          if (typeof v === "string" || typeof v === "number") base.fxRates[normalizeCurrencyCode(k)] = String(v);
        }
        base.fxRate = base.fxRates[base.fxCode] || "";
      } else if (typeof saved.fxRate === "string" || typeof saved.fxRate === "number") {
        base.fxRate = String(saved.fxRate);
        if (base.fxRate) base.fxRates[base.fxCode] = base.fxRate;
      }
      if (categories.length && categoryIds.has(saved.category)) base.category = saved.category;
      if (saved.categoryQuotes && typeof saved.categoryQuotes === "object") {
        for (const [k, v] of Object.entries(saved.categoryQuotes)) {
          if (categoryIds.has(k) && (typeof v === "string" || typeof v === "number")) base.categoryQuotes[k] = String(v);
        }
        base.categoryQuote = base.categoryQuotes[base.category] || "";
      } else if (typeof saved.categoryQuote === "string" || typeof saved.categoryQuote === "number") {
        base.categoryQuote = String(saved.categoryQuote);
        if (base.categoryQuote && base.category !== "foreign_adult") base.categoryQuotes[base.category] = base.categoryQuote;
      }
      if (saved.customQuotes && typeof saved.customQuotes === "object") {
        for (const ct of customTickets) {
          const val = saved.customQuotes[ct.id];
          if (typeof val === "string" || typeof val === "number") base.customQuotes[ct.id] = String(val);
        }
      }
    } catch { /* sessionStorage unavailable */ }
    return base;
  };
  const saveState = () => {
    if (!storeKey) return;
    try {
      sessionStorage.setItem(storeKey, JSON.stringify({
        travelers: state.travelers,
        quantities: state.quantities,
        includeTip: state.includeTip,
        fxCode: state.fxCode,
        fxRate: state.fxRate,
        fxRates: state.fxRates,
        category: state.category,
        categoryQuote: state.categoryQuote,
        categoryQuotes: state.categoryQuotes,
        customQuotes: state.customQuotes,
      }));
    } catch { /* ignore */ }
  };
  let state = loadState();

  const basisLabel = (basis) => ({
    per_vehicle: copy.perVehicle,
    per_person: copy.perPerson,
    per_item: copy.perItem,
    per_day: copy.perDay,
  }[basis] || copy.perItem);

  const rowRefs = new Map();
  const buildRow = (item) => {
    const minus = el("button", { type: "button", "aria-label": `${copy.decrease} ${item.title}`, text: "−" });
    const qtyOut = el("output", { "aria-live": "polite", text: String(state.quantities[item.id]) });
    const plus = el("button", { type: "button", "aria-label": `${copy.increase} ${item.title}`, text: "+" });
    const subOut = el("span", { class: "budget-row__sub" });
    const titleEl = el("span", { class: "budget-row__title", text: item.title });
    const unitEl = el("bdi", { dir: "ltr", text: fmtRange(item.min, item.max, item.currency) });
    const metaKids = [
      el("span", { class: "budget-row__basis", text: basisLabel(item.basis) }),
      unitEl,
    ];
    if (item.guideHref) {
      metaKids.push(el("a", { href: item.guideHref, text: item.guideLabel }));
    }
    const row = el("div", { class: "budget-row" }, [
      el("div", { class: "budget-row__info" }, [
        titleEl,
        el("span", { class: "budget-row__meta" }, metaKids),
      ]),
      el("div", { class: "budget-row__controls" }, [
        el("div", { class: "budget-stepper" }, [minus, qtyOut, plus]),
        subOut,
      ]),
    ]);
    minus.addEventListener("click", () => {
      state.quantities[item.id] = Math.max(0, (state.quantities[item.id] || 0) - 1);
      render();
    });
    plus.addEventListener("click", () => {
      state.quantities[item.id] = Math.min(20, (state.quantities[item.id] || 0) + 1);
      render();
    });
    rowRefs.set(item.id, { row, titleEl, unitEl, minus, qtyOut, plus, subOut });
    return row;
  };

  // Travelers stepper
  const tMinus = el("button", { type: "button", "aria-label": `${copy.decrease} ${copy.travelers}`, text: "−" });
  const tOut = el("output", { "aria-live": "polite", text: String(initialTravelers) });
  const tPlus = el("button", { type: "button", "aria-label": `${copy.increase} ${copy.travelers}`, text: "+" });
  const travelersLabelEl = el("span", { class: "budget-travelers__label", text: copy.travelers });
  tMinus.addEventListener("click", () => { state.travelers = Math.max(1, state.travelers - 1); render(); });
  tPlus.addEventListener("click", () => { state.travelers = Math.min(12, state.travelers + 1); render(); });

  const travelersBar = el("div", { class: "budget-travelers" }, [
    travelersLabelEl,
    el("div", { class: "budget-stepper" }, [tMinus, tOut, tPlus]),
  ]);

  // Optional traveler category selector + per-person override quote input (e.g. Giza Plateau)
  let catBtns = [];
  let catQuoteWrap = null;
  let catQuoteInput = null;
  let categoriesBar = null;
  if (categories.length) {
    catBtns = categories.map((cat) => {
      const btn = el("button", {
        type: "button",
        class: "driver-pill",
        "data-budget-category": cat.id,
        "aria-pressed": String(state.category === cat.id),
        text: cat.label,
      });
      btn.addEventListener("click", () => {
        state.category = cat.id;
        state.categoryQuote = state.categoryQuotes[cat.id] || "";
        if (catQuoteInput) catQuoteInput.value = state.categoryQuote;
        render();
      });
      return btn;
    });
    catQuoteInput = el("input", {
      type: "number",
      inputmode: "decimal",
      min: "0",
      max: "50000",
      step: "10",
      value: state.categoryQuote || "",
      placeholder: copy.categoryQuotePlaceholder || "EGP",
      class: "budget-quote-input",
      "data-category-quote": true,
      "aria-label": copy.categoryQuoteLabel || copy.categoryLabel,
    });
    catQuoteInput.addEventListener("input", () => {
      state.categoryQuote = catQuoteInput.value;
      state.categoryQuotes[state.category] = catQuoteInput.value;
      render();
    });
    catQuoteWrap = el("label", { class: "budget-quote-row", hidden: state.category === "foreign_adult" }, [
      el("span", { class: "budget-row__info" }, [
        el("span", { class: "budget-row__title", text: copy.categoryQuoteLabel || copy.categoryLabel }),
        el("span", { class: "budget-row__meta", text: copy.quotePerPerson || copy.perPerson }),
      ]),
      catQuoteInput,
    ]);
    categoriesBar = el("div", { class: "budget-categories" }, [
      el("span", { class: "budget-group-title", text: copy.categoryLabel || "" }),
      el("div", { class: "driver-pills", role: "group", "aria-label": copy.categoryLabel || "" }, catBtns),
      catQuoteWrap,
    ]);
  }

  // Optional custom ticket quote inputs (e.g. GEM timed entry, pyramid interior)
  const customQuoteInputs = new Map();
  let customQuotesBlock = null;
  if (customTickets.length) {
    const qRows = customTickets.map((ct) => {
      const inp = el("input", {
        type: "number",
        inputmode: "decimal",
        min: "0",
        max: "50000",
        step: "10",
        value: state.customQuotes[ct.id] || "",
        placeholder: ct.placeholder || "EGP",
        class: "budget-quote-input",
        "data-custom-quote": ct.id,
        "aria-label": ct.title,
      });
      inp.addEventListener("input", () => { state.customQuotes[ct.id] = inp.value; render(); });
      customQuoteInputs.set(ct.id, inp);
      const metaKids = [el("span", { class: "budget-row__basis", text: copy.quotePerPerson || copy.perPerson })];
      if (ct.sourceUrl) {
        metaKids.push(el("a", { href: ct.sourceUrl, rel: "noopener", text: ct.sourceLabel || copy.officialSite || ct.sourceUrl }));
      }
      return el("div", { class: "budget-quote-row" }, [
        el("div", { class: "budget-row__info" }, [
          el("span", { class: "budget-row__title", text: ct.title }),
          el("span", { class: "budget-row__meta" }, metaKids),
        ]),
        inp,
      ]);
    });
    customQuotesBlock = el("div", { class: "budget-quotes" }, [
      el("h3", { class: "budget-group-title", text: copy.quotesHeading || "" }),
      copy.quotesSub ? el("p", { class: "small muted", text: copy.quotesSub }) : null,
      el("div", { class: "budget-rows" }, qRows),
    ]);
  }

  const coreRows = el("div", { class: "budget-rows" }, items.filter((i) => i.group === "core").map(buildRow));
  const addonDetails = hasAddons ? el("details", { class: "budget-addons" }, [
    el("summary", { text: copy.addonHeading }),
    el("div", { class: "budget-rows" }, items.filter((i) => i.group === "addon").map(buildRow)),
  ]) : null;

  // Optional restaurant tip toggle (rendered only when tipMin/tipMax are configured).
  const tipCheck = hasTip ? el("input", { type: "checkbox", id: "budget-tip-toggle" }) : null;
  if (tipCheck) tipCheck.checked = state.includeTip;
  const tipOut = hasTip ? el("span", { class: "budget-row__sub" }) : null;
  if (tipCheck) tipCheck.addEventListener("change", () => { state.includeTip = tipCheck.checked; render(); });
  const tipRow = hasTip ? el("label", { class: "budget-tip-toggle", for: "budget-tip-toggle" }, [
    el("span", { class: "budget-tip-toggle__left" }, [
      tipCheck,
      el("span", { class: "budget-row__info" }, [
        el("span", { class: "budget-row__title", text: copy.tipLabel }),
        el("span", { class: "budget-row__meta", text: copy.tipSub }),
      ]),
    ]),
    tipOut,
  ]) : null;

  // Summary card
  const totalOut = el("strong", { class: "budget-summary__total", dir: "ltr" });
  const ppOut = el("span", { class: "budget-summary__pp" });
  const fxCodePlaceholder = copy.lang === "ar" ? "USD / SAR" : (copy.lang === "ru" ? "USD / RUB" : "USD / EUR");
  const fxRatePlaceholder = copy.lang === "ar" ? "مثال: 50" : (copy.lang === "ru" ? "напр. 50" : "e.g. 50");
  const fxCodeInput = el("input", { type: "text", value: state.fxCode || "USD", maxlength: "6", placeholder: fxCodePlaceholder, "aria-label": copy.fxCodeLabel });
  const fxRateInput = el("input", { type: "number", inputmode: "decimal", min: "0", step: "any", value: state.fxRate || "", placeholder: fxRatePlaceholder, "aria-label": copy.fxRateLabel });
  const fxRateLabelSpan = el("span", { text: `${copy.fxRateLabel} ${state.fxCode || "USD"}` });
  const fxResult = el("p", { class: "budget-fx__result", hidden: true });
  const statusEl = el("span", { class: "small muted", role: "status", "aria-live": "polite" });

  const applyFxCode = (nextCode) => {
    state.fxCode = nextCode;
    state.fxRate = state.fxRates[nextCode] || "";
    fxRateInput.value = state.fxRate;
    fxRateLabelSpan.textContent = `${copy.fxRateLabel} ${nextCode}`;
    render();
  };
  fxCodeInput.addEventListener("input", () => {
    applyFxCode(normalizeCurrencyCode(fxCodeInput.value));
  });
  fxRateInput.addEventListener("input", () => {
    const code = normalizeCurrencyCode(state.fxCode);
    state.fxRate = fxRateInput.value;
    state.fxRates[code] = fxRateInput.value;
    render();
  });

  const copyBtn = el("button", { type: "button", class: "btn btn--quiet", text: copy.copyBtn });
  const shareBtn = el("button", { type: "button", class: "btn btn--quiet", text: copy.shareBtn });
  const resetBtn = el("button", { type: "button", class: "btn btn--quiet", text: copy.resetBtn });

  const setStatus = (msg) => {
    statusEl.textContent = msg;
    if (msg) setTimeout(() => { if (statusEl.textContent === msg) statusEl.textContent = ""; }, 2600);
  };
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(formatSummary(calculateBudget(items, state), data, state));
      setStatus(copy.copiedMsg);
    } catch { /* clipboard unavailable */ }
  });
  shareBtn.addEventListener("click", async () => {
    const text = formatSummary(calculateBudget(items, state), data, state);
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: copy.title, text, url: copy.pageUrl });
        return;
      }
      await navigator.clipboard.writeText(text);
      setStatus(copy.copiedMsg);
    } catch { /* cancelled */ }
  });
  resetBtn.addEventListener("click", () => {
    state = defaultState();
    if (storeKey) try { sessionStorage.removeItem(storeKey); } catch { /* ignore */ }
    fxCodeInput.value = "USD";
    fxRateInput.value = "";
    fxRateLabelSpan.textContent = `${copy.fxRateLabel} USD`;
    if (tipCheck) tipCheck.checked = false;
    if (catQuoteInput) catQuoteInput.value = "";
    customQuoteInputs.forEach((inp) => { inp.value = ""; });
    render();
  });

  const unknownsEl = el("p", { class: "budget-unknowns", hidden: true });

  const stickyTotal = el("strong", { class: "budget-sticky__total", dir: "ltr" });
  const stickyPp = el("span", { class: "budget-sticky__pp" });
  const jumpLabel = copy.lang === "ar" ? "الإجمالي والنسخ" : (copy.lang === "ru" ? "К итогу" : "Summary & copy");
  const stickyJump = el("button", { type: "button", class: "budget-sticky__jump", text: jumpLabel });
  const stickyBar = el("div", { class: "budget-sticky", "aria-live": "polite" }, [
    el("div", { class: "budget-sticky__nums" }, [stickyTotal, stickyPp]),
    stickyJump,
  ]);

  const FX_PRESETS = ["USD", "EUR", "GBP", "RUB", "SAR"];
  const fxPresetBtns = FX_PRESETS.map((cur) => {
    const btn = el("button", {
      type: "button",
      class: "budget-fx__preset",
      "data-fx-preset": cur,
      "aria-pressed": String(cur === (state.fxCode || "USD")),
      text: cur,
    });
    btn.addEventListener("click", () => {
      fxCodeInput.value = cur;
      applyFxCode(cur);
    });
    return btn;
  });
  const fxPresetsBar = el("div", { class: "budget-fx__presets", role: "group", "aria-label": copy.fxCodeLabel }, fxPresetBtns);

  const summary = el("div", { class: "budget-summary", "aria-live": "polite" }, [
    el("span", { class: "budget-summary__label", text: copy.totalLabel }),
    el("div", { class: "budget-summary__totals" }, [totalOut, ppOut]),
    unknownsEl,
    el("details", { class: "budget-fx" }, [
      el("summary", { text: copy.fxSummary }),
      fxPresetsBar,
      el("div", { class: "budget-fx__fields" }, [
        el("label", {}, [el("span", { text: `${copy.fxCodeLabel} ` }), fxCodeInput]),
        el("label", {}, [fxRateLabelSpan, document.createTextNode(" "), fxRateInput]),
      ]),
      fxResult,
    ]),
    el("div", { class: "budget-actions" }, [copyBtn, shareBtn, resetBtn, statusEl]),
  ]);

  stickyJump.addEventListener("click", () => summary.scrollIntoView({ behavior: "smooth", block: "center" }));

  function render() {
    saveState();
    const result = calculateBudget(items, state);
    tOut.textContent = String(result.travelers);
    tMinus.disabled = result.travelers <= 1;
    tPlus.disabled = result.travelers >= 12;

    for (const line of result.lines) {
      const ref = rowRefs.get(line.id);
      if (!ref) continue;
      ref.titleEl.textContent = line.title;
      ref.unitEl.textContent = line.needsQuote ? (copy.needsQuoteBadge || "?") : fmtRange(line.unitMin, line.unitMax, copy.currency);
      ref.qtyOut.textContent = String(line.qty);
      ref.minus.disabled = line.qty <= 0;
      ref.plus.disabled = line.qty >= 20;
      ref.row.classList.toggle("is-active", line.active);
      ref.subOut.textContent = line.needsQuote ? "?" : (line.active ? fmtRange(line.min, line.max, copy.currency) : "–");
    }
    if (catBtns.length) {
      const activeCat = categories.find((c) => c.id === state.category);
      travelersLabelEl.textContent = activeCat ? `${copy.travelers} (${activeCat.shortLabel || activeCat.label})` : copy.travelers;
      catBtns.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.budgetCategory === state.category)));
      if (catQuoteWrap) catQuoteWrap.hidden = state.category === "foreign_adult";
    }
    if (result.unknowns?.length && copy.unknownsLabel) {
      unknownsEl.hidden = false;
      unknownsEl.textContent = `${copy.unknownsLabel}: ${result.unknowns.join(", ")}`;
    } else {
      unknownsEl.hidden = true;
      unknownsEl.textContent = "";
    }
    if (tipOut) tipOut.textContent = result.tip.active ? fmtRange(result.tip.min, result.tip.max, copy.currency) : "–";

    if (result.total.max === 0) {
      totalOut.textContent = `0 ${copy.currency}`;
      ppOut.textContent = copy.emptyNote;
      stickyTotal.textContent = `0 ${copy.currency}`;
      stickyPp.textContent = "";
    } else {
      const tStr = fmtRange(result.total.min, result.total.max, copy.currency);
      const pStr = `${fmtRange(result.perPerson.min, result.perPerson.max, copy.currency)} ${copy.perPersonLabel}`;
      totalOut.textContent = tStr;
      ppOut.textContent = pStr;
      stickyTotal.textContent = tStr;
      stickyPp.textContent = pStr;
    }

    const activeFx = normalizeCurrencyCode(state.fxCode);
    fxPresetBtns.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.fxPreset === activeFx)));

    if (result.converted) {
      const code = state.fxCode || "USD";
      const cMin = fmtFx(result.converted.min, result.converted.max);
      const cMax = fmtFx(result.converted.max, result.converted.max);
      const ppMin = fmtFx(result.converted.perPersonMin, result.converted.max);
      const ppMax = fmtFx(result.converted.perPersonMax, result.converted.max);
      fxResult.hidden = false;
      fxResult.textContent = `${copy.fxUsing} (1 ${code} = ${result.converted.rate} ${copy.currency}): ${cMin}–${cMax} ${code} · ${ppMin}–${ppMax} ${code} ${copy.perPersonLabel}`;
    } else {
      fxResult.hidden = true;
      fxResult.textContent = "";
    }
  }

  const children = [
    travelersBar,
    stickyBar,
  ];
  if (categoriesBar) children.push(categoriesBar);
  children.push(
    el("h3", { class: "budget-group-title", text: copy.coreHeading }),
    coreRows,
  );
  if (customQuotesBlock) children.push(customQuotesBlock);
  if (addonDetails) children.push(addonDetails);
  if (tipRow) children.push(tipRow);
  children.push(summary);
  mount.replaceChildren(...children);
  if (staticEl) staticEl.hidden = true;
  mount.hidden = false;
  if ("IntersectionObserver" in window) {
    const obs = new IntersectionObserver((entries) => {
      for (const e of entries) stickyBar.classList.toggle("is-hidden", e.isIntersecting);
    }, { threshold: 0.15 });
    obs.observe(summary);
  }
  render();
}

if (typeof document !== "undefined") enhance(document.querySelector("[data-budget-app]"));
