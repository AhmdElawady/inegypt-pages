// Image build (Plan 47 §10.2, P2 G2). Reads originals from materials/ (never published) and writes
// web sizes to src/assets/img/, plus src/_data/images.json (sizes for width/height attributes).
//   photos  materials/photos/originals/P01-*.jpg → graded AVIF + WebP + JPEG at 640/1024/1600/2400
//   screens materials/screens/{framed,raw}/*.png → AVIF + WebP at 360/540/720 (PNG never shipped)
//   cards   one whole card cut from a light screen (CARDS below) → transparent-corner AVIF + WebP at 400/640/900
// Run: npm run images [-- --only=photos|screens|cards]. Skips outputs newer than their source.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").split("=")[1];
const OUT = "src/assets/img";
const manifestPath = "src/_data/images.json";
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : {};

// Per-photo crops (fractions of the auto-rotated original), applied before resizing, e.g.
// P13: { left: 0, top: 0.36, width: 1, height: 0.64 } (P13 retired 2026-12-11; none in use now).
const CROPS = {};
// Framed screens the site never shows: only the press kit reads their PNGs, so no web copies are built.
const SCREENS_NOT_ON_SITE = ["places-map", "trip-arrive"];

const fresh = (src, out) => fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs;

// One grade for every photo (revised 2026-11-16, owner: no beige): natural colour, a little more
// saturation so sky and Nile read blue/green, blacks lifted slightly to the dark-band colour.
function grade(img) {
  const black = [11, 14, 19];               // #0B0E13
  const white = 252;
  const a = black.map((b) => (white - b) / 255);
  return img.modulate({ saturation: 1.08 }).linear(a, black);
}

async function photos() {
  const dir = "materials/photos/originals";
  if (!fs.existsSync(dir)) return;
  fs.mkdirSync(`${OUT}/photos`, { recursive: true });
  for (const f of fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort()) {
    const slot = f.split("-")[0];                         // P01
    const src = path.join(dir, f);
    const meta = await sharp(src).rotate().metadata();
    let w0 = meta.autoOrient?.width ?? meta.width, h0 = meta.autoOrient?.height ?? meta.height;
    const c = CROPS[slot];
    const region = c ? { left: Math.round(c.left * w0), top: Math.round(c.top * h0), width: Math.round(c.width * w0), height: Math.round(c.height * h0) } : null;
    if (region) { w0 = region.width; h0 = region.height; }
    const base = () => (region ? sharp(src).rotate().extract(region) : sharp(src).rotate());
    const widths = [640, 1024, 1600, 2400].filter((w) => w <= w0);
    for (const w of widths) {
      for (const [fmt, opts] of [["avif", { quality: 50, effort: 4 }], ["webp", { quality: 72 }], ["jpg", { quality: 78, mozjpeg: true }]]) {
        const out = `${OUT}/photos/${slot}-${w}.${fmt}`;
        if (fresh(src, out)) continue;
        let img = grade(base().resize({ width: w }));
        img = fmt === "jpg" ? img.jpeg(opts) : img[fmt](opts);
        await img.toFile(out);
      }
    }
    manifest[`photos/${slot}`] = { src: f, width: w0, height: h0, widths, formats: ["avif", "webp", "jpg"], dir: "photos", base: slot };
    console.log(`photo ${slot}: ${widths.join("/")} (${w0}×${h0})`);
  }
}

async function screens() {
  for (const kind of ["framed", "raw"]) {
    const dir = `materials/screens/${kind}`;
    if (!fs.existsSync(dir)) continue;
    fs.mkdirSync(`${OUT}/screens`, { recursive: true });
    for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".png")).sort()) {
      if (SCREENS_NOT_ON_SITE.some((n) => f.startsWith(`${n}-`))) continue;
      const base = f.replace(/\.png$/, "").replace(/\./g, "-");   // s03-trip-day-framed-demo
      const src = path.join(dir, f);
      const { width, height } = await sharp(src).metadata();
      const widths = [360, 540, 720];
      for (const w of widths) {
        for (const [fmt, opts] of [["avif", { quality: 55, effort: 4 }], ["webp", { quality: 80 }]]) {
          const out = `${OUT}/screens/${base}-${w}.${fmt}`;
          if (fresh(src, out)) continue;
          await sharp(src).resize({ width: w })[fmt](opts).toFile(out);
        }
      }
      manifest[`screens/${base}`] = { src: `${kind}/${f}`, width, height, widths, formats: ["avif", "webp"], dir: "screens", base, framed: kind === "framed", demo: f.includes(".demo") };
      console.log(`screen ${base}: ${width}×${height}`);
    }
  }
}

// App cards: one whole card lifted out of a light screenshot, cut on its own edge (measured in the 3x capture) with
// its corners made transparent, so the page can float it with its own shadow. r = the card's corner radius in pixels
// (16 pt cards measure 50 px, 24 pt list cards 73 px). The card's own shadow in the app stays outside the cut.
const CARDS = {
  // 3.14 captures (Dec 2026, 9:41, light; the App Store screenshot inputs). EN and AR share positions.
  "route-metro": { src: "framed/route-result-light-framed.png", left: 145, top: 2085, width: 1180, height: 494, r: 56 },
  "route-metro-ar": { src: "framed/route-result-ar-light-framed.png", left: 145, top: 2085, width: 1180, height: 494, r: 56 },
  "train-1092": { src: "framed/trains-light-framed.png", left: 123, top: 1001, width: 1224, height: 552, r: 50 },
  "train-1092-ar": { src: "framed/trains-ar-light-framed.png", left: 123, top: 999, width: 1224, height: 552, r: 50 },
  "train-2008": { src: "framed/trains-light-framed.png", left: 123, top: 1589, width: 1224, height: 553, r: 50 },
  "train-2008-ar": { src: "framed/trains-ar-light-framed.png", left: 123, top: 1587, width: 1224, height: 552, r: 50 },
  // Third result: the floating tab bar covers its lower edge from y 2684, so cut above it and refill the card's own grey.
  "train-1008": { src: "framed/trains-light-framed.png", left: 123, top: 2177, width: 1224, height: 552, r: 50, fill: 46 },
  "train-1008-ar": { src: "framed/trains-ar-light-framed.png", left: 123, top: 2177, width: 1224, height: 552, r: 50, fill: 46 },
  // Edge cards for the scrolling train list (owner capture 2026-12-11, iPhone 18 Pro Max, raw, list scrolled).
  "train-2030": { src: "extra/trains-scrolled-light.png", left: 48, top: 1074, width: 1224, height: 522, r: 50 },
  "train-988": { src: "extra/trains-scrolled-light.png", left: 48, top: 1638, width: 1224, height: 522, r: 50 },
  // Trip page sections, whole (owner captures 2026-12-12, iPhone 18 Pro Max, raw). white: the grey see-through background becomes white.
  "trip-itinerary": { src: "extra/trip-scrolled-1.png", left: 48, top: 563, width: 1224, height: 857, r: 73, white: true },
  "trip-expenses": { src: "extra/trip-scrolled-1.png", left: 48, top: 1492, width: 1224, height: 971, r: 73, white: true },
  "trip-weather": { src: "extra/trip-scrolled-2.png", left: 48, top: 1319, width: 1224, height: 553, r: 73, white: true },
  "trip-good-to-know": { src: "extra/trip-scrolled-2.png", left: 48, top: 1944, width: 1224, height: 579, r: 73, white: true },
};

// Turns a card's own light background white and leaves its content alone. The background is read per row from the blank
// strips inside both edges (a running median skips the dividers); each pixel is then lifted by how much of that background
// shows through it. Anything at half its brightness or darker (black and grey text, icons) keeps its exact colour.
async function whiten(png) {
  const { data, info: { width: w, height: h } } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  const strip = (x0) => [0, 1, 2].map((c) => {
    const rows = Array.from({ length: h }, (_, y) => median(Array.from({ length: 10 }, (_, i) => data[(y * w + x0 + i) * 3 + c])));
    return rows.map((_, y) => median(rows.slice(Math.max(0, y - 25), y + 26)));
  });
  const a = strip(20), b = strip(w - 30);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3, bg = [0, 1, 2].map((c) => a[c][y] + (b[c][y] - a[c][y]) * (x / w) - 1.5);
    const through = Math.max(0, Math.min(1, ...bg.map((v, c) => data[i + c] / v)) * 2.1 - 1.1);
    for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, Math.round(data[i + c] + through * (255 - bg[c])));
  }
  return sharp(data, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
}

async function cards() {
  fs.mkdirSync(`${OUT}/cards`, { recursive: true });
  for (const [name, c] of Object.entries(CARDS)) {
    const src = path.join("materials/screens", c.src);
    if (!fs.existsSync(src)) continue;
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}"><rect width="${c.width}" height="${c.height}" rx="${c.r}" ry="${c.r}"/></svg>`);
    // fill: rows taken from the bottom of the cut and repainted in the card's background (rgb 242,242,244).
    const fill = c.fill || 0;
    const base = await sharp(src).extract({ left: c.left, top: c.top, width: c.width, height: c.height - fill })
      .extend({ bottom: fill, background: { r: 242, g: 242, b: 244, alpha: 1 } }).png().toBuffer();
    const cut = await sharp(c.white ? await whiten(base) : base).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    const widths = [400, 640, 900].filter((w) => w <= c.width);
    if (!widths.length) widths.push(c.width);
    for (const w of widths) {
      for (const [fmt, opts] of [["avif", { quality: 60, effort: 4 }], ["webp", { quality: 86, alphaQuality: 100 }]]) {
        const out = `${OUT}/cards/${name}-${w}.${fmt}`;
        if (fresh(src, out) && fs.statSync(out).mtimeMs >= fs.statSync("scripts/build-images.mjs").mtimeMs) continue;
        await sharp(cut).resize({ width: w })[fmt](opts).toFile(out);
      }
    }
    manifest[`cards/${name}`] = { src: c.src, width: c.width, height: c.height, widths, formats: ["avif", "webp"], dir: "cards", base: name, radius: c.r };
    console.log(`card ${name}: ${c.width}×${c.height}`);
  }
}

// App icon files (src/assets/logo: icon-1024/512, apple-touch-icon, favicon, marks) are written by the app repo's brand
// export, InEgyptUI/Marketing/AppStore/Identity/export_brand_assets.swift, from the current AppIcon.icon geometry and
// colours. This script no longer touches them: its old source (materials/logo/source-png, Nov 2026) is the previous icon.
if (!ONLY || ONLY === "screens") await screens();
if (!ONLY || ONLY === "cards") await cards();
if (!ONLY || ONLY === "photos") await photos();
fs.writeFileSync(manifestPath, JSON.stringify(Object.fromEntries(Object.entries(manifest).sort()), null, 2) + "\n");
let total = 0;
for (const f of fs.readdirSync(OUT, { recursive: true })) { const p = path.join(OUT, f); if (fs.statSync(p).isFile()) total += fs.statSync(p).size; }
console.log(`images.json: ${Object.keys(manifest).length} entries; src/assets/img total ${(total / 1048576).toFixed(1)} MB`);
