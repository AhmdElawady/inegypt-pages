// Press kit zip (src/assets/press/InEgypt-press-kit.zip), linked from /press/ and /ar/press/.
// Sources: the App Store screenshot exports and the brand files written by the app repo
// (InEgyptUI/Marketing/AppStore: Screenshots/tools/render_screenshots.swift, Identity/export_brand_assets.swift),
// and the framed 3.14 captures in materials/screens/framed. Run: npm run press (needs the `zip` command).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const APP = process.env.INEGYPT_APP_REPO || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../InEgyptUI");
const EXPORTS = path.join(APP, "Marketing/AppStore/Screenshots/exports/iphone-6.9");
const FRAMED = "materials/screens/framed";
const LOGO = "src/assets/logo";
const OUT = "src/assets/press/InEgypt-press-kit.zip";
const NAMES = ["01-plan", "02-route", "03-arrive", "04-map", "05-itinerary", "06-trains", "07-tips", "08-discover"];
const SCREENS = ["trip-dashboard", "route-result", "trip-arrive", "places-map", "day-itinerary", "trains", "situations", "discover"];

const work = fs.mkdtempSync(path.join(os.tmpdir(), "inegypt-press-"));
const kit = path.join(work, "InEgypt-press-kit");
for (const [locale, dir, suffix] of [["en-US", "english", ""], ["ar", "arabic", "-ar"]]) {
  fs.mkdirSync(path.join(kit, "app-store-screenshots", dir), { recursive: true });
  fs.mkdirSync(path.join(kit, "app-screens", dir), { recursive: true });
  for (const [i, name] of NAMES.entries()) {
    const shot = path.join(EXPORTS, locale, `${String(i + 1).padStart(2, "0")}.png`);
    if (!fs.existsSync(shot)) throw new Error(`missing App Store export ${shot}`);
    await sharp(shot).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(kit, "app-store-screenshots", dir, `InEgypt-${name}.jpg`));
    const screen = path.join(FRAMED, `${SCREENS[i]}${suffix}-light-framed.png`);
    await sharp(screen).resize({ width: 980 }).png({ compressionLevel: 9, palette: true, quality: 92 })
      .toFile(path.join(kit, "app-screens", dir, `InEgypt-${name}.png`));
  }
}
fs.mkdirSync(path.join(kit, "logo"));
for (const [from, to] of [["icon-1024.png", "InEgypt-app-icon-1024.png"], ["app-icon.svg", "InEgypt-app-icon.svg"],
  ["mark-orange.svg", "InEgypt-mark-orange.svg"], ["mark-white.svg", "InEgypt-mark-white.svg"]]) {
  fs.copyFileSync(path.join(LOGO, from), path.join(kit, "logo", to));
}
fs.copyFileSync("scripts/press-kit-README.txt", path.join(kit, "README.txt"));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.rmSync(OUT, { force: true });
execFileSync("zip", ["-qrX9", path.resolve(OUT), "InEgypt-press-kit", "-x", ".*"], { cwd: work });
fs.rmSync(work, { recursive: true, force: true });
console.log(`${OUT}: ${(fs.statSync(OUT).size / 1048576).toFixed(1)} MB`);
