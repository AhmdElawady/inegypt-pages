// InEgypt site script (Plan 47 §8.6, §10.3: lightweight, deferred; the page works without it).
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
      }, { rootMargin: "0px 0px 120px 0px", threshold: 0.01 });
      pending.forEach((el) => io.observe(el));
    }
  }

  // Adaptive glass header + iOS Safari theme-color + 60fps hero scroll-depth parallax (--hero-p).
  const nav = document.querySelector("[data-nav]");
  const hero = document.querySelector("[data-hero]");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (hero) {
    let ticking = false;
    let lastLight = null;
    const syncHero = () => {
      const rect = hero.getBoundingClientRect();
      const isLight = rect.bottom <= 56;
      if (nav) nav.classList.toggle("is-light", isLight);
      if (themeMeta && isLight !== lastLight) {
        themeMeta.setAttribute("content", isLight ? "#FFFFFF" : "#090B0F");
        lastLight = isLight;
      }
      if (!reduce && rect.bottom > 0) {
        const p = Math.min(1, Math.max(0, scrollY / 560));
        hero.style.setProperty("--hero-p", p.toFixed(3));
      }
      ticking = false;
    };
    syncHero();
    addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(syncHero); } }, { passive: true });
    addEventListener("resize", syncHero, { passive: true });
  }

  // Interactive Apple-style Trip Planner device showcase ([data-showcase]).
  document.querySelectorAll("[data-showcase]").forEach((root) => {
    const steps = [...root.querySelectorAll("[data-step]")];
    const btns = [...root.querySelectorAll("[data-step-btn]")];
    const screens = [...root.querySelectorAll("[data-screen]")];
    const dots = [...root.querySelectorAll("[data-step-dot]")];
    const stage = root.querySelector(".showcase__stage");
    if (!steps.length || !btns.length) return;

    let warmed = false;
    const warmScreens = () => {
      if (warmed) return;
      warmed = true;
      screens.forEach((s) => s.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = "eager"; }));
    };
    root.addEventListener("pointerenter", warmScreens, { once: true, passive: true });
    root.addEventListener("focusin", warmScreens, { once: true });

    const select = (idx, focus) => {
      warmScreens();
      const id = steps[idx].dataset.step;
      const tone = steps[idx].dataset.tone || "amber";
      if (stage) stage.dataset.stageTone = tone;
      steps.forEach((st, j) => st.classList.toggle("is-active", j === idx));
      btns.forEach((b, j) => {
        const on = j === idx;
        b.setAttribute("aria-selected", String(on));
        b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      });
      screens.forEach((sc) => sc.classList.toggle("is-active", sc.dataset.screen === id));
      dots.forEach((d, j) => d.classList.toggle("is-active", j === idx));
    };

    btns.forEach((b, i) => {
      b.addEventListener("click", () => {
        select(i);
        if (stage && innerWidth <= 1024) {
          const sr = stage.getBoundingClientRect();
          if (sr.top < 64) {
            scrollTo({ top: Math.max(0, scrollY + sr.top - 68), behavior: reduce ? "auto" : "smooth" });
          }
        }
      });
      b.addEventListener("keydown", (e) => {
        const rtl = getComputedStyle(root).direction === "rtl";
        const k = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
        if (k) { e.preventDefault(); select((i + k + btns.length) % btns.length, true); }
        if (e.key === "Home") { e.preventDefault(); select(0, true); }
        if (e.key === "End") { e.preventDefault(); select(btns.length - 1, true); }
      });
    });
    dots.forEach((d, i) => d.addEventListener("click", () => select(i)));

    // Deep-link support for #plan
    const syncHash = () => {
      if (location.hash === "#plan") {
        const idx = steps.findIndex((st) => st.id === "plan");
        if (idx >= 0) select(idx);
      }
    };
    syncHash();
    addEventListener("hashchange", syncHash);
  });

  // Tabs (Pro page plan switch) + gliding segmented pill thumb: shown only when this runs; panels stay visible without it.
  document.querySelectorAll("[data-tabs]").forEach((list) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const panels = tabs.map((t) => document.getElementById(t.getAttribute("aria-controls")));
    let current = 0;
    const placeThumb = () => {
      const t = tabs[current];
      const lr = list.getBoundingClientRect();
      const tr = t.getBoundingClientRect();
      if (!lr.width || !tr.width) return;
      const rtl = getComputedStyle(list).direction === "rtl";
      const offset = rtl ? (lr.right - tr.right) : (tr.left - lr.left);
      list.style.setProperty("--thumb-offset", `${offset.toFixed(1)}px`);
      list.style.setProperty("--thumb-y", `${(tr.top - lr.top).toFixed(1)}px`);
      list.style.setProperty("--thumb-w", `${tr.width.toFixed(1)}px`);
      list.style.setProperty("--thumb-h", `${tr.height.toFixed(1)}px`);
      list.classList.add("has-thumb");
    };
    const select = (i, focus) => {
      current = i;
      tabs.forEach((t, j) => {
        const on = i === j;
        t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
        panels[j].classList.toggle("is-active", on); panels[j].hidden = !on;
        if (on && focus) t.focus();
      });
      placeThumb();
    };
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
    list.hidden = false; list.closest("section").classList.add("has-tabs");
    requestAnimationFrame(() => select(0));
    if ("ResizeObserver" in window) new ResizeObserver(placeThumb).observe(list);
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

  // Mobile menu: close with Escape, a click outside, link navigation, or back-forward restore.
  const menu = document.querySelector(".nav__menu");
  if (menu) {
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); }
    });
    document.addEventListener("click", (e) => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
    menu.querySelectorAll(".nav__panel a").forEach((a) => a.addEventListener("click", () => { menu.open = false; }));
    addEventListener("pageshow", () => { menu.open = false; });
  }

  // Homepage Fair Prices Quick-Check tabs + gliding iOS segmented pill thumb.
  document.querySelectorAll("[data-price-widget]").forEach((box) => {
    const list = box.querySelector(".price-tabs");
    const tabs = [...box.querySelectorAll("[data-price-tab]")];
    const panels = [...box.querySelectorAll("[data-price-panel]")];
    if (!list || !tabs.length || !panels.length) return;
    box.classList.add("js-price-tabs");
    let current = 0;

    const placeThumb = () => {
      const t = tabs[current];
      const lr = list.getBoundingClientRect();
      const tr = t.getBoundingClientRect();
      if (!lr.width || !tr.width) return;
      const rtl = getComputedStyle(list).direction === "rtl";
      const offset = rtl ? (lr.right - tr.right) : (tr.left - lr.left);
      list.style.setProperty("--thumb-offset", `${offset.toFixed(1)}px`);
      list.style.setProperty("--thumb-y", `${(tr.top - lr.top).toFixed(1)}px`);
      list.style.setProperty("--thumb-w", `${tr.width.toFixed(1)}px`);
      list.style.setProperty("--thumb-h", `${tr.height.toFixed(1)}px`);
      list.classList.add("has-thumb");
    };

    const show = (idx, focus) => {
      current = idx;
      const id = tabs[idx].dataset.priceTab;
      tabs.forEach((t, j) => {
        const on = j === idx;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        if (on && focus) t.focus();
      });
      panels.forEach((p) => p.classList.toggle("is-active", p.dataset.pricePanel === id));
      placeThumb();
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
    if ("ResizeObserver" in window) new ResizeObserver(placeThumb).observe(list);
  });

  // Smooth height animation for all FAQ accordions across Homepage, Pro, Support, Guides & Metro tool.
  if (!reduce) {
    document.querySelectorAll(".apple-faq details, .faq details").forEach((det) => {
      const sum = det.querySelector("summary");
      if (!sum || !det.animate) return;
      let anim = null;
      sum.addEventListener("click", (e) => {
        e.preventDefault();
        if (anim) anim.cancel();
        const startH = det.offsetHeight;
        if (det.open) {
          det.classList.add("is-closing");
          const endH = sum.offsetHeight;
          anim = det.animate([{ height: `${startH}px` }, { height: `${endH}px` }], {
            duration: 260, easing: "cubic-bezier(.16, 1, .3, 1)"
          });
          anim.onfinish = () => { det.open = false; det.classList.remove("is-closing"); anim = null; };
          anim.oncancel = () => det.classList.remove("is-closing");
        } else {
          det.open = true;
          const endH = det.offsetHeight;
          anim = det.animate([{ height: `${startH}px` }, { height: `${endH}px` }], {
            duration: 300, easing: "cubic-bezier(.16, 1, .3, 1)"
          });
          anim.onfinish = () => { anim = null; };
        }
      });
    });
  }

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
