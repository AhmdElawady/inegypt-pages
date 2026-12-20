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
    const steps = [...planner.querySelectorAll("[data-step]")];
    const screens = [...planner.querySelectorAll("[data-screen]")];
    const wide = matchMedia("(min-width: 901px)");
    const anchor = track.querySelector(".trip-anchor");
    const routeTrack = document.querySelector(".routes-track");
    const routeRow = routeTrack.querySelector(".routes-showcase");
    const routes = [...document.querySelectorAll("[data-route-line]")].map(line => ({
      line,
      city: line.classList.contains("route-line--city"),
      result: line.parentElement.querySelector("[data-transit-result]"),
      stop: 0
    }));
    const updateGallery = prepareGallery(document.querySelector("[data-cities]"));
    let active = -1, scrollIndex = -1, pinned = false;
    let flight, light, pending = false;

    function select(index, schedule = false) {
      if (index === 0) planner.classList.toggle("is-schedule", schedule);
      if (index === active) return;
      active = index;
      stage.dataset.stageTone = steps[index].dataset.tone;
      steps.forEach((step, i) => {
        const on = i === index;
        const button = step.querySelector("button");
        step.classList.toggle("is-active", on);
        step.querySelector(".showcase-step__drawer").inert = !on;
        button.setAttribute("aria-selected", String(on));
        button.tabIndex = on ? 0 : -1;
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
    steps.forEach((step, i) => {
      const button = step.querySelector("button");
      button.addEventListener("click", () => choose(i));
      button.addEventListener("keydown", e => {
        const index = arrowIndex(e, i, steps.length, wide.matches);
        if (index === null) return;
        e.preventDefault();
        choose(index);
        steps[index].querySelector("button").focus({ preventScroll: true });
      });
    });
    swipe(stage, delta => choose((active + delta + steps.length) % steps.length));
    function followHash() {
      if (anchor && location.hash === "#" + anchor.id) {
        select(steps.findIndex(step => step.dataset.step === anchor.dataset.target));
      } else if (location.hash === "#trip" || active === -1) select(0);
    }
    followHash();
    addEventListener("hashchange", followHash);

    // Keep the accordion frame stable as descriptions of different lengths open.
    // On mobile the heading scrolls away first. Size the phone around the
    // tallest caption so neither Safari's toolbar nor a step change moves the tabs.
    function measure() {
      const linked = motion.matches && wide.matches && innerHeight >= 640;
      hero.classList.toggle("is-linked", linked);
      tabs.setAttribute("aria-orientation", wide.matches ? "vertical" : "horizontal");
      if (wide.matches) {
        const heights = steps.map(step => step.querySelector(".showcase-step__copy").offsetHeight);
        tabs.style.setProperty("--drawer-size", Math.max(...heights) + "px");
      } else {
        planner.style.setProperty("--tabs-height", tabs.offsetHeight + "px");
      }
      const frame = planner.getBoundingClientRect();
      const offset = wide.matches ? 0 : stage.getBoundingClientRect().top - frame.top;
      pinned = motion.matches && frame.height - offset + 80 <= innerHeight;
      track.style.setProperty("--stage-offset", offset + "px");
      track.style.setProperty("--frame-height", frame.height + "px");
      track.classList.toggle("is-pinned", pinned);
      if (linked) {
        // Keep the same viewport position through the handoff. The browser
        // handles scrolling the phone, including frames between JS callbacks.
        const origin = trio.getBoundingClientRect().top;
        const target = viewport.getBoundingClientRect();
        const rest = track.getBoundingClientRect().top + target.top - frame.top;
        const top = pinned
          ? parseFloat(getComputedStyle(planner).top) + target.top - frame.top
          : Math.max(104, (innerHeight + 56 - target.height) / 2);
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
      // When both phones fit, hold the row briefly while the train finishes.
      // Stacked cards already have a full screen between their arrivals.
      const row = routeRow.getBoundingClientRect();
      const hold = motion.matches && innerWidth > 820 && innerHeight >= 620
        ? Math.min(340, innerHeight * .36) : 0;
      const rowTop = innerHeight - row.height - 16;
      routeTrack.classList.toggle("is-held", hold > 0);
      routeTrack.style.blockSize = hold ? (row.height + hold) + "px" : "";
      routeTrack.style.setProperty("--route-top", rowTop + "px");
      for (const route of routes) {
        const top = route.line.getBoundingClientRect().top;
        if (hold) {
          route.offset = top - row.top;
          route.stop = rowTop + route.offset - (route.city ? 0 : hold * .85);
        } else {
          const card = route.result.getBoundingClientRect();
          const bottom = card.top + (card.height + route.result.offsetHeight) / 2;
          const visible = innerHeight - (bottom - top) - 12;
          route.stop = Math.min(innerHeight * (route.city ? .48 : .26), visible);
        }
      }
      sync();
    }

    function sync() {
      pending = false;
      const edge = hero.getBoundingClientRect().bottom;
      const routeTop = routeTrack.classList.contains("is-held") ? routeTrack.getBoundingClientRect().top : null;
      const lineTops = routes.map(route => routeTop === null
        ? route.line.getBoundingClientRect().top : routeTop + route.offset);
      updateGallery();
      const navEdge = nav?.offsetHeight || 0;
      const onLight = edge <= navEdge && (!finale || finale.getBoundingClientRect().top > navEdge);
      if (onLight !== light) {
        light = onLight;
        nav?.classList.toggle("is-light", light);
        theme?.setAttribute("content", light ? "#FFFFFF" : "#090B0F");
      }
      if (motion.matches && (edge > -innerHeight || (flight && phone.style.opacity !== "0"))) {
        hero.style.setProperty("--hero-p", clamp(scrollY / 560));
        if (flight) {
          const arriving = scrollY < flight.start + flight.duration - 1;
          const p = arriving ? clamp((scrollY - flight.start) / flight.duration) : 1;
          hero.style.setProperty("--phone-fade", ease(p / .42));
          // Both devices show the same profile. Switch at rest, then lift the card.
          viewport.style.opacity = arriving ? 0 : 1;
          viewport.classList.toggle("is-arriving", arriving);
          phone.style.opacity = arriving ? 1 : 0;
        } else {
          const origin = trio.getBoundingClientRect().top + scrollY;
          const start = Math.max(24, origin - innerHeight * .56);
          // Let the dashboard stand alone before it reaches the bar on taller tablets.
          const end = origin - Math.max(navEdge + 16, innerHeight * .15);
          const duration = Math.max(1, Math.min(innerHeight * .4, 350, end - start));
          hero.style.setProperty("--phone-fade", ease((scrollY - start) / duration));
        }
      }
      const start = innerHeight * .90;
      routes.forEach(({ line, result, stop, city }, i) => {
        const progress = motion.matches ? clamp((start - lineTops[i]) / Math.max(1, start - stop)) : 1;
        // Let the train build speed so the two arrivals read separately.
        const travel = ease(city ? progress : progress * progress);
        line.style.setProperty("--travel", travel);
        result.classList.toggle("is-focused", travel === 1);
      });
      if (!pinned) return;
      const bounds = track.getBoundingClientRect();
      const frame = planner.getBoundingClientRect();
      const progress = (frame.top - bounds.top) / (bounds.height - frame.height);
      track.classList.toggle("in-progress", progress > 0);
      // The first two scroll positions share the Trip tab and the same phone.
      const position = Math.min(steps.length, Math.floor(clamp(progress) * (steps.length + 1)));
      // Keep a manual choice until the next scroll step. Never collapse a focused link.
      if (position === scrollIndex || tabs.querySelector(":focus-visible")) return;
      scrollIndex = position;
      if (bounds.top < innerHeight || location.hash !== "#" + anchor?.id) {
        select(Math.max(0, position - 1), position === 1);
      }
    }
    addEventListener("scroll", () => {
      if (!pending) { pending = true; requestAnimationFrame(sync); }
    }, { passive: true });
    measure();
    document.fonts.ready.then(measure);
    addEventListener("resize", measure);
    motion.addEventListener("change", measure);
    if ("ResizeObserver" in window) {
      // Defer size writes out of the observer delivery cycle in WebKit.
      const observer = new ResizeObserver(() => requestAnimationFrame(measure));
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
      const strip = choices.getBoundingClientRect();
      const item = button.getBoundingClientRect();
      if (choices.scrollWidth > choices.clientWidth) {
        choices.scrollBy({
          left: item.x + item.width / 2 - strip.x - strip.width / 2,
          behavior: motion.matches && index >= 0 && index < count ? "smooth" : "instant"
        });
      }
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

    return function updateGallery() {
      if (!motion.matches) return;
      const bounds = track.getBoundingClientRect();
      const frame = gallery.getBoundingClientRect();
      const span = bounds.height - frame.height;
      if (span > 1) {
        const progress = clamp((frame.top - bounds.top) / span);
        const step = Math.min(count - 1, Math.floor(progress * count));
        if (step !== position) {
          show(active + step - position);
          position = step;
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
