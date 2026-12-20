import { bodySorted, newBodyId } from "../body-tracking.js";
import { BODY_MEASURES } from "../data/body-measures.js";
import { ICONS } from "../data/icons.js";
import { persist } from "../persistence.js";
import { store } from "../store.js";
import { isCollapsed, sectionHeader } from "../ui/helpers.js";
import { showToast } from "../ui/toast.js";
import { escapeAttr, escapeHtml, haptic } from "../utils/dom.js";
import { fmtW, fromDisp, toDisp, todayKey, unit } from "../utils/format.js";
import { parseNum } from "../utils/numbers.js";
import { addPhoto, deletePhoto, loadPhotosIntoStore } from "../storage/photos.js";
import { resizeImageFile } from "../utils/image.js";
import { closeOverlay, renderOverlay } from "./overlays/overlay-manager.js";
import { buildLineChart } from "./overlays/progress-overlay.js";
import { render } from "./render.js";

export function renderBodyCard() {
  if (isCollapsed("body")) return sectionHeader("body", "Corpo");
  const list = bodySorted();
  let inner;
  if (!list.length) {
    inner = `<div class="sheet-empty"><span class="sheet-empty-icon">${ICONS.user}</span>Registre seu peso e medidas para acompanhar a evolução.</div>`;
  } else {
    const withW = list.filter((e) => e.weight != null);
    let head = "";
    if (withW.length) {
      const last = withW[withW.length - 1];
      const prev = withW.length > 1 ? withW[withW.length - 2] : null;
      let delta = "";
      if (prev) {
        const dv = Math.round((toDisp(last.weight) - toDisp(prev.weight)) * 10) / 10;
        delta = `<span class="body-delta ${dv > 0 ? "up" : dv < 0 ? "down" : ""}">${dv > 0 ? "+" : ""}${String(dv).replace(".", ",")} ${unit()}</span>`;
      }
      head = `<div class="body-head"><div class="body-big">${fmtW(last.weight)} <span>${unit()}</span></div>${delta}</div>`;
    }
    const chartPts = withW.slice(-20).map((e) => ({
      date: e.date,
      weight: Math.round(toDisp(e.weight) * 10) / 10
    }));
    const chart = chartPts.length >= 2 ? `<div class="chart-wrap">${buildLineChart(chartPts, unit())}</div>` : "";
    const measures = BODY_MEASURES.map((m) => {
      const vals = list.filter((e) => e[m.key] != null);
      if (!vals.length) return "";
      const last = vals[vals.length - 1];
      const prev = vals.length > 1 ? vals[vals.length - 2] : null;
      const dv = prev ? Math.round((last[m.key] - prev[m.key]) * 10) / 10 : null;
      return `<div class="body-measure"><span>${m.label}</span><b>${String(last[m.key]).replace(".", ",")} cm</b>${dv ? `<i class="${dv > 0 ? "up" : "down"}">${dv > 0 ? "+" : ""}${String(dv).replace(".", ",")}</i>` : ""}</div>`;
    }).join("");
    const recent = list
      .slice(-5)
      .reverse()
      .map((e) => {
        const [, m, d] = e.date.split("-").map(Number);
        const bits = [];
        if (e.weight != null) bits.push(fmtW(e.weight) + " " + unit());
        BODY_MEASURES.forEach((ms) => {
          if (e[ms.key] != null) bits.push(ms.label.toLowerCase() + " " + String(e[ms.key]).replace(".", ","));
        });
        return `<div class="progress-row"><span>${d}/${m}</span><span class="grow">${escapeHtml(bits.join(" · "))}</span><button class="sds-del" data-role="delbody" data-id="${escapeAttr(e.id)}" aria-label="remover registro">${ICONS.close}</button></div>`;
      })
      .join("");
    inner = `${head}${chart}${measures ? `<div class="body-measures">${measures}</div>` : ""}<div class="progress-list mt-10">${recent}</div>`;
  }
  return (
    sectionHeader("body", "Corpo") +
    `<div class="card">
    ${inner}
    <button class="add-workout-btn mt-12" id="openBodyBtn">${ICONS.plus} Registrar peso / medidas</button>
    ${photosStripHtml()}
  </div>`
  );
}

export function openBodySheet() {
  store.overlay = {
    type: "body"
  };
  renderOverlay();
}

export function renderBodyOverlay(root) {
  const list = bodySorted();
  const lastOf = (key) => {
    const v = list.filter((e) => e[key] != null);
    return v.length ? v[v.length - 1][key] : null;
  };
  const lastW = lastOf("weight");
  root.innerHTML = `<div class="sheet-backdrop" id="sheetBackdrop"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
    <div class="sheet-handle"></div>
    <div class="sheet-header">
      <div class="sheet-date" id="sheetTitle">Peso e medidas</div>
      <button class="icon-btn" id="sheetClose" aria-label="fechar">${ICONS.close}</button>
    </div>
    <div class="body-form">
      <label class="body-field wide"><span>Data</span><input type="date" id="bodyDate" value="${todayKey()}" max="${todayKey()}"></label>
      <label class="body-field wide"><span>Peso (${unit()})</span><input type="text" inputmode="decimal" id="bodyWeight" placeholder="${lastW != null ? fmtW(lastW) : "0"}" autocomplete="off"></label>
      ${BODY_MEASURES.map((m) => `<label class="body-field"><span>${m.label} (cm)</span><input type="text" inputmode="decimal" data-measure="${m.key}" placeholder="${lastOf(m.key) != null ? String(lastOf(m.key)).replace(".", ",") : "0"}" autocomplete="off"></label>`).join("")}
    </div>
    <div class="sheet-actions"><button class="cta-btn" id="bodySave">Salvar</button></div>
  </div>`;
  document.getElementById("sheetBackdrop").addEventListener("click", closeOverlay);
  document.getElementById("sheetClose").addEventListener("click", closeOverlay);
  document.getElementById("bodySave").addEventListener("click", async () => {
    const date = document.getElementById("bodyDate").value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayKey()) {
      showToast("Data inválida");
      return;
    }
    const wv = parseNum(document.getElementById("bodyWeight").value);
    const entry = {
      weight: wv != null && wv > 0 ? fromDisp(wv) : null
    };
    root.querySelectorAll("[data-measure]").forEach((inp) => {
      const v = parseNum(inp.value);
      entry[inp.dataset.measure] = v != null && v > 0 ? v : null;
    });
    const hasAny = entry.weight != null || BODY_MEASURES.some((m) => entry[m.key] != null);
    if (!hasAny) {
      showToast("Preencha pelo menos um valor");
      return;
    }
    let existing = store.data.body.find((e) => e.date === date);
    if (existing) {
      Object.keys(entry).forEach((k) => {
        if (entry[k] != null) existing[k] = entry[k];
      });
    } else {
      store.data.body.push({
        id: newBodyId(),
        date,
        ...entry
      });
    }
    haptic([10, 30, 10]);
    closeOverlay();
    render();
    await persist();
    showToast("Registro salvo");
  });
}

/* ============================================================
   v10.10: FOTOS DE PROGRESSO — ficam só neste aparelho (IndexedDB)
   ============================================================ */
const fmtDay = (iso) => {
  const [, m, d] = String(iso).split("-").map(Number);
  return `${d}/${m}`;
};

function photosStripHtml() {
  if (store.photos === null) {
    loadPhotosIntoStore().then(() => {
      if (document.getElementById("photosStrip")) render();
    });
  }
  if (store.photos === "erro") return `<p class="ph-note">Fotos de progresso indisponíveis neste navegador.</p>`;
  const list = Array.isArray(store.photos) ? store.photos : [];
  const thumbs = list
    .slice(-4)
    .map(
      (p) =>
        `<button type="button" class="ph-thumb" data-role="openphotos" data-id="${escapeAttr(p.id)}" aria-label="Ver foto de ${fmtDay(p.date)}"><img src="${escapeAttr(p.dataUrl)}" alt="" loading="lazy"><span>${fmtDay(p.date)}</span></button>`
    )
    .join("");
  return `<div class="ph-wrap" id="photosStrip">
    <div class="ph-head"><b>Fotos de progresso</b>${list.length >= 2 ? `<button type="button" class="ph-link" data-role="openphotos">Antes e depois</button>` : ""}</div>
    <div class="ph-strip">${thumbs}<label class="ph-add" aria-label="Adicionar foto de progresso">${ICONS.plus}<span>Foto</span><input type="file" accept="image/*" id="photoInput" hidden></label></div>
    <p class="ph-note">As fotos ficam só neste aparelho: não vão para o backup nem para a nuvem.</p>
  </div>`;
}

/* chamado pelo event-handlers depois de cada render */
export function bindPhotosStrip() {
  const input = document.getElementById("photoInput");
  if (input)
    input.addEventListener("change", async () => {
      const file = input.files && input.files[0];
      input.value = "";
      if (!file) return;
      try {
        const dataUrl = await resizeImageFile(file, 1080);
        const rec = await addPhoto(todayKey(), dataUrl);
        if (!Array.isArray(store.photos)) store.photos = [];
        store.photos.push(rec);
        haptic([10, 30, 10]);
        render();
        showToast("Foto salva neste aparelho");
      } catch (e) {
        showToast("Não deu para salvar a foto");
      }
    });
  document.querySelectorAll('[data-role="openphotos"]').forEach((b) =>
    b.addEventListener("click", () => {
      haptic(6);
      openPhotosSheet(b.dataset.id || null);
    })
  );
}

export function openPhotosSheet(focusId) {
  const list = Array.isArray(store.photos) ? store.photos : [];
  const first = list[0];
  const last = list[list.length - 1];
  store.overlay = { type: "photos", a: first ? first.id : null, b: focusId || (last ? last.id : null) };
  renderOverlay();
}

export function renderPhotosOverlay(root) {
  const list = Array.isArray(store.photos) ? store.photos : [];
  const byId = (id) => list.find((p) => p.id === id);
  const a = byId(store.overlay.a);
  const b = byId(store.overlay.b);
  const fig = (p, label) =>
    p
      ? `<figure class="ph-fig"><img src="${escapeAttr(p.dataUrl)}" alt="Foto de ${fmtDay(p.date)}"><figcaption>${label} · ${fmtDay(p.date)}</figcaption></figure>`
      : `<figure class="ph-fig empty"><figcaption>${label}</figcaption></figure>`;
  const days = a && b ? Math.round((new Date(b.date) - new Date(a.date)) / 86400000) : 0;
  root.innerHTML = `<div class="sheet-backdrop" id="sheetBackdrop"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
    <div class="sheet-handle"></div>
    <div class="sheet-header">
      <div class="sheet-date" id="sheetTitle">Fotos de progresso</div>
      <button class="icon-btn" id="sheetClose" aria-label="fechar">${ICONS.close}</button>
    </div>
    ${list.length >= 2 && a && b && a.id !== b.id ? `<div class="ph-compare">${fig(a, "Antes")}${fig(b, "Depois")}</div><p class="ph-days">${days > 0 ? `${days} dia${days === 1 ? "" : "s"} entre as fotos` : "mesmo dia"}</p>` : b ? `<div class="ph-compare one">${fig(b, "Foto")}</div>` : ""}
    <p class="ph-note">Toque numa foto abaixo para colocá-la em “Antes” ou “Depois”.</p>
    <div class="ph-grid">${list
      .slice()
      .reverse()
      .map(
        (p) => `<div class="ph-cell${p.id === store.overlay.a || p.id === store.overlay.b ? " sel" : ""}">
        <img src="${escapeAttr(p.dataUrl)}" alt="Foto de ${fmtDay(p.date)}" loading="lazy">
        <span class="ph-cell-date">${fmtDay(p.date)}</span>
        <div class="ph-cell-actions">
          <button type="button" class="ph-mini" data-ph-set="a" data-id="${escapeAttr(p.id)}">Antes</button>
          <button type="button" class="ph-mini" data-ph-set="b" data-id="${escapeAttr(p.id)}">Depois</button>
          <button type="button" class="ph-del" data-ph-del="${escapeAttr(p.id)}" aria-label="Apagar foto de ${fmtDay(p.date)}">${ICONS.trash}</button>
        </div>
      </div>`
      )
      .join("")}</div>
  </div>`;
  document.getElementById("sheetBackdrop").addEventListener("click", closeOverlay);
  document.getElementById("sheetClose").addEventListener("click", closeOverlay);
  root.querySelectorAll("[data-ph-set]").forEach((btn) =>
    btn.addEventListener("click", () => {
      store.overlay[btn.dataset.phSet] = btn.dataset.id;
      renderOverlay();
    })
  );
  root.querySelectorAll("[data-ph-del]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const id = btn.dataset.phDel;
      if (btn.dataset.armed !== "1") {
        btn.dataset.armed = "1";
        btn.classList.add("armed");
        btn.setAttribute("aria-label", "Toque de novo para apagar");
        showToast("Toque de novo na lixeira para apagar");
        return;
      }
      try {
        await deletePhoto(id);
      } catch (e) {
        showToast("Não deu para apagar");
        return;
      }
      store.photos = list.filter((p) => p.id !== id);
      const rest = store.photos;
      if (store.overlay.a === id) store.overlay.a = rest[0] ? rest[0].id : null;
      if (store.overlay.b === id) store.overlay.b = rest.length ? rest[rest.length - 1].id : null;
      if (!rest.length) closeOverlay();
      else renderOverlay();
      render();
      showToast("Foto apagada");
    })
  );
}
