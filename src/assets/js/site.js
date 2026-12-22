// InEgypt site script (Plan 47 §8.6, §10.3: lightweight, deferred; the page works without it).
(() => {
  const doc = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Reveal on scroll: batch all layout reads before DOM writes to prevent startup reflows.
  const items = document.querySelectorAll("[data-reveal]");
  if (!reduce && "IntersectionObserver" in window && items.length) {
    const cutoff = innerHeight * 0.96;
    const inView = [];
    const pending = [];
    items.forEach((el) => {
      if (el.getBoundingClientRect().top < cutoff) inView.push(el);
      else pending.push(el);
    });
    inView.forEach((el) => el.classList.add("is-in"));
    if (pending.length) {
      doc.classList.add("js-reveal");
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
      }, { rootMargin: "0px 0px 120px 0px", threshold: 0.01 });
      pending.forEach((el) => io.observe(el));
    }
  }

  const rtl = doc.dir === "rtl";
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const clamp = n => Math.min(1, Math.max(0, n));
  const ease = n => clamp(n) ** 2 * (3 - 2 * clamp(n));

  // A sideways gesture changes one view. Vertical scrolling and pinch zoom stay native.
  function swipe(element, move) {
    let start;
    element.addEventListener("touchstart", e => {
      start = e.touches.length === 1 ? e.touches[0] : null;
    }, { passive: true });
    element.addEventListener("touchcancel", () => { start = null; });
    element.addEventListener("touchend", e => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.5)) move(Math.sign(dx) * (rtl ? 1 : -1));
    }, { passive: true });
  }

  function arrowIndex(e, i, length, vertical = false) {
    const next = rtl ? -1 : 1;
    const delta = { ArrowRight: next, ArrowLeft: -next, ArrowDown: vertical && 1, ArrowUp: vertical && -1 }[e.key];
    if (delta) return (i + delta + length) % length;
    if (e.key === "Home") return 0;
    if (e.key === "End") return length - 1;
    return null;
  }

  const hero = document.querySelector("[data-hero]");
  const planner = document.querySelector("[data-showcase]");
  if (hero && planner) {
    const nav = document.querySelector("[data-nav]");
    const theme = document.querySelector('meta[name="theme-color"]');
    const finale = document.querySelector(".finale");
    const trio = hero.querySelector(".hero-trio");
    const phone = trio.querySelector(".hero-phone--end");
    const track = planner.parentElement;
    const stage = planner.querySelector(".showcase__stage");
    const viewport = stage.querySelector(".showcase__viewport");
    const tabs = planner.querySelector('[role="tablist"]');
    const stepsWrap = planner.querySelector(".showcase__steps");
    const panelsWrap = planner.querySelector(".showcase__panels");
    const buttons = [...tabs.querySelectorAll('[role="tab"]')];
    const panels = [...planner.querySelectorAll('[role="tabpanel"]')];
    const screens = [...planner.querySelectorAll("[data-screen]")];
    const wide = matchMedia("(min-width: 901px)");
    const anchor = track.querySelector(".trip-anchor");
    const routeTrack = document.querySelector(".routes-track");
    const routeRow = routeTrack.querySelector(".routes-showcase");
    const routes = [...document.querySelectorAll("[data-route-line]")].map(line => ({
      line,
      city: line.classList.contains("route-line--city"),
      result: line.parentElement.querySelector("[data-transit-result]"),
      stop: 0,
      offset: 0
    }));
    const galleryCtrl = prepareGallery(document.querySelector("[data-cities]"));
    let active = -1, scrollIndex = -1, pinned = false, routeHeld = false;
    let navEdge = 0, trioOrigin = 0;
    let flight, light, pending = false, measureQueued = false;

    // Reveal all panel elements into the overlapping grid cell for zero-CLS swaps.
    panels.forEach(panel => { panel.hidden = false; });
    panelsWrap.classList.add("is-ready");

    function select(index, schedule = false) {
      if (index === 0) planner.classList.toggle("is-schedule", schedule);
      if (index === active) return;
      active = index;
      stage.dataset.stageTone = buttons[index].dataset.tone;
      buttons.forEach((button, i) => {
        const on = i === index;
        button.classList.toggle("is-active", on);
        button.setAttribute("aria-selected", String(on));
        button.tabIndex = on ? 0 : -1;
        panels[i].classList.toggle("is-active", on);
        panels[i].inert = !on;
        panels[i].setAttribute("aria-hidden", String(!on));
        screens[i].classList.toggle("is-active", on);
        screens[i].setAttribute("aria-hidden", String(!on));
      });
    }
    function choose(index) {
      select(index);
      // A tab can be reached while the hero phone still covers the planner.
      if (flight && viewport.classList.contains("is-arriving")) {
        window.scrollTo({ top: flight.start + flight.duration, behavior: "smooth" });
      }
    }
    buttons.forEach((button, i) => {
      button.addEventListener("click", () => choose(i));
      button.addEventListener("keydown", e => {
        const index = arrowIndex(e, i, buttons.length, wide.matches);
        if (index === null) return;
        e.preventDefault();
        choose(index);
        buttons[index].focus({ preventScroll: true });
      });
    });
    swipe(stage, delta => choose((active + delta + buttons.length) % buttons.length));
    function followHash() {
      if (anchor && location.hash === "#" + anchor.id) {
        const found = buttons.findIndex(button => button.dataset.stepBtn === anchor.dataset.target);
        select(found >= 0 ? found : 0);
      } else if (location.hash === "#trip" || active === -1) select(0);
    }
    followHash();
    addEventListener("hashchange", followHash);

    // Batch layout reads first, then DOM writes, so neither Safari's toolbar nor a step change thrashes layout.
    function measure() {
      measureQueued = false;
      const linked = motion.matches && wide.matches && innerHeight >= 640;
      const frame = planner.getBoundingClientRect();
      const stepsH = stepsWrap.offsetHeight;
      const trioRect = trio.getBoundingClientRect();
      const targetRect = viewport.getBoundingClientRect();
      const trackRect = track.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      const rowRect = routeRow.getBoundingClientRect();
      const routeReads = routes.map(route => ({
        top: route.line.getBoundingClientRect().top,
        card: route.result.getBoundingClientRect(),
        resultH: route.result.offsetHeight
      }));
      const plannerTop = parseFloat(getComputedStyle(planner).top) || 0;
      navEdge = nav?.offsetHeight || 0;
      trioOrigin = trioRect.top + scrollY;

      const offset = wide.matches ? 0 : stageRect.top - frame.top;
      pinned = motion.matches && frame.height - offset + 80 <= innerHeight;
      const hold = motion.matches && innerWidth > 820 && innerHeight >= 620
        ? Math.min(340, innerHeight * .36) : 0;
      routeHeld = hold > 0;
      const rowTop = innerHeight - rowRect.height - 16;

      // Writes
      hero.classList.toggle("is-linked", linked);
      tabs.setAttribute("aria-orientation", wide.matches ? "vertical" : "horizontal");
      if (!wide.matches) planner.style.setProperty("--tabs-height", stepsH + "px");
      track.style.setProperty("--stage-offset", offset + "px");
      track.style.setProperty("--frame-height", frame.height + "px");
      track.classList.toggle("is-pinned", pinned);
      if (linked) {
        const origin = trioRect.top;
        const rest = trackRect.top + targetRect.top - frame.top;
        const top = pinned
          ? plannerTop + targetRect.top - frame.top
          : Math.max(104, (innerHeight + 56 - targetRect.height) / 2);
        const distance = rest - origin;
        phone.style.setProperty("--handoff-top", top + "px");
        phone.style.setProperty("--handoff-distance", distance + "px");
        flight = { start: origin + scrollY - top, duration: distance };
      } else {
        flight = null;
        phone.style.removeProperty("--handoff-top");
        phone.style.removeProperty("--handoff-distance");
        phone.style.removeProperty("opacity");
        viewport.style.removeProperty("opacity");
        viewport.classList.remove("is-arriving");
      }
      routeTrack.classList.toggle("is-held", routeHeld);
      routeTrack.style.blockSize = routeHeld ? (rowRect.height + hold) + "px" : "";
      routeTrack.style.setProperty("--route-top", rowTop + "px");
      routes.forEach((route, i) => {
        const { top, card, resultH } = routeReads[i];
        if (routeHeld) {
          route.offset = top - rowRect.top;
          route.stop = rowTop + route.offset - (route.city ? 0 : hold * .85);
        } else {
          const bottom = card.top + (card.height + resultH) / 2;
          const visible = innerHeight - (bottom - top) - 12;
          route.stop = Math.min(innerHeight * (route.city ? .48 : .26), visible);
        }
      });
      sync();
    }

    function scheduleMeasure() {
      if (!measureQueued) { measureQueued = true; requestAnimationFrame(measure); }
    }

    function sync() {
      pending = false;
      // 1. Read phase: collect all layout metrics before any DOM writes.
      const edge = hero.getBoundingClientRect().bottom;
      const finaleTop = finale ? finale.getBoundingClientRect().top : Infinity;
      const routeTop = routeHeld ? routeTrack.getBoundingClientRect().top : null;
      const lineTops = routes.map(route => routeTop === null
        ? route.line.getBoundingClientRect().top : routeTop + route.offset);
      const galleryRects = galleryCtrl.read();
      const trackBounds = pinned ? track.getBoundingClientRect() : null;
      const plannerFrame = pinned ? planner.getBoundingClientRect() : null;
      const y = scrollY;
      const phoneHidden = flight && phone.style.opacity === "0";

      // 2. Write phase: mutate classes, styles, and active states only.
      galleryCtrl.update(galleryRects);
      const onLight = edge <= navEdge && finaleTop > navEdge;
      if (onLight !== light) {
        light = onLight;
        nav?.classList.toggle("is-light", light);
        theme?.setAttribute("content", light ? "#FFFFFF" : "#090B0F");
      }
      if (motion.matches && (edge > -innerHeight || (flight && !phoneHidden))) {
        hero.style.setProperty("--hero-p", clamp(y / 560));
        if (flight) {
          const arriving = y < flight.start + flight.duration - 1;
          const p = arriving ? clamp((y - flight.start) / flight.duration) : 1;
          hero.style.setProperty("--phone-fade", ease(p / .42));
          viewport.style.opacity = arriving ? 0 : 1;
          viewport.classList.toggle("is-arriving", arriving);
          phone.style.opacity = arriving ? 1 : 0;
        } else {
          const start = Math.max(24, trioOrigin - innerHeight * .56);
          const end = trioOrigin - Math.max(navEdge + 16, innerHeight * .15);
          const duration = Math.max(1, Math.min(innerHeight * .4, 350, end - start));
          hero.style.setProperty("--phone-fade", ease((y - start) / duration));
        }
      }
      const start = innerHeight * .90;
      routes.forEach(({ line, result, stop, city }, i) => {
        const progress = motion.matches ? clamp((start - lineTops[i]) / Math.max(1, start - stop)) : 1;
        const travel = ease(city ? progress : progress * progress);
        line.style.setProperty("--travel", travel);
        result.classList.toggle("is-focused", travel === 1);
      });
      if (!pinned || !trackBounds || !plannerFrame) return;
      const progress = (plannerFrame.top - trackBounds.top) / (trackBounds.height - plannerFrame.height);
      track.classList.toggle("in-progress", progress > 0);
      const position = Math.min(buttons.length, Math.floor(clamp(progress) * (buttons.length + 1)));
      if (position === scrollIndex || tabs.querySelector(":focus-visible")) return;
      scrollIndex = position;
      if (trackBounds.top < innerHeight || location.hash !== "#" + anchor?.id) {
        select(Math.max(0, position - 1), position === 1);
      }
    }
    addEventListener("scroll", () => {
      if (!pending) { pending = true; requestAnimationFrame(sync); }
    }, { passive: true });
    measure();
    document.fonts.ready.then(scheduleMeasure);
    addEventListener("resize", scheduleMeasure);
    motion.addEventListener("change", scheduleMeasure);
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(scheduleMeasure);
      observer.observe(planner);
      observer.observe(hero);
      observer.observe(routeRow);
    }
  }

  function prepareGallery(gallery) {
    const track = gallery.parentElement;
    const photos = gallery.querySelector(".city-gallery__photos");
    const choices = gallery.querySelector(".city-gallery__choices");
    const markers = photos.querySelectorAll("[data-city-marker]");
    const slides = [...photos.querySelectorAll(".city-card")].map((card, i) => ({
      card, marker: markers[i], button: choices.children[i]
    }));
    const count = slides.length;
    // Shuffle once. Scrolling back, swiping and using the buttons all follow this order.
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [slides[i], slides[j]] = [slides[j], slides[i]];
    }
    let active = -1, position = 0;
    function show(index, manual = false) {
      const next = (index + count) % count;
      if (next === active) return;
      active = next;
      photos.setAttribute("aria-live", manual ? "polite" : "off");
      slides.forEach(({ card, marker, button }, i) => {
        const selected = i === active;
        card.classList.toggle("is-active", selected);
        card.setAttribute("aria-hidden", String(!selected));
        marker.classList.toggle("is-active", selected);
        button.setAttribute("aria-pressed", String(selected));
        button.tabIndex = selected ? 0 : -1;
      });
      const { button, marker } = slides[active];
      // Bring nearby markers such as Giza and Cairo to the front.
      marker.parentElement.append(marker);
      requestAnimationFrame(() => {
        if (choices.scrollWidth <= choices.clientWidth) return;
        const strip = choices.getBoundingClientRect();
        const item = button.getBoundingClientRect();
        choices.scrollBy({
          left: item.x + item.width / 2 - strip.x - strip.width / 2,
          behavior: motion.matches && index >= 0 && index < count ? "smooth" : "instant"
        });
      });
    }
    const map = photos.querySelector(".city-locator");
    slides.forEach(({ card, button }, i) => {
      photos.insertBefore(card, map);
      choices.append(button);
      card.querySelector("[data-order]").textContent = String(i + 1).padStart(2, "0");
      card.querySelector(".city-card__progress span").style.setProperty("--part", (i + 1) / count);
      button.addEventListener("click", () => show(i, true));
      button.addEventListener("keydown", e => {
        const index = arrowIndex(e, i, count);
        if (index === null) return;
        e.preventDefault();
        show(index, true);
        slides[index].button.focus({ preventScroll: true });
      });
    });
    gallery.querySelector("[data-prev]").addEventListener("click", () => show(active - 1, true));
    gallery.querySelector("[data-next]").addEventListener("click", () => show(active + 1, true));
    swipe(photos, delta => show(active + delta, true));
    gallery.querySelector(".city-gallery__controls").hidden = false;
    gallery.classList.add("is-ready");
    track.style.setProperty("--changes", count - 1);
    track.classList.add("is-ready");
    show(0);

    return {
      read() {
        if (!motion.matches) return null;
        return { bounds: track.getBoundingClientRect(), frame: gallery.getBoundingClientRect() };
      },
      update(rects) {
        if (!rects) return;
        const { bounds, frame } = rects;
        const span = bounds.height - frame.height;
        if (span > 1) {
          const progress = clamp((frame.top - bounds.top) / span);
          const step = Math.min(count - 1, Math.floor(progress * count));
          if (step !== position) {
            show(active + step - position);
            position = step;
          }
        }
      }
    };
  }

  document.querySelectorAll("[data-sample]").forEach(sample => {
    const clip = sample.querySelector("audio");
    const button = sample.querySelector("button");
    const status = sample.querySelector("[role=status]");
    function update() {
      const playing = !clip.paused && !clip.ended;
      button.classList.toggle("is-playing", playing);
      button.setAttribute("aria-label", playing ? button.dataset.stop : button.dataset.play);
    }
    clip.controls = false;
    button.hidden = false;
    clip.addEventListener("play", update);
    clip.addEventListener("pause", update);
    button.addEventListener("click", async () => {
      status.textContent = "";
      if (!clip.paused) { clip.pause(); return; }
      clip.currentTime = 0;
      try { await clip.play(); }
      catch (error) {
        if (error.name !== "AbortError") status.textContent = status.dataset.error;
        update();
      }
    });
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

  // Native disclosure without JS. Keep it open until the sheet has slid away.
  const menu = document.querySelector(".nav__menu");
  if (menu) {
    const toggle = menu.querySelector("summary");
    const panel = menu.querySelector(".nav__panel");
    let animation;
    const expanded = () => menu.open && !menu.classList.contains("is-closing");
    function setMenu(open, animate = true) {
      panel.inert = !open;
      if (!animate || !motion.matches || !panel.animate) {
        animation?.cancel();
        animation = null;
        menu.open = open;
        menu.classList.remove("is-closing");
        return;
      }
      if (open === expanded()) return;
      menu.classList.toggle("is-closing", !open);
      if (animation) {
        animation.reverse();
        return;
      }
      menu.open = true;
      animation = panel.animate([
        { clipPath: "inset(18px 0 100% 0)", transform: "translateY(-18px)" },
        { clipPath: "inset(0 0 0 0)", transform: "translateY(0)" }
      ], {
        duration: open ? 320 : 220,
        easing: open ? "cubic-bezier(.2,.8,.2,1)" : "ease-out",
        direction: open ? "normal" : "reverse"
      });
      animation.onfinish = () => {
        animation = null;
        menu.open = expanded();
        menu.classList.remove("is-closing");
      };
    }
    toggle.addEventListener("click", e => {
      e.preventDefault();
      setMenu(!expanded());
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && menu.open) { setMenu(false); toggle.focus(); }
    });
    function dismiss(e) {
      if (menu.open && !menu.contains(e.target)) setMenu(false);
    }
    document.addEventListener("click", dismiss);
    document.addEventListener("focusin", dismiss);
    panel.addEventListener("click", e => { if (e.target.closest("a")) setMenu(false, false); });
    addEventListener("pageshow", () => setMenu(false, false));
    matchMedia("(min-width: 1024px)").addEventListener("change", () => setMenu(false, false));
  }

  // Fair price categories.
  document.querySelectorAll("[data-price-widget]").forEach((box) => {
    const tabs = [...box.querySelectorAll("[data-price-tab]")];
    const panels = [...box.querySelectorAll("[data-price-panel]")];
    if (!tabs.length || !panels.length) return;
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
        const index = arrowIndex(e, i, tabs.length);
        if (index === null) return;
        e.preventDefault();
        show(index, true);
      });
    });
    show(0);
  });

  // Smooth height animation for all FAQ accordions across Homepage, Pro, Support, Guides & Metro tool.
  if (!reduce) {
    document.querySelectorAll(".apple-faq details, .faq details").forEach((det) => {
      const sum = det.querySelector("summary");
      if (!sum || !det.animate) return;
      let anim = null;
      sum.addEventListener("click", (e) => {
        if (!motion.matches) return;
        e.preventDefault();
        // Reverse from the current height when someone taps mid-transition.
        const closing = det.open && !det.classList.contains("is-closing");
        const startH = det.getBoundingClientRect().height;
        anim?.cancel();
        det.classList.toggle("is-closing", closing);
        det.open = true;
        const endH = closing ? sum.offsetHeight : det.offsetHeight;
        anim = det.animate([{ height: `${startH}px` }, { height: `${endH}px` }], {
          duration: closing ? 260 : 300, easing: "cubic-bezier(.16, 1, .3, 1)"
        });
        anim.onfinish = () => {
          det.open = !closing;
          det.classList.remove("is-closing");
          anim = null;
        };
      });
    });
  }

  // Print card, compact screenshot mode & copy text helpers (Emergency bilingual card & utilities).
  document.querySelectorAll("[data-print-card]").forEach((btn) => {
    btn.addEventListener("click", () => window.print());
  });
  document.querySelectorAll("[data-compact-card]").forEach((btn) => {
    const card = btn.closest(".emergency-card");
    if (!card) return;
    const labelSpan = btn.querySelector("span");
    const enterLabel = btn.dataset.enterLabel || labelSpan?.textContent || "";
    const exitLabel = btn.dataset.exitLabel || enterLabel;
    const toggle = (force) => {
      const on = typeof force === "boolean" ? force : !card.classList.contains("emergency-card--compact");
      card.classList.toggle("emergency-card--compact", on);
      btn.setAttribute("aria-pressed", String(on));
      if (labelSpan) labelSpan.textContent = on ? exitLabel : enterLabel;
    };
    btn.addEventListener("click", () => toggle());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && card.classList.contains("emergency-card--compact")) toggle(false);
    });
  });

  // Offline 1080x1350 PNG emergency wallet card download (Canvas, zero network requests).
  document.querySelectorAll("[data-download-emergency-png]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dataEl = document.getElementById("emergency-card-data");
      if (!dataEl) return;
      let data;
      try { data = JSON.parse(dataEl.textContent); } catch { return; }
      const W = 1080, H = 1350;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const isRtl = data.lang === "ar";
      const sans = isRtl
        ? '"IBM Plex Sans Arabic", "Helvetica Neue", Arial, sans-serif'
        : '"Rubik", "Helvetica Neue", Arial, sans-serif';
      const roundRect = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      };
      // Background
      ctx.fillStyle = "#F5F5F7";
      ctx.fillRect(0, 0, W, H);
      // Header bar
      ctx.fillStyle = "#090B0F";
      ctx.fillRect(0, 0, W, 224);
      ctx.fillStyle = "#F25C00";
      ctx.fillRect(0, 216, W, 8);
      ctx.direction = isRtl ? "rtl" : "ltr";
      ctx.textAlign = isRtl ? "right" : "left";
      const hx = isRtl ? W - 64 : 64;
      ctx.fillStyle = "#F25C00";
      ctx.font = `700 26px ${sans}`;
      ctx.fillText("InEgypt", hx, 74);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 48px ${sans}`;
      ctx.fillText(data.title || "Egypt Emergency Numbers", hx, 138);
      ctx.fillStyle = "#D1D5DB";
      ctx.font = `400 24px ${sans}`;
      ctx.fillText(data.subtitle || "", hx, 184);

      // 2x3 primary contact tiles
      const padX = 64, gap = 24, colW = (W - padX * 2 - gap) / 2, tileH = 228, startY = 276;
      (data.primary || []).slice(0, 6).forEach((c, i) => {
        const col = i % 2, row = Math.floor(i / 2);
        const x = isRtl ? W - padX - colW - col * (colW + gap) : padX + col * (colW + gap);
        const y = startY + row * (tileH + gap);
        roundRect(x, y, colW, tileH, 22);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#E5E7EB";
        ctx.stroke();
        // Accent stripe
        ctx.fillStyle = c.visitor ? "#2E4A78" : "#B42318";
        roundRect(isRtl ? x + colW - 10 : x, y + 18, 10, tileH - 36, 5);
        ctx.fill();
        const tx = isRtl ? x + colW - 32 : x + 32;
        ctx.direction = isRtl ? "rtl" : "ltr";
        ctx.textAlign = isRtl ? "right" : "left";
        ctx.fillStyle = "#111318";
        ctx.font = `700 27px ${sans}`;
        ctx.fillText(c.title || "", tx, y + 58, colW - 56);
        if (c.arTitle) {
          ctx.fillStyle = "#525866";
          ctx.font = `500 22px "IBM Plex Sans Arabic", "Helvetica Neue", Arial, sans-serif`;
          ctx.fillText(c.arTitle, tx, y + 96, colW - 56);
        }
        ctx.direction = "ltr";
        ctx.textAlign = isRtl ? "right" : "left";
        ctx.fillStyle = c.visitor ? "#2E4A78" : "#B42318";
        ctx.font = `700 66px "Rubik", "Helvetica Neue", Arial, sans-serif`;
        ctx.fillText(String(c.number || ""), tx, y + 184);
      });

      // Secondary numbers row
      const secY = startY + 3 * (tileH + gap) + 12;
      const sec = (data.secondary || []).slice(0, 4);
      if (sec.length) {
        roundRect(padX, secY, W - padX * 2, 186, 22);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#E5E7EB";
        ctx.stroke();
        const sw = (W - padX * 2 - 48) / sec.length;
        sec.forEach((c, i) => {
          const cx = isRtl ? W - padX - 24 - sw * (i + 0.5) : padX + 24 + sw * (i + 0.5);
          ctx.textAlign = "center";
          ctx.direction = "ltr";
          ctx.fillStyle = "#111318";
          ctx.font = `700 40px "Rubik", "Helvetica Neue", Arial, sans-serif`;
          ctx.fillText(String(c.number || ""), cx, secY + 86);
          ctx.direction = isRtl ? "rtl" : "ltr";
          ctx.fillStyle = "#525866";
          ctx.font = `500 18px ${sans}`;
          ctx.fillText(String(c.title || ""), cx, secY + 132, sw - 14);
        });
      }

      // Footer
      ctx.direction = "ltr";
      ctx.textAlign = "center";
      ctx.fillStyle = "#525866";
      ctx.font = `500 22px "Rubik", "Helvetica Neue", Arial, sans-serif`;
      ctx.fillText(data.url || "https://inegypt.app/guides/egypt-emergency-numbers/", W / 2, H - 56);

      const link = document.createElement("a");
      link.download = `inegypt-emergency-numbers-${data.lang || "en"}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    });
  });

  // Guides hub live search (works across EN, AR & RU, normalizing ё/е and Arabic diacritics).
  const hubSearchWrap = document.querySelector("[data-hub-search]");
  const hubSearchInput = document.getElementById("hub-search-input");
  const hubSearchStatus = document.querySelector("[data-hub-search-status]");
  const hubSearchResults = document.querySelector("[data-hub-search-results]");
  if (hubSearchWrap && hubSearchInput) {
    hubSearchWrap.hidden = false;
    const norm = (s) => String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[-–—]/g, " ").normalize("NFD").replace(/[\p{M}]/gu, "").trim();
    const docLang = (document.documentElement.lang || "en").slice(0, 2);
    const kindTool = docLang === "ar" ? "أداة" : (docLang === "ru" ? "Инструмент" : "Tool");
    const kindGuide = docLang === "ar" ? "دليل" : (docLang === "ru" ? "Гид" : "Guide");
    const hubJumps = document.querySelector(".hub-jumps");
    const cards = [...document.querySelectorAll(".tool-card, .guide-card")].map((el) => {
      const h3 = el.querySelector("h3");
      const p = el.querySelector("p");
      const a = el.matches("a[href]") ? el : el.querySelector("a[href]");
      return {
        el,
        isTool: el.classList.contains("tool-card"),
        title: (h3?.textContent || "").trim(),
        desc: (p?.textContent || "").trim(),
        href: a?.getAttribute("href") || "",
        langAttr: h3?.getAttribute("lang") || "",
        text: norm(el.textContent + " " + (el.dataset.searchTerms || "")),
      };
    });
    const sections = [...document.querySelectorAll(".hub-section")];
    const applyFilter = () => {
      const q = norm(hubSearchInput.value);
      const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
      const matches = [];
      let shown = 0;
      for (const item of cards) {
        const match = !tokens.length || tokens.every((tok) => item.text.includes(tok));
        item.el.hidden = !match;
        if (match) {
          shown++;
          if (tokens.length && item.href) matches.push(item);
        }
      }
      for (const sec of sections) {
        const hasVisible = [...sec.querySelectorAll(".tool-card, .guide-card")].some((c) => !c.hidden);
        sec.hidden = !!q && !hasVisible;
      }
      if (hubJumps) hubJumps.hidden = !!q;
      if (hubSearchResults) {
        if (!tokens.length || !matches.length) {
          hubSearchResults.replaceChildren();
          hubSearchResults.hidden = true;
        } else {
          const items = matches.slice(0, 8).map((item) => {
            const link = document.createElement("a");
            link.className = "hub-result";
            link.href = item.href;
            if (item.langAttr) {
              link.setAttribute("lang", item.langAttr);
              link.setAttribute("dir", "ltr");
            }
            const top = document.createElement("div");
            top.className = "hub-result__top";
            const titleEl = document.createElement("span");
            titleEl.className = "hub-result__title";
            titleEl.textContent = item.title;
            const kindEl = document.createElement("span");
            kindEl.className = "hub-result__kind";
            kindEl.textContent = item.isTool ? kindTool : kindGuide;
            top.append(titleEl, kindEl);
            link.append(top);
            if (item.desc) {
              const descEl = document.createElement("p");
              descEl.className = "hub-result__desc";
              descEl.textContent = item.desc;
              link.append(descEl);
            }
            return link;
          });
          hubSearchResults.replaceChildren(...items);
          hubSearchResults.hidden = false;
        }
      }
      if (hubSearchStatus) {
        if (!q) {
          hubSearchStatus.hidden = true;
          hubSearchStatus.textContent = "";
        } else {
          hubSearchStatus.hidden = false;
          hubSearchStatus.textContent = shown
            ? (docLang === "ar" ? `النتائج المطابقة: ${shown}` : (docLang === "ru" ? `Найдено: ${shown}` : `${shown} matching result${shown === 1 ? "" : "s"}`))
            : (docLang === "ar" ? "لا توجد نتائج مطابقة. جرّب كلمة أخرى." : (docLang === "ru" ? "Ничего не найдено. Попробуйте другое слово." : "No matching guides or tools. Try another keyword."));
        }
      }
    };
    hubSearchInput.addEventListener("input", applyFilter);
    hubJumps?.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => {
        if (hubSearchInput.value) {
          hubSearchInput.value = "";
          applyFilter();
        }
      });
    });
    hubSearchInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && hubSearchInput.value) {
        hubSearchInput.value = "";
        applyFilter();
      }
    });
  }
  document.querySelectorAll("[data-copy-text]").forEach((btn) => {
    const status = btn.closest("[data-copy-group]")?.querySelector("[data-copy-status]");
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copyText);
        if (status) {
          status.textContent = btn.dataset.copied || "";
          setTimeout(() => { status.textContent = ""; }, 2600);
        }
      } catch { /* clipboard unavailable */ }
    });
  });

  // 3-language switcher dropdown + smart zero-cookie suggestion bar (never redirects bots or overrides manual picks).
  const langMenu = document.querySelector(".nav__lang-menu");
  if (langMenu) {
    document.addEventListener("click", (e) => { if (langMenu.open && !langMenu.contains(e.target)) langMenu.open = false; });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && langMenu.open) { langMenu.open = false; langMenu.querySelector("summary")?.focus(); }
    });
  }
  document.querySelectorAll("[data-lang-choice]").forEach((a) => {
    a.addEventListener("click", () => {
      try { sessionStorage.setItem("inegypt_lang_choice", a.dataset.langChoice); } catch { /* storage blocked */ }
      if (!a.dataset.langFallback && location.hash && !a.getAttribute("href").includes("#")) {
        a.setAttribute("href", a.getAttribute("href") + location.hash);
      }
    });
  });
  try {
    const blocked = sessionStorage.getItem("inegypt_lang_choice") || sessionStorage.getItem("inegypt_lang_dismissed");
    const mainEl = document.querySelector("main");
    if (!navigator.webdriver && !blocked && mainEl) {
      const current = (document.documentElement.lang || "en").slice(0, 2).toLowerCase();
      const prefs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""])
        .map((l) => String(l).slice(0, 2).toLowerCase());
      const target = prefs.find((l) => l === "en" || l === "ar" || l === "ru");
      const alt = target && target !== current
        ? document.querySelector(`head link[rel="alternate"][hreflang="${target}"]`) : null;
      if (alt) {
        const COPY = {
          en: { dir: "ltr", msg: "This page is available in English.", cta: "View in English", close: "Dismiss" },
          ar: { dir: "rtl", msg: "هذه الصفحة متوفرة باللغة العربية.", cta: "افتح النسخة العربية", close: "إغلاق" },
          ru: { dir: "ltr", msg: "Эта страница доступна на русском языке.", cta: "Открыть на русском", close: "Закрыть" },
        }[target];
        const bar = document.createElement("aside");
        bar.className = "lang-bar";
        bar.setAttribute("role", "region");
        bar.setAttribute("lang", target);
        bar.setAttribute("dir", COPY.dir);
        bar.setAttribute("aria-label", COPY.cta);
        const inner = document.createElement("div");
        inner.className = "lang-bar__inner";
        const msg = document.createElement("span");
        msg.textContent = COPY.msg;
        const link = document.createElement("a");
        link.className = "lang-bar__switch";
        link.href = alt.getAttribute("href");
        link.setAttribute("hreflang", target);
        link.textContent = COPY.cta;
        link.addEventListener("click", () => {
          try { sessionStorage.setItem("inegypt_lang_choice", target); } catch { /* storage blocked */ }
          if (location.hash && !link.getAttribute("href").includes("#")) {
            link.setAttribute("href", link.getAttribute("href") + location.hash);
          }
        });
        const close = document.createElement("button");
        close.type = "button";
        close.className = "lang-bar__close";
        close.setAttribute("aria-label", COPY.close);
        close.textContent = "×";
        close.addEventListener("click", () => {
          try { sessionStorage.setItem("inegypt_lang_dismissed", "1"); } catch { /* storage blocked */ }
          bar.remove();
        });
        inner.append(msg, link, close);
        bar.append(inner);
        mainEl.prepend(bar);
      }
    }
  } catch { /* sessionStorage unavailable */ }

  // Download page: preserve a ?ct=<campaign> query param onto App Store install links.
  const dlPage = document.querySelector("[data-download-page]");
  const dlCt = dlPage ? (new URLSearchParams(location.search).get("ct") || "") : "";
  if (dlPage && dlCt && /^[a-zA-Z0-9_-]{2,40}$/.test(dlCt)) {
    dlPage.querySelectorAll('a[data-app-link]').forEach((a) => {
      const u = new URL(a.href);
      u.searchParams.set("ct", dlCt);
      a.href = u.href;
    });
  }
})();
