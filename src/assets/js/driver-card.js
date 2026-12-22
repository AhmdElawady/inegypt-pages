// Interactive Bilingual Cairo Airport Driver Card (~1.5 KB page-scoped module).
// Works without external requests; no-JS users still see the default Downtown Cairo card and district list.

function enhance(root) {
  const dataEl = document.getElementById("driver-card-data");
  if (!dataEl || !root) return;
  const { areas, methods } = JSON.parse(dataEl.textContent);
  const arEl = root.querySelector("[data-driver-ar]");
  const enEl = root.querySelector("[data-driver-en]");
  const ruleArEl = root.querySelector("[data-driver-rule-ar]");
  const ruleEnEl = root.querySelector("[data-driver-rule-en]");
  const copyBtn = root.querySelector("[data-copy-text]");
  const areaBtns = [...root.querySelectorAll("[data-driver-area]")];
  const methodBtns = [...root.querySelectorAll("[data-driver-method]")];
  const staticList = root.querySelector("[data-driver-static-list]");

  const STORE_KEY = "inegypt_driver_card";
  const areaIds = new Set(areas.map((a) => a.id));
  const methodIds = new Set(methods.map((m) => m.id));
  let areaId = areas[0]?.id;
  let methodId = methods[0]?.id;
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object") {
      if (areaIds.has(saved.areaId)) areaId = saved.areaId;
      if (methodIds.has(saved.methodId)) methodId = saved.methodId;
    }
  } catch { /* sessionStorage unavailable */ }

  const save = () => {
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify({ areaId, methodId })); } catch { /* ignore */ }
  };

  function render() {
    const area = areas.find((a) => a.id === areaId) || areas[0];
    const method = methods.find((m) => m.id === methodId) || methods[0];
    areaId = area.id;
    methodId = method.id;
    areaBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.driverArea === area.id)));
    methodBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.driverMethod === method.id)));
    arEl.textContent = area.driverAr;
    enEl.textContent = area.driverEn;
    ruleArEl.textContent = method.ruleAr;
    ruleEnEl.textContent = method.ruleEn;
    if (copyBtn) {
      copyBtn.dataset.copyText = `${area.driverAr}\n${method.ruleAr}\n\n${area.driverEn}\n${method.ruleEn}`;
    }
  }

  areaBtns.forEach((b) => b.addEventListener("click", () => { areaId = b.dataset.driverArea; save(); render(); }));
  methodBtns.forEach((b) => b.addEventListener("click", () => { methodId = b.dataset.driverMethod; save(); render(); }));
  if (staticList) staticList.hidden = true;
  root.querySelector("[data-driver-controls]")?.removeAttribute("hidden");
  render();
}

if (typeof document !== "undefined") enhance(document.getElementById("driver-card"));
