# Building the InEgypt website (Plan 47)

The site is built with Eleventy from `src/` into `_site/`, in English, Arabic and Russian, and published live to `https://inegypt.app/` by `.github/workflows/pages.yml` on every push to `main`. `materials/` stays out of git (`.git/info/exclude`).

```sh
npm install            # once; exact versions are pinned in package.json
npm run sync           # copy privacy/terms + published knowledge atoms from the app repo (sibling ../InEgyptUI, or INEGYPT_APP_REPO)
npm run images         # grade photos and size screens from materials/ → src/assets/img/ (slow: ~1.5 min)
npm run share          # rebuild the home and guide link-preview images (src/assets/share/)
npm run share -- --guides  # rebuild only the guide link previews
npm run press          # rebuild the press kit zip (src/assets/press/) from the App Store exports + materials/screens/framed
npm run build          # icons + fonts + Eleventy → _site/
npm run check          # contrast, banned claims, legal byte-equality, logical CSS, links/anchors/hreflang
node scripts/test-metro-fare.mjs    # verifies all Cairo Metro station pairs, transfers and fare tiers (EN/AR/RU)
node scripts/test-budget-calc.mjs   # verifies Cairo budget & Giza day calculators, tip scoping, FX and EN/AR/RU HTML
node scripts/test-itinerary-check.mjs # verifies all 7 EN/RU itinerary checker rules and built HTML
node scripts/test-first-day.mjs       # verifies My First Day in Egypt planner, quote gating, FX and offline HTML
node scripts/test-trip-budget.mjs     # verifies Multi-day Egypt Trip Budget, styles, USD visa, CSV and offline HTML
npm run serve          # preview at http://localhost:8080/
```

## Where things are

| Where | What |
|---|---|
| `src/_data/facts.json` | The signed fact sheet. Every count, price and on/off switch comes from here (Arabic Siri phrases: `iphoneFeatures.siriPhrases.valueAr`) |
| `src/_data/factsAr.json`, `src/_data/factsRu.json` | Arabic and Russian for the English values in `facts.json` (languages, modes, dates…), keyed by the English text |
| `src/_data/atoms.json`, `src/_data/atomsRu.json` | Published knowledge atoms from the app (`npm run sync`), with English and Arabic text (`atoms.json`) and extracted Russian text (`atomsRu.json`); every price on the site comes from here |
| `src/_data/tools.json` | Free browser travel tools registry (kept separate from `guideIndex.json` so article counts stay accurate) |
| `src/assets/js/metro-fare.js`, `src/assets/js/budget-calc.js`, `src/assets/js/driver-card.js`, `src/assets/js/itinerary-check.js`, `src/assets/js/first-day.js`, `src/assets/js/trip-budget.js` | Page-scoped progressive-enhancement ES modules (0 KB on homepage) for the metro calculator, shared Cairo/Giza cost estimator, airport driver card, itinerary checker, My First Day in Egypt arrival planner and Multi-day Egypt Trip Budget calculator |
| `src/_data/home/`, `features/`, `support.json`, `strings/` | Page copy, one file per language (`en`, `ar`, `ru`) or per-language blocks inside |
| `src/_data/images.json` | Sizes of the built images (`npm run images`) |
| `src/_data/qr.js` | QR codes for every `web_…_qr` campaign found in the templates |
| `src/_includes/css/` | `tokens.css` (colors, type, space, radii; every text pair is contrast-checked), `base.css` (layout, nav, footer, buttons), `components.css` (parts used across pages: FAQ, arrow link, guide card, ticket, app box, tables), `tools.css` (free travel tools: emergency card, cost estimators, driver card, SVG corridor diagram, itinerary checker, print styles), `inner.css` (the one hero, band, card and dark panel of every inner page), then what is special to a page: `home.css`, `pro.css`, `android.css`, `pages.css`, `features.css`. Bundled and minified into `/assets/css/site.css` |
| `src/_includes/components/` | Nunjucks macros: `picture`/`device`, `ticket`/`appbox`/`guideCard`/`related`, `tile`/`modeBadges`, calls (`installBtn`, `arrowLink`, badge, QR, share), guide helpers |
| `src/_includes/pages/` | Templates shared across languages (home, features, support, what's new, guides hub, metro calculator) |
| `src/ar/`, `src/ru/` | The Arabic and Russian pages. Prose pages (about, press, guides) are separate files; keep them in step with the English one |
| `src/legal-pages.11ty.js` | `/privacy.html`, `/terms.html` = the app's bundled files byte for byte + footer (English only, on purpose) |
| `src/sitemap.njk`, `src/robots.njk` | `sitemap.xml` with hreflang alternates and `<lastmod>`, `robots.txt` |
| `src/_lib/lastmod.js` | The `<lastmod>` date: last commit of the files holding the page's text, the guide's `updatedOn`, or its newest fact check. Layout and CSS edits do not count. A page whose text moves to a new data file needs a line in `textFiles` |
| `scripts/indexnow.mjs`, `src/indexnow-key.njk` | On publish, tells Bing and Yandex which pages changed (IndexNow). Google reads the sitemap instead. Runs only in `pages.yml` and never blocks a publish |
| `scripts/` | sync, icons, fonts, images, share cards and the five checks |
| `.github/workflows/pages.yml` | Build + check + publish. **Every push to `main` publishes the site** (or run it by hand); it needs Settings → Pages → Source = GitHub Actions |

## Three languages & suggestion bar

Every page that exists in multiple languages declares its group in front matter: `altUrls: { en: "/x/", ar: "/ar/x/", ru: "/ru/x/" }` (or `{ en, ru }` when no Arabic page exists).
That one line makes the hreflang tags, the sitemap alternates, the header language dropdown, the `localUrl` filter (`{{ "/features/" | localUrl(lang) | url }}`), and the zero-cookie smart top suggestion bar (`.lang-bar` in `src/assets/js/site.js`, which checks `navigator.languages` against `<link rel="alternate" hreflang="...">` and stores dismissal/choice in `sessionStorage` only).
Never hand-write `"/ar/…" if lang == "ar"` in shared templates. `npm run check` fails if any pair does not point both ways.

## Images

Screens come from the App Store capture set (`InEgyptUI/Marketing/AppStore/Screenshots/inputs/iphone-{en,ar}`, framed
1470 × 3000, 9:41, light), copied to `materials/screens/framed/<name>[-ar]-light-framed.png`. Pages pick the Arabic capture
on Arabic pages (`sx` in `pages/home.njk`, `-ar` keys in `features/ar.json`). Unused older captures sit in
`materials/screens/unused/` so `npm run images` does not publish them again.

The logo files in `src/assets/logo/` (icon PNGs, apple-touch-icon, favicon, marks) are written by the app repo's
`Marketing/AppStore/Identity/export_brand_assets.swift`; `npm run images` no longer touches them. The home link previews
(`share/home*.png`) are the App Store product-page header (`Marketing/AppStore/HeaderAssets/exports/header-3840x1646.png`).

`picture(key, alt, sizes, load)`: `load` is `"lazy"` (default, below the fold), `"eager"` (above the fold) or `"high"`
(the one LCP image per page, normally the hero photo).

## Design rules

- One orange button per page, in the hero (`.btn--plan`); every repeated call further down is black, or white on a dark panel.
- White card on a soft band, soft card on a white band (`.card` does this by itself). Dark panel (`.vault`) closes a page.
- Radii: panel 28, card 22, box inside a card 18 (`--r-panel`, `--r-card`, `--r-inner`). Headings in a narrow column use `--fs-h2-narrow`.
- A new inner page starts from `inner.css`; do not copy a hero, band or card under a new prefix.
- English is US spelling (traveler, color, center), like the App Store text.

## Rules the checks enforce

- **Contrast** (`check-contrast`): every text/background token pair ≥ 4.5:1, UI shapes ≥ 3:1. Add new colours to `tokens.css`, not as hex in a component.
- **Claims** (`check-claims`): no feature the app does not have (live tracking, Android, Trip Pass…), in English, Arabic and Russian.
- **Legal** (`check-legal`): privacy and terms equal the app's bundled files.
- **Logical CSS** (`check-css-logical`): no left/right properties, so the Arabic page mirrors by itself.
- **Links** (`check-links`): every internal link and `#anchor` resolves, every hreflang pair is reciprocal, and no Arabic link is marked "(بالإنجليزية)" while pointing to an Arabic page.

The address is `https://inegypt.app/`, set in `facts.json` (`site.url` + `site.pathPrefix`). The domain itself is connected in GitHub
(Settings → Pages → Custom domain) and in Cloudflare DNS; a `CNAME` file is ignored for sites published by a workflow.
`src/app-ads.txt` is served at the root for app versions before 3.14. The scripts/press-kit README names the site address too.
App Store badges and QR codes use the `appLink` filter, the App Store Connect provider token in `app.campaignProviderId_pt`, and consolidate campaign tags into 4 buckets (`web_site`, `web_guides`, `web_pro`, `web_qr`) so each clears Apple's 5-download reporting threshold. Universal Links use `src/.well-known/apple-app-site-association` (claiming `/open/*` only), backed by `src/open.njk` and `/open/` redirect handling in `src/404.njk`.
CSS and JS URLs carry `?v=<hash>` of their sources, so browsers can cache them for long.

When the guides go live, set `publishedOn` for each guide in `src/_data/guideIndex.json`. Set `updatedOn` after a substantial editorial update. The visible fact-check date still comes from the underlying sources.

The new homepage includes the Google Search Console verification tag from the old GitHub Pages address. For `inegypt.app`, add a Domain property (verified with a TXT record in Cloudflare) and submit `https://inegypt.app/sitemap.xml`.
