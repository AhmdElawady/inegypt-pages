// Pure rule engine + progressive UI for the Egypt Itinerary Reality Checker (EN & RU).
// Exported so scripts/test-itinerary-check.mjs can verify all rules independently of the DOM.

const normText = (s) => String(s || "").replace(/ё/gi, (ch) => (ch === "Ё" ? "Е" : "е"));

const MAJOR_SIGHTS = [
  /pyramids?|giza plateau|пирамид|плато гиза/i,
  /\bgem\b|__gem_site__/i,
  /egyptian museum|tahrir|египетск[а-я]* музе|тахрир/i,
  /khan\s*(el[- ]?)?khalili|хан[- ]?эль[- ]?халили/i,
  /citadel|saladin|mohamed ali mosque|цитадел|саладин|мухаммед[а-я]* али/i,
  /al[- ]?muizz|muizz street|аль[- ]?муизз|муизз/i,
  /coptic cairo|hanging church|коптск[а-я]* каир|висяч[а-я]* церк/i,
  /saqqara|dahshur|memphis|саккар|дахшур|мемфис/i,
  /karnak|карнак/i,
  /valley of the kings|долин[а-я]* царей/i,
  /luxor temple|луксорск[а-я]* храм/i,
  /hatshepsut|хатшепсут/i,
  /philae|филе/i,
  /abu simbel|абу[- ]?симбел/i,
  /citadel of qaitbay|qaitbay|кайт[- ]?бей/i,
  /bibliotheca alexandrina|александрийск[а-я]* библиот/i,
];

const EGYPT_PLACE_RE = /egypt|египет|египт|cairo|каир|giza|гиз|pyramids?|пирамид|\bgem\b|__gem_site__|luxor|луксор|aswan|асуан|alexandria|александри|hurghada|хургад|sharm|шарм|dahab|дахаб|marsa[- ]?alam|марса[- ]?алам|el[- ]?gouna|эль[- ]?гуна|siwa|сива|сив[еуы]|edfu|эдфу|kom[- ]?ombo|ком[- ]?омбо|dendera|дендер|memphis|мемфис|saqqara|саккар|dahshur|дахшур|karnak|карнак|philae|филе|abu[- ]?simbel|абу[- ]?симбел|khan\s*(el[- ]?)?khalili|хан[- ]?эль[- ]?халили|citadel|цитадел|tahrir|тахрир|coptic|коптск|nile|нил|\benr\b|abela|raml\s*tram|трамва|metro|метро|train|поезд/i;

const NO_RAIL_DEST_RE = /\b(hurghada|sharm(\s+el[- ]?sheikh)?|dahab|marsa\s*alam|siwa)\b|хургад|шарм|дахаб|марса[- ]?алам|сив[аеуы](?![а-я])/i;
const RAIL_RE = /\b(train|trains|rail|enr|sleeper)\b|поезд|жд\b|ж\/д/i;
const ALEX_RE = /\balexandria\b|александри/i;
const LUXOR_RE = /\bluxor\b|\bkarnak\b|valley of the kings|луксор|карнак|долин[а-я]* царей/i;
const ASWAN_RE = /\baswan\b|philae|асуан|филе/i;
const ABU_SIMBEL_RE = /abu[- ]?simbel|абу[- ]?симбел/i;
const RED_SEA_RE = /\b(hurghada|sharm(\s+el[- ]?sheikh)?|dahab|marsa\s*alam|el[- ]?gouna)\b|хургад|шарм|дахаб|марса[- ]?алам|эль[- ]?гуна/i;
const SIWA_RE = /\bsiwa\b|сив[аеуы](?![а-я])/i;

function splitDays(raw) {
  const cleaned = normText(raw).trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/(?<=[\s.,;:!?()[\]])(?=(?:day|день)\s*\d+(?![\p{L}\p{N}_]))/iu)
    .map((s) => s.trim())
    .filter(Boolean);
  const firstLabeled = parts.findIndex((p) => /^(?:day|день)\s*\d+(?![\p{L}\p{N}_])/iu.test(p));
  if (firstLabeled >= 0) return parts.slice(firstLabeled);
  return parts;
}

function dayLabel(block, idx, lang = "en") {
  const m = block.match(/^((?:day|день)\s*\d+)/i);
  if (m) return m[1];
  return lang === "ru" ? `Блок ${idx + 1}` : `Plan block ${idx + 1}`;
}

export function analyzeItinerary(text, lang = "en") {
  const cleaned = normText(text).trim();
  if (!cleaned) return { dayCount: 0, recognized: false, findings: [] };

  const ru = lang === "ru";
  const pfx = ru ? "/ru" : "";
  const blocks = splitDays(cleaned);
  const maskedAll = cleaned.replace(/grand egyptian museum|больш[а-я]* египетск[а-я]* музе[а-я]*/gi, " __gem_site__ ");
  const recognized = EGYPT_PLACE_RE.test(maskedAll);
  if (!recognized) return { dayCount: blocks.length, recognized: false, findings: [] };

  const findings = [];
  const seen = new Set();
  const add = (dedupeKey, id, severity, title, detail, guideHref = "", guideLabel = "") => {
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    findings.push({ id, severity, title, detail, guideHref, guideLabel });
  };

  blocks.forEach((block, i) => {
    const label = dayLabel(block, i, lang);
    const maskedBlock = block.replace(/grand egyptian museum|больш[а-я]* египетск[а-я]* музе[а-я]*/gi, " __gem_site__ ");
    const clauses = maskedBlock
      .split(/[,;•\n]+|\b(?:and\s+)?then\b|\band\b(?=\s+(?:fly|take|drive|bus|train|go|head|travel|catch|board))|(?:^|\s)(?:и\s+)?(?:затем|потом)\s+/i)
      .map((s) => s.trim())
      .filter(Boolean);
    const CAIRO_RE = /\bcairo\b|pyramids?|giza|khan\s*(el[- ]?)?khalili|citadel|tahrir|\bgem\b|__gem_site__|каир|пирамид|гиз|хан[- ]?эль[- ]?халили|цитадел|тахрир/i;
    const LUXOR_ASWAN_RE = /\bluxor\b|\bkarnak\b|valley of the kings|\baswan\b|philae|abu simbel|луксор|карнак|долин[а-я]* царей|асуан|филе|абу[- ]?симбел/i;
    const FLIGHT_RE = /\b(by\s+(?:plane|air)|airplane|fly(?:ing)?(?:\s+to|\s+from)?|flight(?:\s+to|\s+from)?)\b|перелет|рейс|самолет|авиа/i;
    const SLEEPER_RE = /\b(sleeper|overnight\s+(?:train|bus|coach))\b|спальн[а-я]*|ночн[а-я]*\s*(?:поезд|автобус)/i;
    const ROAD_RE = /\b(drive|driving|by\s+car|road\s+trip|by\s+bus|by\s+coach|by\s+taxi|minivan)\b|на\s+машин|на\s+авто|автобус|по\s+дорог|на\s+такси/i;
    const LOCAL_RIDE_RE = /\b(?:drive|driving|taxi|car|transfer)\s+to\s+(?:the\s+|my\s+)?(?:cairo\s+)?(?:airport|hotel|station)\b|\bby\s+taxi\s+to\s+(?:the\s+|my\s+)?(?:hotel|airport|station)\b/i;

    const hasCairo = CAIRO_RE.test(maskedBlock);
    const hasLuxorAswan = LUXOR_ASWAN_RE.test(maskedBlock);
    const hasSleeper = SLEEPER_RE.test(maskedBlock);

    // Per-clause evaluation for Cairo <-> Luxor/Aswan so local airport drives or a separate Luxor->Aswan flight
    // do not hide a daytime Cairo->Luxor train/road leg (nor trigger a false road warning on a flight leg).
    const hasValidCairoLuxorFlight = clauses.some((cl) => {
      if (!FLIGHT_RE.test(cl) || !LUXOR_ASWAN_RE.test(cl)) return false;
      const luxorAswanOnly = /\b(?:from\s+luxor\s+to\s+aswan|from\s+aswan\s+to\s+luxor|luxor\s*(?:to|[-→])\s*aswan|aswan\s*(?:to|[-→])\s*luxor)\b|из\s+луксор[а-я]*\s+в\s+асуан|из\s+асуан[а-я]*\s+в\s+луксор/i.test(cl);
      return !luxorAswanOnly;
    });
    const hasDaytimeCairoLuxorLeg = clauses.some((cl) => {
      if (FLIGHT_RE.test(cl) || SLEEPER_RE.test(cl)) return false;
      if (LOCAL_RIDE_RE.test(cl) && !LUXOR_ASWAN_RE.test(cl)) return false;
      if (RAIL_RE.test(cl) && LUXOR_ASWAN_RE.test(cl)) return true;
      if (ROAD_RE.test(cl) && !LOCAL_RIDE_RE.test(cl) && LUXOR_ASWAN_RE.test(cl)) return true;
      return false;
    });
    const isOvernightOrFlight = hasSleeper || (hasValidCairoLuxorFlight && !hasDaytimeCairoLuxorLeg);

    if (hasCairo && hasLuxorAswan && !isOvernightOrFlight) {
      add(
        `${i}:cairo_luxor_same_day`,
        "cairo_luxor_same_day",
        "high",
        ru ? `${label}: Каир и Луксор/Асуан в один день` : `${label}: Cairo and Luxor/Aswan on the same day`,
        ru ? "Луксор находится более чем в 650 км от Каира. Дневной переезд займет почти весь день в каждую сторону: выделите отдельные дни и используйте ночной поезд или перелет."
           : "Luxor is over 650 km south of Cairo. A road or daytime train trip takes most of the day each way, so treat Luxor/Aswan as separate days connected by an overnight sleeper train or a short flight.",
        `${pfx}/guides/egypt-trains/`,
        ru ? "Поезда и спальные вагоны Египта" : "Egypt trains & sleeper options"
      );
    }

    if (clauses.some((cl) => RAIL_RE.test(cl) && NO_RAIL_DEST_RE.test(cl))) {
      add(
        `${i}:no_rail_red_sea_siwa`,
        "no_rail_red_sea_siwa",
        "high",
        ru ? `${label}: нет пассажирского поезда к Красному морю или в Сиву` : `${label}: no passenger train reaches Red Sea resorts or Siwa`,
        ru ? "В Хургаду, Шарм-эль-Шейх, Дахаб, Марса-Алам и оазис Сива поезда не ходят. Используйте междугородний автобус или внутренний перелет."
           : "No passenger trains serve Hurghada, Sharm El-Sheikh, Dahab, Marsa Alam, or Siwa Oasis. Plan an intercity coach or a domestic flight instead.",
        `${pfx}/guides/getting-around-egypt/`,
        ru ? "Транспорт между городами Египта" : "Intercity transport guide"
      );
    }

    if (!isOvernightOrFlight) {
      const hasAlex = ALEX_RE.test(block);
      const hasLuxor = LUXOR_RE.test(block);
      const hasAswan = ASWAN_RE.test(block);
      const hasAbu = ABU_SIMBEL_RE.test(block);
      const hasRedSea = RED_SEA_RE.test(block);
      const hasSharmOrDahab = /\b(sharm|dahab)\b|шарм|дахаб/i.test(block);
      const hasSiwa = SIWA_RE.test(block);
      const badLongPair =
        (hasCairo && (hasRedSea || hasSiwa || hasAbu)) ||
        (hasAlex && (hasLuxor || hasAswan || hasRedSea || hasSiwa || hasAbu)) ||
        (hasLuxor && (hasAbu || hasSharmOrDahab || hasSiwa)) ||
        (hasAswan && (hasRedSea || hasSiwa));
      if (badLongPair) {
        add(
          `${i}:long_distance_same_day`,
          "long_distance_same_day",
          "high",
          ru ? `${label}: слишком дальний переезд для одного дня по дороге` : `${label}: unrealistic same-day road transfer`,
          ru ? "Эти направления разделяют многие часы дороги (от 450 до 1 000+ км). Добавьте отдельный день на переезд, ночной автобус или внутренний перелет."
             : "These destinations are separated by very long road distances (roughly 450 to 1,000+ km). Split them onto separate trip days or use a domestic flight / overnight coach.",
          `${pfx}/guides/getting-around-egypt/`,
          ru ? "Как передвигаться между городами" : "Intercity transport options"
        );
      }
    }

    const hasGiza = /\b(giza|pyramids?|sphinx|grand egyptian museum|\bgem\b)\b|гиз|пирамид|сфинкс|больш[а-я]* египетск[а-я]* музе/i.test(block);
    const hasIslamic = /\b(islamic cairo|khan\s*(el[- ]?)?khalili|citadel|saladin|al[- ]?muizz|muizz)\b|исламск[а-я]* каир|хан[- ]?эль[- ]?халили|цитадел|саладин|муизз/i.test(block);
    if (hasGiza && hasIslamic) {
      add(
        `${i}:giza_islamic_cairo_packed`,
        "giza_islamic_cairo_packed",
        "timing",
        ru ? `${label}: Гиза и Исламский Каир в один день` : `${label}: Giza and Islamic Cairo mixed together`,
        ru ? "Пирамиды и GEM находятся на западе города, а Хан-эль-Халили и Цитадель на другом берегу Нила. В один день это отнимет часы в пробках и грозит опозданием на слот GEM."
           : "The Pyramids and GEM sit on the western Giza side, while Khan el-Khalili and the Citadel are across the Nile. Pairing both on one day burns hours in traffic and risks missing timed museum slots.",
        `${pfx}/guides/gem-and-pyramids/`,
        ru ? "Планы дня для Гизы и GEM" : "Timed Giza & GEM day plans"
      );
    }

    if (/\bfriday\b|пятниц/i.test(block) && /\b(mosques?|islamic cairo|khan\s*(el[- ]?)?khalili|bazaars?|markets?|citadel|museums?)\b|мечет|исламск[а-я]* каир|хан[- ]?эль[- ]?халили|рынок|базар|цитадел|музе/i.test(block)) {
      add(
        `${i}:friday_mosques_markets`,
        "friday_mosques_markets",
        "timing",
        ru ? `${label}: пятничная молитва меняет график мечетей и рынков` : `${label}: Friday prayer hours affect mosques and markets`,
        ru ? "Во время дневной пятничной молитвы вход в мечети ограничен, а многие лавки открываются позже. Перенесите осмотр интерьеров на утро или другой день."
           : "Mosques restrict sightseeing around Friday midday prayers, and many bazaar shops open later on Fridays. Move mosque interiors to early morning or another day.",
        `${pfx}/guides/check-your-egypt-itinerary/#cairo-3-day-comparison`,
        ru ? "Исправленный план на 3 дня в Каире" : "See corrected 3-day Cairo plan"
      );
    }

    const sightHits = MAJOR_SIGHTS.filter((re) => re.test(maskedBlock)).length;
    if (sightHits >= 4) {
      add(
        `${i}:overloaded_day`,
        "overloaded_day",
        "timing",
        ru ? `${label}: ${sightHits} крупных объектов за один день` : `${label}: ${sightHits} major sights listed in one day`,
        ru ? "Четыре и более крупных места за день не оставляют запаса на досмотр, пробки и жару. Оставьте 2–3 главные остановки."
           : "Four or more major sights in one day leaves almost no buffer for security lines, Cairo traffic or heat. Trim to 2 to 3 anchor stops per day.",
        `${pfx}/guides/gem-and-pyramids/#timed-plans`,
        ru ? "Пример реалистичного темпа" : "Realistic daily pacing example"
      );
    }
  });

  if (/\b(raml\s*tram|alexandria\s*tram|historic\s*tram)\b|трамва[а-я]*\s*(?:рамл[а-я]*|raml)|александрийск[а-я]*\s*трамва|историческ[а-я]*\s*трамва/i.test(cleaned)) {
    add(
      "alexandria_tram",
      "alexandria_tram",
      "high",
      ru ? "Трамвай Raml в Александрии временно приостановлен" : "Alexandria Raml Tram is suspended",
      ru ? "Не закладывайте исторический трамвай Александрии в маршрут: на время реконструкции пользуйтесь автобусами или такси."
         : "Do not rely on the historic Alexandria Raml Tram in your plan; use city buses, ride-hailing or taxis instead during rehabilitation works.",
      `${pfx}/guides/getting-around-egypt/`,
      ru ? "Транспорт между городами Египта" : "Intercity & local transport guide"
    );
  }

  if (/\benr\b|\btrain\b.*\bonline\b|\bonline\b.*\btrain\b|поезд[а-я]*.*онлайн|онлайн.*поезд[а-я]*/i.test(cleaned)) {
    add(
      "enr_online_foreigner",
      "enr_online_foreigner",
      "practical",
      ru ? "Иностранцы обычно покупают билеты ENR в кассе вокзала" : "Foreigner ENR train booking usually happens at the station",
      ru ? "Официальный сайт и приложение ENR чаще продают билеты по тарифам для граждан Египта. Иностранцам нужны кассы вокзала с паспортом либо сайт abelatrains.com для спальных поездов."
         : "The official ENR website and app generally sell Egyptian-national fares. Foreign visitors buy regular intercity tickets with a passport at the station window, or book overnight sleepers on abelatrains.com.",
      `${pfx}/guides/egypt-trains/#booking-walkthrough`,
      ru ? "Инструкция по покупке билетов на поезд" : "Foreigner train booking walkthrough"
    );
  }

  if (/\b(grand egyptian museum|\bgem\b|pyramids?|giza plateau)\b|больш[а-я]* египетск[а-я]* музе|пирамид|плато гиза/i.test(cleaned)) {
    add(
      "gem_giza_cashless",
      "gem_giza_cashless",
      "practical",
      ru ? "Возьмите банковскую карту: в GEM и Гизе нет оплаты наличными" : "Bring a bank card: GEM and Giza are cashless",
      ru ? "В кассах Большого Египетского музея и плато Гиза принимают только карты или онлайн-билеты. В GEM требуется бронь времени на tickets.gem.eg."
         : "Ticket windows at both the Grand Egyptian Museum and Giza Plateau require bank cards or official online booking. Book your GEM timed-entry slot ahead on tickets.gem.eg.",
      `${pfx}/guides/gem-and-pyramids/#giza-tickets`,
      ru ? "Билеты и безналичная оплата" : "Tickets & cashless rules"
    );
  }

  return { dayCount: blocks.length, recognized: true, findings };
}

const REPORT_SEVERITY = {
  en: { high: "HIGH", timing: "TIMING", practical: "PRACTICAL" },
  ru: { high: "ВЫСОКИЙ РИСК", timing: "ВРЕМЯ И ПРОБКИ", practical: "ПРОВЕРКА" },
};

export function formatReport(result, lang = "en", url) {
  const ru = lang === "ru";
  const pageUrl = url || `https://inegypt.app${ru ? "/ru" : ""}/guides/check-your-egypt-itinerary/#itinerary-checker`;
  if (!result.dayCount) {
    return ru ? "Сначала вставьте маршрут по Египту." : "Paste an Egypt itinerary first to generate a check report.";
  }
  if (!result.recognized) {
    return ru
      ? "В тексте не найдены узнаваемые места Египта. Добавьте города или достопримечательности и разбейте план по дням («День 1:», «День 2:»)."
      : "No recognizable Egypt places found in that text. Include cities or sights and labeled days (e.g. Day 1:, Day 2:).";
  }
  const sevMap = REPORT_SEVERITY[ru ? "ru" : "en"];
  const lines = [ru ? `Проверка маршрута по Египту (блоков: ${result.dayCount})` : `Egypt itinerary check (${result.dayCount} block${result.dayCount === 1 ? "" : "s"})`];
  if (!result.findings.length) {
    lines.push(ru
      ? "Типичных ошибок не найдено. Все равно проверьте часы работы, пятничный график и запас времени на дорогу."
      : "No common scheduling conflicts detected by these rules. Still verify opening hours, seasonal closing times and travel buffers.");
  } else {
    for (const f of result.findings) {
      lines.push(`- [${sevMap[f.severity] || f.severity.toUpperCase()}] ${f.title}: ${f.detail}`);
    }
  }
  lines.push(pageUrl);
  return lines.join("\n");
}

const EXAMPLE_PLAN = {
  en: [
    "Day 1: Giza Pyramids, Grand Egyptian Museum, Khan el-Khalili and Mohamed Ali Mosque at the Citadel.",
    "Day 2 (Friday): Visit Al-Muizz Street mosques at noon, then take a day trip from Cairo to Luxor by train (book online on ENR).",
    "Day 3: Alexandria day trip, ride the historic Raml Tram along the corniche and return to Cairo.",
  ].join("\n"),
  ru: [
    "День 1: Пирамиды Гизы, Большой Египетский музей (GEM), рынок Хан-эль-Халили и Цитадель Саладина.",
    "День 2 (пятница): Мечети улицы Аль-Муизз в полдень, затем однодневная поездка из Каира в Луксор на поезде (купить онлайн на ENR).",
    "День 3: Поездка в Александрию и прогулка на историческом трамвае Raml.",
  ].join("\n"),
};

const BADGE_LABEL = {
  en: { high: "High risk", timing: "Timing & traffic", practical: "Practical check" },
  ru: { high: "Высокий риск", timing: "Время и пробки", practical: "Важная проверка" },
};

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

function enhance(root) {
  if (!root) return;
  const lang = document.documentElement.lang === "ru" ? "ru" : "en";
  const ru = lang === "ru";
  const textarea = root.querySelector("#itinerary-input");
  const checkBtn = root.querySelector("[data-check-run]");
  const exampleBtn = root.querySelector("[data-check-example]");
  const clearBtn = root.querySelector("[data-check-clear]");
  const copyBtn = root.querySelector("[data-check-copy]");
  const status = root.querySelector("[data-check-status]");
  const results = root.querySelector("[data-check-results]");
  const STORE_KEY = "inegypt_itinerary_draft";
  let lastReport = "";

  function saveDraft(checked) {
    try {
      if (textarea.value.trim()) {
        sessionStorage.setItem(STORE_KEY, JSON.stringify({
          text: textarea.value.slice(0, 12000),
          checked: !!checked,
        }));
      } else {
        sessionStorage.removeItem(STORE_KEY);
      }
    } catch { /* sessionStorage unavailable */ }
  }

  function render() {
    saveDraft(true);
    const result = analyzeItinerary(textarea.value, lang);
    lastReport = formatReport(result, lang);
    if (!result.dayCount) {
      results.replaceChildren(el("p", {
        class: "small muted",
        text: ru ? "Вставьте план поездки выше или загрузите перегруженный пример на 3 дня." : "Paste a draft itinerary above or load the crowded 3-day example to run the checks.",
      }));
      copyBtn.disabled = true;
      return;
    }
    if (!result.recognized) {
      results.replaceChildren(el("div", { class: "checker-finding" }, [
        el("div", { class: "checker-finding__top" }, [
          el("span", { class: "checker-finding__title", text: ru ? "Места Египта не распознаны" : "No recognizable Egypt places found" }),
          el("span", { class: "checker-finding__badge", text: ru ? "Уточните план" : "Needs details" }),
        ]),
        el("p", {
          text: ru ? "Добавьте города или достопримечательности Египта и разбейте план по дням («День 1:», «День 2:»), чтобы запустить проверку."
                   : "Include Egypt cities or sights and labeled days (like Day 1:, Day 2:) so these rules can inspect your plan.",
        }),
      ]));
      copyBtn.disabled = true;
      return;
    }
    copyBtn.disabled = false;
    if (!result.findings.length) {
      results.replaceChildren(el("div", { class: "checker-finding checker-finding--ok" }, [
        el("div", { class: "checker-finding__top" }, [
          el("span", { class: "checker-finding__title", text: ru ? "Частых конфликтов не найдено" : "No common conflicts flagged" }),
          el("span", { class: "checker-finding__badge", text: ru ? "Реалистично" : "Looks realistic" }),
        ]),
        el("p", {
          text: ru ? "Базовые правила не выявили типичных ошибок ИИ-маршрутов. Все равно проверьте часы работы, пятницу и сезон."
                   : "These quick browser rules did not spot classic AI errors. Still confirm exact opening hours, Friday prayers and seasonal closing times.",
        }),
      ]));
      return;
    }
    const cards = result.findings.map((f) => {
      const kids = [
        el("div", { class: "checker-finding__top" }, [
          el("span", { class: "checker-finding__title", text: f.title }),
          el("span", { class: "checker-finding__badge", text: BADGE_LABEL[lang][f.severity] || f.severity }),
        ]),
        el("p", { text: f.detail }),
      ];
      if (f.guideHref) kids.push(el("a", { href: f.guideHref, text: `${f.guideLabel} →` }));
      return el("article", { class: `checker-finding checker-finding--${f.severity}` }, kids);
    });
    results.replaceChildren(...cards);
  }

  textarea?.addEventListener("input", () => {
    lastReport = "";
    copyBtn.disabled = true;
    if (status) status.textContent = "";
    saveDraft(false);
  });
  checkBtn?.addEventListener("click", render);
  exampleBtn?.addEventListener("click", () => { textarea.value = EXAMPLE_PLAN[lang]; render(); });
  clearBtn?.addEventListener("click", () => {
    textarea.value = "";
    try { sessionStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
    render();
    status.textContent = "";
  });
  copyBtn?.addEventListener("click", async () => {
    if (!lastReport) return;
    try {
      await navigator.clipboard.writeText(lastReport);
      status.textContent = ru ? "Отчет скопирован" : "Report copied";
      setTimeout(() => { status.textContent = ""; }, 2600);
    } catch { /* clipboard unavailable */ }
  });
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved.text === "string" && saved.text.trim()) {
      textarea.value = saved.text;
      if (saved.checked) render();
      else copyBtn.disabled = true;
    }
  } catch { /* sessionStorage unavailable */ }
  root.querySelector("[data-check-app]")?.removeAttribute("hidden");
  root.querySelector("[data-check-static]")?.setAttribute("hidden", "");
}

if (typeof document !== "undefined") enhance(document.getElementById("itinerary-checker"));
