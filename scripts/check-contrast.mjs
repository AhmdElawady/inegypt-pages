// Re-check every text/background token pair (Plan 47 §8.1, §10.5). Fails under 4.5:1 for text, 3:1 for UI shapes.
import fs from "node:fs";
const css = fs.readFileSync("src/_includes/css/tokens.css", "utf8");
function block(selector) {
  const m = css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([\\s\\S]*?)\\n\\}"));
  const vars = {};
  for (const [, k, v] of m[1].matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})\b/g)) vars[k] = v;
  return vars;
}
const light = block(":root");
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const TEXT = 4.5, UI = 3.0;
const pairs = [
  // [foreground, background, minimum, use]
  ["ink", "paper", TEXT, "body text"], ["ink", "surface", TEXT, "card text"],
  ["ink-2", "paper", TEXT, "secondary text"], ["ink-2", "surface", TEXT, "secondary on cards"],
  ["link", "paper", TEXT, "links"], ["link", "surface", TEXT, "links on cards"],
  ["plan", "paper", TEXT, "plan colour text"], ["route", "paper", TEXT, "route colour text"], ["price", "paper", TEXT, "price colour text"],
  ["safe", "paper", TEXT, "safety colour text"], ["nile", "paper", TEXT, "Nile text"], ["dusk", "paper", TEXT, "dusk text"],
  ["plan", "surface", TEXT, "chip text on cards"], ["route", "surface", TEXT, "x mark on cards"],
  ["tips", "paper", TEXT, "tips colour text"], ["success", "paper", TEXT, "Free chip text"], ["price", "soft", TEXT, "price colour on soft grey"],
  // app-area tiles: a white glyph on the filled tile (Home's route tile, the Essentials doors)
  ["paper", "route", UI, "white glyph on the route tile"], ["paper", "price", UI, "white glyph on the price tile"],
  ["paper", "tips", UI, "white glyph on the tips tile"], ["paper", "safe", UI, "white glyph on the emergency tile"],
  ["paper", "action-deep", UI, "white glyph on the plan gradient's deep end"],
  ["focus-ring", "paper", UI, "focus ring"], ["focus-ring", "surface", UI, "focus ring on cards"], ["focus-ring", "soft", UI, "focus ring on soft grey"],
  // buttons, cards and dark surfaces (home, Pro page, footer)
  ["paper", "ink", TEXT, "black button label"], ["paper", "night", TEXT, "hero text (behind the photo overlay)"],
  ["ink", "soft", TEXT, "card text on soft grey"], ["ink-2", "soft", TEXT, "secondary on soft grey"], ["link", "soft", TEXT, "links on soft grey"],
  ["ink", "warm", TEXT, "card text on warm"], ["ink-2", "warm", TEXT, "secondary on warm"], ["plan", "warm", TEXT, "page label on warm"], ["action-deep", "warm", UI, "Pro icons on warm"],
  ["paper", "deep-neutral", TEXT, "headings on dark"], ["deep-ink", "deep-neutral", TEXT, "text on dark"],
  ["deep-muted", "deep-neutral", TEXT, "secondary text on dark"], ["deep-link", "deep-neutral", TEXT, "footer links"], ["deep-accent", "deep-neutral", TEXT, "orange text and link hover on dark"],
  ["paper", "deep-surface", TEXT, "headings on dark cards"], ["deep-muted", "deep-surface", TEXT, "secondary on dark cards"], ["deep-soft-ink", "deep-surface", TEXT, "answers on dark cards"], ["deep-accent", "deep-surface", TEXT, "orange on dark cards"],
  ["paper", "shield-bg", TEXT, "headings on shield dark"], ["deep-ink", "shield-bg", TEXT, "body on shield dark"], ["deep-soft-ink", "shield-surface", TEXT, "muted on shield pills"], ["deep-accent", "shield-bg", TEXT, "orange on shield dark"], ["tips-light", "shield-bg", TEXT, "indigo accent on shield dark"],
  ["paper", "vault-bg", TEXT, "headings on privacy vault"], ["deep-ink", "vault-card", TEXT, "body on vault card"], ["deep-soft-ink", "vault-card", TEXT, "secondary on vault card"], ["deep-green", "vault-card", TEXT, "green status on vault card"],
  ["paper", "pro-dark", TEXT, "headings on dark Pro card"], ["deep-ink", "pro-dark", TEXT, "body on dark Pro card"], ["deep-soft-ink", "pro-dark", TEXT, "muted on dark Pro card"], ["deep-accent", "pro-dark", TEXT, "orange on dark Pro card"],
];
// Reported, not enforced: #F25C00 is used for fills, the logo and decorative shapes, never alone to convey state (§2.2).
const INFO = [["action", "paper", "orange fills on paper"], ["action", "surface", "orange fills on cards"],
  ["ink", "action", "PRO badge text on the light end of its gradient (#CC4600 end is about 4:1; a brand mark)"],
];
let fail = 0;
for (const [name, t] of [["light", light]]) {
  for (const [fg, bg, min, use] of pairs) {
    if (!t[fg] || !t[bg]) { console.log(`?? ${name} ${fg}/${bg}: token missing`); fail++; continue; }
    const r = ratio(t[fg], t[bg]);
    const ok = r >= min - 1e-9;
    if (!ok) fail++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name.padEnd(5)} ${(fg + " on " + bg).padEnd(22)} ${r.toFixed(2)}:1 (min ${min}) ${use}`);
  }
}
for (const [name, t] of [["light", light]]) for (const [fg, bg, use] of INFO) console.log(`info ${name.padEnd(5)} ${(fg + " on " + bg).padEnd(22)} ${ratio(t[fg], t[bg]).toFixed(2)}:1 ${use} (decorative)`);
if (fail) { console.error(`check-contrast: ${fail} pair(s) below the minimum`); process.exit(1); }
console.log("check-contrast: all pairs pass");
