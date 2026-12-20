import { persist } from "../../persistence.js";
import { store } from "../../store.js";
import { escapeAttr, escapeHtml, haptic } from "../../utils/dom.js";
import { roundToStep } from "../../utils/numbers.js";
import { unit, weightStep } from "../../utils/format.js";
import { BARS_KG, BARS_LB, calcPlates, guessBar, PLATES_KG, PLATES_LB, platesText } from "../../workouts/plates.js";

/* ============================================================
   PAINEL DE ANILHAS (v10.10)
   Abre por cima da folha do treino (botão "Anilhas" de cada exercício de força).
   Mostra o que colocar de cada lado da barra para o peso da série atual.
   Guarda (settings.plates): anilhas disponíveis por unidade e a barra escolhida por exercício.
   ============================================================ */

let state = null; // { exId, name, weight, opener, onApply }

const lb = () => unit() === "lb";
const fmt = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
function cfg() {
  const s = store.data.settings;
  if (!s.plates || typeof s.plates !== "object") s.plates = {};
  if (!s.plates.bars || typeof s.plates.bars !== "object") s.plates.bars = {};
  return s.plates;
}
function availList() {
  const c = cfg();
  const all = lb() ? PLATES_LB : PLATES_KG;
  const k = lb() ? "lb" : "kg";
  const saved = Array.isArray(c[k]) ? c[k].filter((p) => all.includes(p)) : null;
  return saved && saved.length ? saved : all.slice();
}
function barFor(exId, name) {
  const v = cfg().bars[exId];
  const bars = lb() ? BARS_LB : BARS_KG;
  return bars.some((b) => b.w === v) ? v : guessBar(name, lb());
}
const plateCls = (p) => {
  // mesma cor para o "degrau" equivalente em libras
  const map = lb() ? { 45: 25, 35: 20, 25: 15, 10: 10, 5: 5, 2.5: 2 } : { 25: 25, 20: 20, 15: 15, 10: 10, 5: 5, 2.5: 2, 1.25: 1 };
  return "pl-" + (map[p] || 1);
};
const plateSize = (p) => {
  const top = lb() ? 45 : 25;
  return Math.max(0.34, Math.min(1, Math.sqrt(p / top)));
};

function root() {
  let r = document.getElementById("platesRoot");
  if (!r) {
    r = document.createElement("div");
    r.id = "platesRoot";
    document.body.appendChild(r);
  }
  return r;
}

export function openPlates({ exId, name, weight, opener, onApply }) {
  state = { exId, name, weight: Number(weight) || 0, opener, onApply };
  render();
  const first = document.getElementById("platesWeight");
  if (first)
    try {
      first.focus({ preventScroll: true });
    } catch (e) {}
}

export function closePlates() {
  const r = document.getElementById("platesRoot");
  if (r) r.innerHTML = "";
  const op = state && state.opener;
  state = null;
  if (op && op.isConnected)
    try {
      op.focus({ preventScroll: true });
    } catch (e) {}
}

function render() {
  if (!state) return;
  const r = root();
  const bars = lb() ? BARS_LB : BARS_KG;
  const bar = barFor(state.exId, state.name);
  const avail = availList();
  const all = lb() ? PLATES_LB : PLATES_KG;
  const res = calcPlates(state.weight, bar, avail);
  const u = unit();

  const visual = res.perSide
    .map((p) => {
      const sz = plateSize(p);
      return `<span class="pl-plate ${plateCls(p)}" data-h="${Math.round(sz * 100)}" title="${fmt(p)} ${u}"><b>${fmt(p)}</b></span>`;
    })
    .join("");

  let status;
  if (res.under) status = `<p class="pl-warn">O peso é menor que a ${bar ? "barra (" + fmt(bar) + " " + u + ")" : "carga mínima"}.</p>`;
  else if (res.missing > 0.001)
    status = `<p class="pl-warn">Com essas anilhas dá <b>${fmt(res.loaded)} ${u}</b> — faltam ${fmt(res.missing)} ${u}.</p>
      ${state.onApply ? `<button type="button" class="pl-apply" id="platesApply">Usar ${fmt(res.loaded)} ${u} na série</button>` : ""}`;
  else status = `<p class="pl-ok">Total montado: <b>${fmt(res.loaded)} ${u}</b></p>`;

  r.innerHTML = `<div class="pl-backdrop" id="platesBackdrop"></div>
  <section class="pl-panel" role="dialog" aria-modal="true" aria-labelledby="platesTitle">
    <div class="pl-head">
      <div class="pl-titles">
        <h2 id="platesTitle">Anilhas</h2>
        <p>${escapeHtml(state.name || "")}</p>
      </div>
      <button type="button" class="pl-x" id="platesClose" aria-label="Fechar a calculadora de anilhas">✕</button>
    </div>
    <div class="pl-weight" role="group" aria-label="Peso total">
      <button type="button" class="pl-step" data-pl-step="-1" aria-label="Diminuir o peso">−</button>
      <label class="pl-w">
        <input id="platesWeight" type="text" inputmode="decimal" value="${escapeAttr(fmt(state.weight))}" aria-label="Peso total em ${u}">
        <span>${u}</span>
      </label>
      <button type="button" class="pl-step" data-pl-step="1" aria-label="Aumentar o peso">+</button>
    </div>
    <div class="pl-bars" role="radiogroup" aria-label="Barra">
      ${bars
        .map((b) => `<button type="button" class="pl-chip" role="radio" aria-checked="${b.w === bar}" data-pl-bar="${b.w}">${escapeHtml(b.label)}</button>`)
        .join("")}
    </div>
    <div class="pl-result" aria-live="polite">
      <div class="pl-side-label">Cada lado</div>
      <div class="pl-text">${res.under ? "—" : escapeHtml(platesText(res.perSide))}</div>
      <div class="pl-bar-visual" aria-hidden="true">
        <span class="pl-collar"></span>${visual}<span class="pl-sleeve"></span>
      </div>
      ${status}
    </div>
    <details class="pl-avail">
      <summary>Anilhas disponíveis na sua academia</summary>
      <div class="pl-avail-list" role="group" aria-label="Anilhas disponíveis">
        ${all.map((p) => `<button type="button" class="pl-chip ${plateCls(p)}" aria-pressed="${avail.includes(p)}" data-pl-plate="${p}">${fmt(p)}</button>`).join("")}
      </div>
    </details>
  </section>`;

  r.querySelectorAll(".pl-plate").forEach((el) => {
    el.style.setProperty("--pl-h", el.dataset.h + "%");
  });
  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  };
  on("platesClose", closePlates);
  on("platesBackdrop", closePlates);
  on("platesApply", () => {
    haptic(10);
    if (state.onApply) state.onApply(res.loaded);
    closePlates();
  });
  r.querySelectorAll("[data-pl-step]").forEach((b) =>
    b.addEventListener("click", () => {
      haptic(6);
      state.weight = Math.max(0, roundToStep(state.weight + Number(b.dataset.plStep) * weightStep(), 0.01));
      render();
    })
  );
  r.querySelectorAll("[data-pl-bar]").forEach((b) =>
    b.addEventListener("click", () => {
      haptic(6);
      cfg().bars[state.exId] = Number(b.dataset.plBar);
      persist();
      render();
      const again = document.querySelector(`[data-pl-bar="${b.dataset.plBar}"]`);
      if (again) again.focus();
    })
  );
  r.querySelectorAll("[data-pl-plate]").forEach((b) =>
    b.addEventListener("click", () => {
      haptic(6);
      const p = Number(b.dataset.plPlate);
      const cur = availList();
      const next = cur.includes(p) ? cur.filter((x) => x !== p) : cur.concat(p);
      if (!next.length) return; // ao menos uma anilha
      cfg()[lb() ? "lb" : "kg"] = next.sort((x, y) => y - x);
      persist();
      const det = r.querySelector(".pl-avail");
      const wasOpen = det && det.open;
      render();
      const d2 = document.querySelector(".pl-avail");
      if (d2 && wasOpen) d2.open = true;
      const again = document.querySelector(`[data-pl-plate="${p}"]`);
      if (again) again.focus();
    })
  );
  const inp = document.getElementById("platesWeight");
  if (inp) {
    const apply = () => {
      const v = parseFloat(String(inp.value).replace(",", "."));
      if (Number.isFinite(v) && v >= 0 && v !== state.weight) {
        state.weight = v;
        render();
        const again = document.getElementById("platesWeight");
        if (again) {
          again.focus();
          const n = again.value.length;
          try {
            again.setSelectionRange(n, n);
          } catch (e) {}
        }
      }
    };
    inp.addEventListener("change", apply);
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        apply();
      }
    });
  }
}

/* Esc fecha e Tab fica dentro do painel (antes da folha do treino, que está por baixo) */
function onKey(ev) {
  if (!state) return;
  const panel = document.querySelector("#platesRoot .pl-panel");
  if (!panel) return;
  if (ev.key === "Escape") {
    ev.preventDefault();
    ev.stopPropagation();
    closePlates();
    return;
  }
  if (ev.key === "Tab") {
    const items = [...panel.querySelectorAll("button, input, summary")].filter((x) => !x.disabled && x.offsetParent !== null);
    if (!items.length) return;
    const a = document.activeElement;
    const first = items[0];
    const last = items[items.length - 1];
    ev.stopPropagation();
    if (!panel.contains(a)) {
      ev.preventDefault();
      first.focus();
    } else if (ev.shiftKey && a === first) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && a === last) {
      ev.preventDefault();
      first.focus();
    }
  }
}
if (typeof document !== "undefined") document.addEventListener("keydown", onKey, true);
