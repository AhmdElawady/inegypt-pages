// Share cards, 1200 × 630 PNG (Plan 47 §7.4). Home: the App Store header. Guides: logo, page title (≤ 8 words), one photo,
// the line motif in brand orange, SF Pro Display Bold like the app and the App Store screenshots.
// Run npm run share for all cards or npm run share -- --guides for the guides.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const guideIndex = JSON.parse(fs.readFileSync("src/_data/guideIndex.json", "utf8"));
const cards = [];
// Home (EN + AR): the App Store product-page header ("Nile Dusk", the name centred, owner's pick 2026-12-10), cropped to
// 1200 × 630 around its centre, so a shared link matches the store page. The name is Latin in both languages.
const HEADER = path.join(
  process.env.INEGYPT_APP_REPO || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../InEgyptUI"),
  "Marketing/AppStore/HeaderAssets/exports/header-3840x1646.png"
);
if (!process.argv.includes("--guides") && fs.existsSync(HEADER)) {
  const { width, height } = await sharp(HEADER).metadata();
  const w = Math.round((height * 1200) / 630);
  for (const name of ["home", "home-ar", "home-ru"]) {
    const out = `src/assets/share/${name}.png`;
    await sharp(HEADER).extract({ left: Math.round((width - w) / 2), top: 0, width: w, height }).resize(1200, 630)
      .flatten({ background: "#101C23" }).png({ compressionLevel: 9, palette: true, quality: 92, dither: 0.6 }).toFile(out);
    console.log(`${out}: ${(fs.statSync(out).size / 1024).toFixed(0)} KB (App Store header)`);
  }
} else if (!process.argv.includes("--guides")) {
  const ar = JSON.parse(fs.readFileSync("src/_data/home/ar.json", "utf8"));
  cards.push(
    { name: "home", title: ["Plan your Egypt trip.", "Get around with", "confidence."], sub: ["Day-by-day trip plans, metro and train", "routes, fair prices. Free on iPhone."], photo: "photos/P19", position: "centre" },
    { name: "home-ar", rtl: true, title: ar.hero.h1, sub: [ar.hero.trust], photo: "photos/P19", position: "centre" },
  );
}
for (const [slug, guide] of Object.entries(guideIndex)) {
  for (const [locale, copy] of [["en", guide], ["ar", guide.ar], ["ru", guide.ru]]) {
    if (!copy?.shareTitle) continue;
    const rtl = locale === "ar";
    cards.push({ name: locale === "en" ? slug : `${slug}-${locale}`, rtl, title: copy.shareTitle, sub: copy.shareSubtitle, photo: guide.thumb, position: "centre" });
  }
}
const tools = JSON.parse(fs.readFileSync("src/_data/tools.json", "utf8"));
for (const tool of tools) {
  if (!tool.thumb) continue;
  for (const [locale, copy] of [["en", tool.en], ["ar", tool.ar], ["ru", tool.ru]]) {
    if (!copy?.shareTitle) continue;
    const rtl = locale === "ar";
    cards.push({ name: locale === "en" ? tool.id : `${tool.id}-${locale}`, rtl, title: copy.shareTitle, sub: copy.shareSubtitle, photo: tool.thumb, position: "centre" });
  }
}
const images = JSON.parse(fs.readFileSync("src/_data/images.json", "utf8"));
const mark = fs.readFileSync("src/assets/logo/mark-orange.svg", "utf8").replace(/^<svg[^>]*>/, "").replace("</svg>", "");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
fs.mkdirSync("src/assets/share", { recursive: true });

for (const c of cards) {
  const im = images[c.photo];
  const photo = await sharp(`src/assets/img/${im.dir}/${im.base}-1024.jpg`).resize(480, 630, { fit: "cover", position: c.position || "right" })
    .composite([{ input: Buffer.from(c.rtl
      ? '<svg width="480" height="630"><polygon points="28,0 480,0 480,630 0,630 0,28" fill="#fff"/></svg>'
      : '<svg width="480" height="630"><polygon points="0,0 452,0 480,28 480,630 0,630" fill="#fff"/></svg>'), blend: "dest-in" }])
    .png().toBuffer();
  const R = !!c.rtl;                       // RTL: photo on the left, text anchored at the right edge
  const tx = R ? 1104 : 96, anchor = R ? "end" : "start";
  const lineX = R ? 1142 : 56;
  const font = R ? "SF Arabic, Rubik, Geeza Pro, Arial" : "SF Pro Display, Helvetica Neue, Helvetica, Arial";
  const bodyFont = R ? "SF Arabic, Geeza Pro, Arial" : "SF Pro Text, Helvetica, Arial";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="#F5F5F7"/>
  <rect x="${lineX - 2}" y="64" width="4" height="470" rx="2" fill="#F25C00"/>
  <circle cx="${lineX}" cy="64" r="9" fill="#F25C00"/><circle cx="${lineX}" cy="534" r="9" fill="#F25C00"/>
  <svg x="${R ? 1040 : 96}" y="64" width="64" height="64" viewBox="84 70 860 860">${mark}</svg>
  <text x="${R ? 1026 : 172}" y="110" text-anchor="${anchor}" font-family="SF Pro Display, Helvetica Neue, Helvetica, Arial" font-weight="700" font-size="36" letter-spacing="-0.7" fill="#101010">InEgypt</text>
  ${c.title.map((t, i) => `<text x="${tx}" y="${226 + i * 70}" text-anchor="start"${R ? ' direction="rtl"' : ""} font-family="${font}" font-weight="700" font-size="${R ? 54 : 56}" ${R ? "" : 'letter-spacing="-1.2"'} fill="#101010">${esc(t)}</text>`).join("")}
  ${c.sub.map((t, i) => `<text x="${tx}" y="${256 + c.title.length * 70 + i * 34}" text-anchor="start"${R ? ' direction="rtl"' : ""} font-family="${bodyFont}" font-size="26" fill="#555D69">${esc(t)}</text>`).join("")}
</svg>`;
  const out = `src/assets/share/${c.name}.png`;
  await sharp(Buffer.from(svg)).composite([{ input: photo, left: c.rtl ? 0 : 720, top: 0 }]).png({ compressionLevel: 9, palette: true, quality: 90 }).toFile(out);
  console.log(`${out}: ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
}
