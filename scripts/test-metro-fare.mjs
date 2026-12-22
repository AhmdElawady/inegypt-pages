// Run after npm run build. Compare the browser search to independent all-pairs
// distances, where a single ride may end at any stop on the same service.
import assert from "node:assert/strict";
import fs from "node:fs";
import { network, journey, tierFor, normalize, stationKeys } from "../src/assets/js/metro-fare.js";

const pageData = prefix => {
  const html = fs.readFileSync(`_site/${prefix}guides/cairo-metro-fare-calculator/index.html`, "utf8");
  assert.ok(!/<p class="lead"[^>]*\bhidden\b/.test(html), `${prefix} #metro-lead must not be hidden (CLS fix)`);
  assert.ok(!/<form class="card" id="metro-journey"[^>]*\bhidden\b/.test(html), `${prefix} #metro-journey must not be hidden (CLS fix)`);
  const data = JSON.parse(html.match(/<script id="metro-data" type="application\/json">(.+?)<\/script>/)[1]);
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
  assert.deepEqual(ld["@graph"].map(item => item["@type"]), ["WebApplication", "FAQPage"]);
  assert.equal(html.match(/<tr data-tier /g).length, data.bands.length);
  assert.ok(html.includes("ct=web_guides"));
  assert.ok(data.metro.tierColors.every(color => data.copy[color]));
  return data;
};
const { metro, bands } = pageData("");
const ar = pageData("ar/");
const ru = pageData("ru/");
assert.deepEqual(ar.metro, metro);
assert.deepEqual(ar.bands, bands);
assert.deepEqual(ru.metro, metro);
assert.deepEqual(ru.bands, bands);
const graph = network(metro);
const stops = [...graph.edges.keys()];
assert.equal(stops.length, metro.stations);
assert.ok(stops.every(name => graph.namesAr.get(name)));
assert.ok(stops.every(name => graph.namesRu.get(name) && /[а-яё]/i.test(graph.namesRu.get(name))), "Every station must have a Cyrillic name in stationNamesRu");
for (const [query, expected] of [["Гиза", "Giza"], ["Маади", "Maadi"], ["Садат", "Sadat"], ["Аттаба", "Attaba"], ["Аш-Шухада", "Al Shohadaa"], ["Рамсес", "Al Shohadaa"], ["Замалек", "Safaa Hegazy"]]) {
  const q = normalize(query);
  const hit = stops.find(s => stationKeys(graph, s).includes(q)) || stops.find(s => stationKeys(graph, s).some(k => k.includes(q)));
  assert.equal(hit, expected, `Cyrillic search "${query}" expected ${expected}, got ${hit}`);
}
assert.deepEqual(stops.filter(s => graph.lines.get(s).size > 1).sort(), metro.interchanges.map(i => i.name).sort());
for (const i of metro.interchanges) assert.deepEqual([...graph.lines.get(i.name)], i.lines);

const n = stops.length;
// One extra station must cost more than any number of changes on a simple path.
const costs = stops.map((_, i) => stops.map((_, j) => i === j ? 0 : Infinity));
for (const line of metro.lines) {
  assert.equal(line.stops.length + (line.branches || []).flat().length, line.stations);
  for (const tail of line.branches || [[]]) {
    const route = [...line.stops, ...tail].map(s => stops.indexOf(s));
    route.forEach((a, i) => route.forEach((b, j) => {
      costs[a][b] = Math.min(costs[a][b], Math.abs(i - j) * n + 1);
    }));
  }
}
for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
  costs[i][j] = Math.min(costs[i][j], costs[i][k] + costs[k][j]);
}
const transfers = new Set();
for (const [i, from] of stops.entries()) for (const [j, to] of stops.entries()) {
  const result = journey(graph, from, to);
  if (from === to) { assert.equal(result, null); continue; }
  assert.equal(result.count * n + result.legs.length, costs[i][j], from + " to " + to);
  result.legs.slice(1).forEach(leg => transfers.add(leg.at));
  assert.ok(tierFor(result.count, bands) >= 0);
}
assert.deepEqual(transfers, new Set([...metro.interchanges.map(i => i.name), "Kit Kat"]));
assert.deepEqual(journey(graph, "Imbaba", "Tawfikia").legs.map(leg => leg.at), ["Imbaba", "Kit Kat"]);
assert.equal(journey(graph, "Nasser", "Tawfikia").legs.length, 1);
assert.equal(journey(graph, "Nasser", "Imbaba").legs.length, 1);
assert.equal(tierFor(0, bands), -1);
bands.forEach(({ from, to }, i) => {
  assert.equal(tierFor(from, bands), i);
  if (to) assert.equal(tierFor(to, bands), i);
});
console.log(`Metro: ${n * (n - 1)} distinct ordered pairs, ${n} same-station cases, ${transfers.size} changes, ${bands.length} fare tiers, zero-CLS markup and 84 Cyrillic station names passed in EN/AR/RU.`);
