// A service runs the full trunk and one branch. Staying on the same train
// costs no change, even through the fork. Switching branches does cost one.
export function network(metro) {
  const edges = new Map();
  const namesAr = new Map(Object.entries(metro.stationNamesAr));
  const lines = new Map();
  for (const { name, nameAr } of metro.interchanges) namesAr.set(name, nameAr);
  for (const line of metro.lines) {
    for (const branch of line.branches || [[]]) {
      const stops = line.stops.concat(branch);
      for (const [i, station] of stops.entries()) {
        if (!edges.has(station)) {
          edges.set(station, []);
          lines.set(station, new Set());
        }
        lines.get(station).add(line.id);
        for (const step of [-1, 1]) {
          const next = stops[i + step];
          if (next) edges.get(station).push({
            next, service: stops, line: line.id, direction: step > 0 ? stops.at(-1) : stops[0]
          });
        }
      }
    }
  }
  return { edges, namesAr, lines };
}

// Breadth first by stops ridden. Keep separate arrivals on each service
// until the end of a layer, preferring fewer changes on equal-length paths.
export function journey({ edges }, from, to) {
  if (!edges.has(from) || !edges.has(to) || from === to) return null;
  const visited = new Set();
  let layer = [{ station: from, legs: [] }];
  for (let count = 0; layer.length; count++) {
    const next = new Map();
    for (const { station } of layer) visited.add(station);
    for (const { station, service, legs } of layer) {
      if (station === to) return { count, legs };
      for (const edge of edges.get(station)) {
        if (visited.has(edge.next)) continue;
        const trip = service === edge.service ? legs :
          [...legs, { at: station, line: edge.line, direction: edge.direction }];
        if (!next.has(edge.next)) next.set(edge.next, new Map());
        const arrivals = next.get(edge.next);
        const previous = arrivals.get(edge.service);
        if (!previous || trip.length < previous.legs.length) {
          arrivals.set(edge.service, { station: edge.next, service: edge.service, legs: trip });
        }
      }
    }
    layer = [...next.values()].flatMap(arrivals => [...arrivals.values()])
      .sort((a, b) => a.legs.length - b.legs.length);
  }
  return null;
}

export function tierFor(count, bands) {
  // The last published tier covers every remaining journey.
  return bands.findIndex(({ from, to }, i) => count >= from && (i === bands.length - 1 || count <= to));
}

// Match either spelling, ignoring accents, Arabic vowel marks and punctuation.
const normalize = text => text.toLowerCase().normalize("NFD").replace(/[\p{M}\s.ـ-]/gu, "");

function stationPicker(input, stations, name, graph, badge, update) {
  const field = input.closest(".metro-station");
  const popup = field.querySelector(".metro-popup");
  const list = popup.querySelector('[role="listbox"]');
  const clear = field.querySelector("[data-clear]");
  const lines = field.querySelector("[data-lines]");
  const badges = id => id ? [...graph.lines.get(id)].map(badge) : [];
  const options = stations.map((id, i) => {
    const option = document.createElement("div");
    option.id = list.id + "-" + i;
    option.setAttribute("role", "option");
    const label = document.createElement("span");
    label.textContent = name(id);
    option.append(label, ...badges(id));
    option.addEventListener("click", () => {
      select(id);
      input.blur(); // Dismiss the on-screen keyboard after a tap.
    });
    list.append(option);
    return { id, option, keys: [normalize(id), normalize(graph.namesAr.get(id))] };
  });
  let matches, active, previous;

  function highlight(item) {
    active?.option.setAttribute("aria-selected", "false");
    active = item;
    if (!item) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    const { option } = item;
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    // Scroll only the list, keeping the text field in place.
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < popup.scrollTop) popup.scrollTop = top;
    else if (bottom > popup.scrollTop + popup.clientHeight) popup.scrollTop = bottom - popup.clientHeight;
  }

  function show(query) {
    matches = options.filter(item => {
      item.option.hidden = !item.keys.some(key => key.includes(query));
      return !item.option.hidden;
    });
    popup.hidden = false;
    popup.querySelector("p").hidden = matches.length > 0;
    popup.scrollTop = 0;
    input.setAttribute("aria-expanded", "true");
    highlight(matches.find(item => item.id === input.dataset.station));
  }
  function close() {
    highlight(null);
    popup.hidden = true;
    input.setAttribute("aria-expanded", "false");
  }
  function markStation(id) {
    input.dataset.station = id;
    lines.replaceChildren(...badges(id));
    clear.hidden = !input.value;
  }
  function set(id) {
    input.value = id ? name(id) : "";
    markStation(id);
    previous = id;
    close();
  }
  function select(id) {
    set(id);
    update();
  }
  // A software keyboard can cover the choices without resizing the layout viewport.
  function keepVisible() {
    if (popup.hidden) return;
    const viewport = window.visualViewport;
    const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
    if (popup.getBoundingClientRect().bottom > bottom) field.scrollIntoView({ block: "start" });
  }
  function open() {
    if (!popup.hidden) return;
    if (input.dataset.station) input.select();
    show(input.dataset.station ? "" : normalize(input.value));
    keepVisible();
  }
  window.visualViewport?.addEventListener("resize", keepVisible);
  input.addEventListener("focus", open);
  input.addEventListener("click", open);
  input.addEventListener("input", () => {
    const query = normalize(input.value);
    const exact = options.find(item => item.keys.includes(query));
    markStation(exact?.id || "");
    show(query);
    update();
  });
  input.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      open();
      const next = event.key === "ArrowDown" ? 1 : -1;
      const index = active ? matches.indexOf(active) + next : next > 0 ? 0 : matches.length - 1;
      if (matches[index]) highlight(matches[index]);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = active || matches[0];
      if (!popup.hidden && item) select(item.id);
    } else if (event.key === "Escape" && !popup.hidden) {
      event.preventDefault();
      select(previous);
    }
  });
  input.addEventListener("blur", () => {
    if (input.dataset.station) set(input.dataset.station);
    else close();
  });
  // Keep focus in the combobox until click commits the option.
  popup.addEventListener("mousedown", event => event.preventDefault());
  clear.addEventListener("click", () => {
    select("");
    input.focus();
    open();
  });
  set(input.dataset.example);
  return set;
}

function enhance(form) {
  const { metro, bands, copy, currency } = JSON.parse(document.getElementById("metro-data").textContent);
  const graph = network(metro);
  const lang = document.documentElement.lang;
  const name = id => lang === "ar" ? graph.namesAr.get(id) : id;
  const { from, to } = form.elements;
  const stations = [...graph.edges.keys()].sort((a, b) => name(a).localeCompare(name(b), lang));
  function badge(line) {
    const chip = document.createElement("bdi");
    chip.className = "line-chip";
    chip.style.setProperty("--c", metro.colors[line]);
    chip.textContent = line;
    return chip;
  }
  const result = form.querySelector("[data-result]");
  const notice = form.querySelector("[data-notice]");
  const rows = document.querySelectorAll("[data-tier]");
  function update() {
    const start = from.dataset.station, end = to.dataset.station;
    const path = journey(graph, start, end);
    const tier = path ? tierFor(path.count, bands) : -1;
    rows.forEach((row, i) => row.classList.toggle("is-selected", i === tier));
    result.hidden = tier < 0;
    const message = !start || !end ? copy.empty : start === end ? copy.same : path ? "" : copy.unavailable;
    if (notice.textContent !== message) notice.textContent = message;
    if (tier < 0) return;
    const color = metro.tierColors[tier];
    result.dataset.color = color;
    result.querySelector("[data-fare]").textContent = bands[tier].fare + " " + currency;
    result.querySelector("[data-count]").textContent = path.count;
    result.querySelector("[data-ticket]").textContent = copy[color];
    result.querySelector("[data-changes]").textContent = path.legs.length === 1
      ? copy.direct : path.legs.slice(1).map(leg => name(leg.at)).join(lang === "ar" ? "، " : ", ");
    const steps = path.legs.map(({ at, line, direction }, i) => {
      const step = document.createElement("li");
      const instruction = document.createElement("span");
      instruction.textContent = (i ? copy.change + " " + name(at) + " " : "") + copy.toward + " " + name(direction);
      step.append(badge(line), instruction);
      return step;
    });
    result.querySelector("ol").replaceChildren(...steps);
  }
  const [setFrom, setTo] = [from, to].map(input => stationPicker(input, stations, name, graph, badge, update));
  form.querySelector("[data-swap]").addEventListener("click", () => {
    const start = from.dataset.station;
    setFrom(to.dataset.station);
    setTo(start);
    update();
  });
  update();
  document.getElementById("metro-lead").hidden = false;
  form.hidden = false;
}

if (typeof document !== "undefined") enhance(document.getElementById("metro-journey"));
