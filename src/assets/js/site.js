// InEgypt site script (Plan 47 §8.6, §10.3: ≤ 8 KB, deferred; the page works without it).
(() => {
  const doc = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Reveal on scroll: content already in view stays immediately visible; below-the-fold items animate once on enter.
  const items = document.querySelectorAll("[data-reveal]");
  if (!reduce && "IntersectionObserver" in window && items.length) {
    const cutoff = innerHeight * 0.96;
    const pending = [];
    items.forEach((el) => {
      if (el.getBoundingClientRect().top < cutoff) el.classList.add("is-in");
      else pending.push(el);
    });
    if (pending.length) {
      doc.classList.add("js-reveal");
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
      }, { rootMargin: "0px 0px 140px 0px", threshold: 0.01 });
      pending.forEach((el) => io.observe(el));
    }
  }

  // Floating nav (Tripsy style): tighten while scrolling down, open again on the way up, with clamped overscroll + travel threshold + cooldown so it never vibrates.
  const nav = document.querySelector("[data-nav]");
  if (nav) {
    let compact = false, lastY = scrollY, anchorY = scrollY, dir = 0, lastFlip = 0, ticking = false;
    const syncNav = () => {
      const maxY = Math.max(0, doc.scrollHeight - innerHeight);
      const y = Math.min(Math.max(scrollY, 0), maxY);
      const d = y - lastY;
      const now = performance.now();
      if (y <= 48) {
        if (compact) { compact = false; nav.classList.remove("is-compact"); lastFlip = now; }
        anchorY = y; dir = 0;
      } else if (d !== 0) {
        const nextDir = d > 0 ? 1 : -1;
        if (nextDir !== dir) { dir = nextDir; anchorY = lastY; }
        if (now - lastFlip >= 280) {
          if (!compact && dir > 0 && y > 96 && y - anchorY >= 36) {
            compact = true; nav.classList.add("is-compact"); anchorY = y; lastFlip = now;
          } else if (compact && dir < 0 && anchorY - y >= 36) {
            compact = false; nav.classList.remove("is-compact"); anchorY = y; lastFlip = now;
          }
        }
      }
      lastY = y;
      ticking = false;
    };
    addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(syncNav); } }, { passive: true });
  }

  // City row: the pause button appears only when this runs (WCAG 2.2.2); reduced motion has no animation and no button.
  document.querySelectorAll("[data-marquee]").forEach((row) => {
    const btn = row.querySelector("[data-marquee-toggle]");
    if (!btn || reduce) return;
    btn.hidden = false;
    btn.addEventListener("click", () => {
      const paused = row.classList.toggle("is-paused");
      btn.setAttribute("aria-pressed", String(paused));
    });
  });

  // Tabs (Pro page plan switch): shown only when this runs; panels stay visible without it.
  document.querySelectorAll("[data-tabs]").forEach((list) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const panels = tabs.map((t) => document.getElementById(t.getAttribute("aria-controls")));
    const select = (i, focus) => tabs.forEach((t, j) => {
      const on = i === j;
      t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
      panels[j].classList.toggle("is-active", on); panels[j].hidden = !on;
      if (on && focus) t.focus();
    });
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => select(i));
      t.addEventListener("keydown", (e) => {
        const rtl = getComputedStyle(list).direction === "rtl";
        const k = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
        if (k) { e.preventDefault(); select((i + k + tabs.length) % tabs.length, true); }
        if (e.key === "Home") { e.preventDefault(); select(0, true); }
        if (e.key === "End") { e.preventDefault(); select(tabs.length - 1, true); }
      });
    });
    list.hidden = false; list.closest("section").classList.add("has-tabs"); select(0);
  });

  // Share row: Web Share where present, else copy the link.
  document.querySelectorAll("[data-share]").forEach((s) => {
    const a = s.querySelector("[data-share-url]");
    const status = s.querySelector(".share__status");
    a.addEventListener("click", async (ev) => {
      ev.preventDefault();
      const url = new URL(a.dataset.shareUrl, location.href).href;
      try {
        if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ url, title: document.title }); return; }
        await navigator.clipboard.writeText(url);
        status.textContent = s.dataset.copied;
        setTimeout(() => { status.textContent = ""; }, 2500);
      } catch { /* user cancelled */ }
    });
  });

  // Mobile menu: close with Escape or a click outside.
  const menu = document.querySelector(".nav__menu");
  if (menu) {
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); }
    });
    document.addEventListener("click", (e) => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  }

  // Homepage Fair Prices Quick-Check tabs: progressive enhancement + accessible keyboard arrow support.
  document.querySelectorAll("[data-price-widget]").forEach((box) => {
    const tabs = [...box.querySelectorAll("[data-price-tab]")];
    const panels = [...box.querySelectorAll("[data-price-panel]")];
    if (!tabs.length || !panels.length) return;
    box.classList.add("js-price-tabs");
    const show = (idx, focus) => {
      const id = tabs[idx].dataset.priceTab;
      tabs.forEach((t, j) => {
        const on = j === idx;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        if (on && focus) t.focus();
      });
      panels.forEach((p) => p.classList.toggle("is-active", p.dataset.pricePanel === id));
    };
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => show(i));
      t.addEventListener("keydown", (e) => {
        const rtl = getComputedStyle(box).direction === "rtl";
        const k = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
        if (k) { e.preventDefault(); show((i + k + tabs.length) % tabs.length, true); }
        if (e.key === "Home") { e.preventDefault(); show(0, true); }
        if (e.key === "End") { e.preventDefault(); show(tabs.length - 1, true); }
      });
    });
    show(0);
  });

  // Download page: preserve a ?ct=<campaign> query param onto App Store install links.
  const dlPage = document.querySelector("[data-download-page]");
  const dlCt = dlPage ? (new URLSearchParams(location.search).get("ct") || "") : "";
  if (dlPage && dlCt && /^[a-zA-Z0-9_-]{2,40}$/.test(dlCt)) {
    dlPage.querySelectorAll('a[data-app-link], .badge[href*="apps.apple.com"]').forEach((a) => {
      const u = new URL(a.href);
      u.searchParams.set("ct", dlCt);
      a.href = u.href;
    });
  }
})();
