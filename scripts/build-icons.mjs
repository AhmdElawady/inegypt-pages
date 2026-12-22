// Keep template names stable while drawing all interface icons on Lucide's
// 24px grid. Only the two social brand marks come from Phosphor.
import fs from "node:fs";

const icons = {
  "map-trifold": "map", path: "route", tag: "tag", "shield-check": "shield-check",
  train: "train-front", "train-simple": "tram-front", tram: "tram-front", bus: "bus",
  airplane: "plane-landing", "airplane-tilt": "plane", compass: "compass", "magnifying-glass": "search",
  microphone: "mic", "wifi-slash": "wifi-off", translate: "languages", check: "check", x: "x",
  tilde: "equal-approximately", "arrow-right": "arrow-right", "arrow-left": "arrow-left",
  "caret-down": "chevron-down", "caret-right": "chevron-right", "caret-left": "chevron-left",
  list: "menu", copy: "copy", "share-network": "share-2", globe: "globe",
  "calendar-blank": "calendar-days", clock: "clock", "map-pin": "map-pin", lightbulb: "lightbulb",
  warning: "triangle-alert", phone: "phone", sparkle: "sparkles", "device-mobile": "smartphone",
  "check-circle": "circle-check", "x-circle": "circle-x", question: "circle-question-mark",
  "envelope-simple": "mail", "qr-code": "qr-code", "lock-simple": "lock-keyhole", receipt: "receipt",
  ticket: "ticket", taxi: "car-taxi-front", "first-aid": "briefcase-medical", boat: "ship",
  storefront: "store", "cloud-sun": "cloud-sun", "list-checks": "list-checks", "clipboard-text": "clipboard-list",
  user: "user", "arrow-circle-down": "circle-arrow-down", "arrow-bend-up-right": "corner-up-right",
  money: "banknote", siren: "siren", bed: "bed", car: "car", "user-circle": "circle-user-round",
  "eye-slash": "eye-off", "navigation-arrow": "navigation", "chart-bar": "chart-column",
  "credit-card": "credit-card", "squares-four": "layout-grid", devices: "tablet-smartphone",
  "bell-ringing": "bell-ring", "device-tablet": "tablet", volume: "volume-2", swap: "arrow-right-left",
  calculator: "calculator", printer: "printer", plus: "plus", minus: "minus", "rotate-ccw": "rotate-ccw"
};
// Preserve the ids referenced by cached pages, including the former solid variants.
const legacy = [
  "map-trifold", "path", "tag", "shield-check", "check-circle", "x-circle", "sparkle", "warning",
  "map-pin", "train", "tram", "bus", "airplane", "device-mobile", "microphone", "wifi-slash", "translate",
  "arrow-circle-down", "arrow-bend-up-right", "money", "lightbulb", "siren", "compass", "airplane-tilt",
  "bed", "car", "lock-simple", "user-circle", "eye-slash", "navigation-arrow", "chart-bar", "credit-card",
  "squares-four", "devices", "bell-ringing", "device-tablet", "phone"
];
for (const key of legacy) icons[key + "-fill"] = icons[key];

const lucide = "node_modules/lucide-static";
const phosphor = "node_modules/@phosphor-icons/core";
function paths(file) {
  const svg = fs.readFileSync(file, "utf8");
  return svg.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/)[1].trim();
}
let out = '<svg xmlns="http://www.w3.org/2000/svg">\n';
for (const root of [lucide, phosphor]) {
  out += `<desc>${fs.readFileSync(root + "/LICENSE", "utf8").replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</desc>\n`;
}
for (const [key, name] of Object.entries(icons)) {
  const body = paths(`${lucide}/icons/${name}.svg`);
  out += `<symbol id="i-${key}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</symbol>\n`;
}
for (const name of ["instagram-logo", "facebook-logo"]) {
  out += `<symbol id="i-${name}" viewBox="0 0 256 256" fill="currentColor">${paths(`${phosphor}/assets/regular/${name}.svg`)}</symbol>\n`;
}
out += "</svg>\n";
fs.mkdirSync("src/assets/icons", { recursive: true });
fs.writeFileSync("src/assets/icons/sprite.svg", out);
console.log(`sprite.svg: ${Object.keys(icons).length} UI symbols and 2 social logos, ${(out.length / 1024).toFixed(1)} KB`);
