/* ============================================================
   MAIS DE UMA ROTINA — tela de rotinas (v10.10)
   ============================================================ */
import { ICONS } from "../../data/icons.js";
import { persist } from "../../persistence.js";
import { markSessionsDirty } from "../../storage/session-store.js";
import { store } from "../../store.js";
import { showToast } from "../../ui/toast.js";
import { escapeAttr, escapeHtml, haptic } from "../../utils/dom.js";
import {
  activeRoutine,
  createRoutine,
  deleteRoutine,
  ensureRoutines,
  renameRoutine,
  routineWorkoutCount,
  stampHistory,
  switchRoutine
} from "../../workouts/routines.js";
import { sessionsFor, snapshotExercises } from "../../workouts/sessions.js";
import { render } from "../render.js";
import { closeOverlay, renderOverlay } from "./overlay-manager.js";

export function openRoutinesSheet() {
  ensureRoutines(store.data);
  store.overlay = { type: "routines", editing: null };
  renderOverlay();
}

export function activeRoutineName() {
  return activeRoutine(store.data).name;
}

export function renderRoutinesOverlay(root) {
  const data = store.data;
  ensureRoutines(data);
  const editing = store.overlay.editing;
  const rows = data.routines
    .map((r) => {
      const active = r.id === data.activeRoutine;
      const n = routineWorkoutCount(data, r);
      const name =
        editing === r.id
          ? `<input type="text" class="rt-name-input" id="rtRename" value="${escapeAttr(r.name)}" maxlength="40" aria-label="Novo nome da rotina" data-autofocus>`
          : `<span class="rt-name">${escapeHtml(r.name)}</span>`;
      return `<div class="rt-row${active ? " active" : ""}">
        <div class="rt-main">${name}<span class="rt-sub">${n} treino${n === 1 ? "" : "s"}${active ? " · em uso" : ""}</span></div>
        ${
          editing === r.id
            ? `<button type="button" class="rt-use" data-rt-save="${escapeAttr(r.id)}">Salvar</button>`
            : `${active ? `<span class="rt-tag">Ativa</span>` : `<button type="button" class="rt-use" data-rt-use="${escapeAttr(r.id)}">Usar</button>`}
        <button type="button" class="icon-btn" data-rt-edit="${escapeAttr(r.id)}" aria-label="Renomear ${escapeAttr(r.name)}">${ICONS.pencil}</button>
        ${active ? "" : `<button type="button" class="icon-btn" data-rt-del="${escapeAttr(r.id)}" aria-label="Apagar a rotina ${escapeAttr(r.name)}">${ICONS.trash}</button>`}`
        }
      </div>`;
    })
    .join("");
  root.innerHTML = `<div class="sheet-backdrop" id="sheetBackdrop"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
    <div class="sheet-handle"></div>
    <div class="sheet-header">
      <div class="sheet-date" id="sheetTitle">Rotinas</div>
      <button class="icon-btn" id="sheetClose" aria-label="fechar">${ICONS.close}</button>
    </div>
    <p class="rt-hint">Guarde mais de uma rotina (ex.: hipertrofia, viagem, casa) e troque quando quiser. O histórico continua com os nomes da época, e o ciclo recomeça na rotina escolhida. Treinos avulsos valem para todas.</p>
    <div class="rt-list">${rows}</div>
    <div class="rt-new">
      <label class="rt-new-label" for="rtNewName">Nova rotina</label>
      <input type="text" id="rtNewName" class="rt-name-input" placeholder="Ex.: Treino em casa" maxlength="40" autocomplete="off">
      <div class="rt-new-actions">
        <button type="button" class="footer-btn" id="rtNewEmpty">${ICONS.plus} Criar vazia</button>
        <button type="button" class="footer-btn" id="rtNewCopy">Copiar a atual</button>
      </div>
    </div>
  </div>`;
  document.getElementById("sheetBackdrop").addEventListener("click", closeOverlay);
  document.getElementById("sheetClose").addEventListener("click", closeOverlay);
  const done = async (msg) => {
    renderOverlay();
    render();
    await persist();
    if (msg) showToast(msg);
  };
  root.querySelectorAll("[data-rt-use]").forEach((b) =>
    b.addEventListener("click", async () => {
      const a = store.data.activeSession;
      if (a && (a.state === "running" || a.state === "paused")) {
        showToast("Finalize o treino em andamento antes de trocar de rotina");
        return;
      }
      stampHistory(
        store.data,
        (d) => {
          const out = [];
          Object.keys(d.sessions || {}).forEach((dateKey) => sessionsFor(dateKey).forEach((sess) => out.push({ dateKey, sess })));
          return out;
        },
        (dk) => markSessionsDirty(dk),
        (letter) => snapshotExercises(letter)
      );
      if (!switchRoutine(store.data, b.dataset.rtUse)) return;
      store.treinosView = "list";
      store.treinosEditKey = null;
      haptic([10, 30, 10]);
      await done(`Rotina “${activeRoutineName()}” em uso`);
    })
  );
  root.querySelectorAll("[data-rt-edit]").forEach((b) =>
    b.addEventListener("click", () => {
      store.overlay.editing = b.dataset.rtEdit;
      renderOverlay();
    })
  );
  const saveRename = async (id) => {
    const inp = document.getElementById("rtRename");
    if (!inp || !renameRoutine(store.data, id, inp.value)) {
      showToast("Dê um nome à rotina");
      return;
    }
    store.overlay.editing = null;
    await done("Rotina renomeada");
  };
  root.querySelectorAll("[data-rt-save]").forEach((b) => b.addEventListener("click", () => saveRename(b.dataset.rtSave)));
  const ren = document.getElementById("rtRename");
  if (ren) {
    ren.addEventListener("keydown", (e) => {
      if (e.key === "Enter") saveRename(editing);
    });
    setTimeout(() => {
      try {
        ren.focus();
        ren.select();
      } catch (e) {}
    }, 30);
  }
  root.querySelectorAll("[data-rt-del]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (b.dataset.armed !== "1") {
        b.dataset.armed = "1";
        b.classList.add("armed");
        showToast("Toque de novo na lixeira para apagar a rotina");
        return;
      }
      const removed = deleteRoutine(store.data, b.dataset.rtDel);
      if (!removed) return;
      renderOverlay();
      render();
      await persist();
      showToast("Rotina apagada", {
        label: "Desfazer",
        fn: async () => {
          if (store.data.routines.some((r) => r.id === removed.id)) return;
          store.data.routines.push(removed);
          if (store.overlay && store.overlay.type === "routines") renderOverlay();
          await persist();
        }
      });
    })
  );
  const create = async (copy) => {
    const inp = document.getElementById("rtNewName");
    const r = createRoutine(store.data, inp.value || (copy ? `${activeRoutineName()} (cópia)` : "Nova rotina"), copy);
    haptic(8);
    await done(`Rotina “${r.name}” criada — toque em Usar para trocar`);
  };
  document.getElementById("rtNewEmpty").addEventListener("click", () => create(false));
  document.getElementById("rtNewCopy").addEventListener("click", () => create(true));
}
