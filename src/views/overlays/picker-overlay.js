import { newExId } from "../../counters.js";
import { EXERCISE_LIBRARY } from "../../data/exercise-library.js";
import { ICONS } from "../../data/icons.js";
import { exThumbHtml } from "../../exercises/exercise-visuals.js";
import {
  customGroupFor,
  groupOptionsHtml,
  getAllExerciseNames,
  getCustomExerciseNames,
  getLibraryNameSet,
  isCardioName,
  isSelectableGroup
} from "../../exercises/exercises.js";
import { persist } from "../../persistence.js";
import { store } from "../../store.js";
import { colorFor, toneVars } from "../../ui/helpers.js";
import { showToast } from "../../ui/toast.js";
import { escapeAttr, escapeHtml, haptic } from "../../utils/dom.js";
import { startActiveSession } from "../../workouts/active-session.js";
import { badgeText, extraKeys, newExtraKey, nextWorkoutLetter, workoutLabel } from "../../workouts/workouts.js";
import { openDaySheet } from "../calendar.js";
import { render } from "../render.js";
import { closeOverlay, openExercisePicker } from "./overlay-manager.js";

export function renderPickerOverlay(root) {
  const { dateKey } = store.overlay;
  const recommended = nextWorkoutLetter();
  root.innerHTML = `<div class="sheet-backdrop" id="sheetBackdrop"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
    <div class="sheet-handle"></div>
    <div class="sheet-header">
      <div class="sheet-date" id="sheetTitle">Escolher treino</div>
      <button class="icon-btn" id="sheetClose" aria-label="fechar">${ICONS.close}</button>
    </div>
    <div class="sheet-picker">
      ${store.data.order
        .map((k) => {
          const wk = store.data.workouts[k];
          const isRest = wk?.isRest;
          return `<button class="sheet-picker-item" data-role="pickletter" data-letter="${escapeAttr(k)}">
          <div class="spi-chip" style="${toneVars(colorFor(k, store.data.order))}">${isRest ? ICONS.moonSmall : k}</div>
          <div class="spi-name">${escapeHtml(wk?.name || workoutLabel(k))}</div>
          ${!isRest && k === recommended ? `<span class="spi-tag">Recomendado</span>` : ""}
        </button>`;
        })
        .join("")}
      ${
        extraKeys().length
          ? `<div class="spi-group" role="presentation">Avulsos · fora do ciclo</div>` +
            extraKeys()
              .map((k) => {
                const wk = store.data.workouts[k];
                const n = (wk.exercises || []).length;
                return `<button class="sheet-picker-item" data-role="pickletter" data-letter="${escapeAttr(k)}">
          <div class="spi-chip" style="${toneVars(colorFor(k, store.data.order))}">${escapeHtml(badgeText(k))}</div>
          <div class="spi-name">${escapeHtml(wk.name || workoutLabel(k))}<span class="spi-sub">${n} exercício${n === 1 ? "" : "s"}</span></div>
        </button>`;
              })
              .join("")
          : ""
      }
      <button class="sheet-picker-item spi-quick" data-role="pickquick">
        <div class="spi-chip spi-chip-quick">${ICONS.plus}</div>
        <div class="spi-name">Treino rápido em branco<span class="spi-sub">Escolha os exercícios agora; ele fica salvo nos avulsos</span></div>
      </button>
    </div>
  </div>`;
  document.getElementById("sheetBackdrop").addEventListener("click", closeOverlay);
  document.getElementById("sheetClose").addEventListener("click", closeOverlay);
  const quick = document.querySelector('[data-role="pickquick"]');
  if (quick)
    quick.addEventListener("click", () => {
      haptic(6);
      openExercisePicker({ mode: "quick", dateKey });
    });
  document.querySelectorAll('[data-role="pickletter"]').forEach((b) => {
    b.addEventListener("click", () => {
      haptic(6);
      const letter = b.dataset.letter;
      store.overlay = null;
      startActiveSession(letter);
      openDaySheet(dateKey, {
        mode: "new",
        letter
      });
    });
  });
}

export function renderExercisePickerOverlay(root) {
  const { mode } = store.overlay;
  root.innerHTML = `<div class="sheet-backdrop" id="sheetBackdrop"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
    <div class="sheet-handle"></div>
    <div class="sheet-header">
      <div class="sheet-date" id="sheetTitle">${mode === "rename" ? "Escolher exercício" : mode === "quick" ? "Treino rápido" : "Adicionar exercícios"}</div>
      <button class="icon-btn" id="sheetClose" aria-label="fechar">${ICONS.close}</button>
    </div>
    <input type="text" id="exPickerSearch" class="ex-picker-search" data-autofocus placeholder="Buscar ou digitar um novo nome…" value="${escapeAttr(store.overlay.query)}" autocomplete="off" autocapitalize="sentences">
    <div class="ex-picker-list" id="exPickerList"></div>
    ${mode === "add" || mode === "quick" ? `<button class="footer-btn primary picker-confirm" id="exPickerConfirm">${mode === "quick" ? "Começar treino" : "Adicionar selecionados"}</button>` : ""}
  </div>`;
  document.getElementById("sheetBackdrop").addEventListener("click", closeOverlay);
  document.getElementById("sheetClose").addEventListener("click", closeOverlay);
  const searchInput = document.getElementById("exPickerSearch");
  searchInput.addEventListener("input", (e) => {
    store.overlay.query = e.target.value;
    renderExercisePickerList();
  });
  renderExercisePickerList();
  if (mode === "add" || mode === "quick") {
    const confirmBtn = document.getElementById("exPickerConfirm");
    confirmBtn.addEventListener("click", async () => {
      const names = Array.from(store.overlay.selected);
      const q = store.overlay.query.trim();
      if (store.overlay.customChecked && q && !names.some((n) => n.toLowerCase() === q.toLowerCase())) {
        names.push(q);
      }
      if (names.length === 0) {
        showToast("Selecione ao menos um exercício");
        return;
      }
      /* v10.10: treino rápido — cria um avulso com os escolhidos e já começa */
      const quickDate = mode === "quick" ? store.overlay.dateKey : null;
      if (mode === "quick") {
        const key = newExtraKey();
        if (!Array.isArray(store.data.extras)) store.data.extras = [];
        const d = new Date();
        store.data.workouts[key] = {
          name: `Treino rápido ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`,
          exercises: []
        };
        store.data.extras.push(key);
        store.overlay.letter = key;
      }
      const quickKey = mode === "quick" ? store.overlay.letter : null;
      const w = store.data.workouts[store.overlay.letter];
      const typedCustom = store.overlay.customChecked && q ? q.toLowerCase() : null;
      names.forEach((n) => {
        const ex = {
          id: newExId(),
          name: n,
          sets: "",
          reps: "",
          rest: "",
          mins: "",
          type: isCardioName(n) ? "cardio" : "strength"
        };
        const group = groupForName(n, typedCustom && n.toLowerCase() === typedCustom);
        if (group) ex.group = group;
        w.exercises.push(ex);
      });
      haptic([10, 30, 10]);
      if (quickKey) {
        store.overlay = null;
        startActiveSession(quickKey);
        openDaySheet(quickDate, { mode: "new", letter: quickKey });
        await persist();
        showToast("Treino rápido salvo nos avulsos");
        return;
      }
      closeOverlay();
      render();
      await persist();
      showToast(names.length === 1 ? "Exercício adicionado" : names.length + " exercícios adicionados");
    });
  }
  setTimeout(() => {
    try {
      searchInput.focus();
    } catch (e) {}
  }, 50);
}

const qLower = () => ((store.overlay && store.overlay.query) || "").trim().toLowerCase();

/* Grupo a gravar num exercício novo: nada se o nome é da biblioteca (ela já define o grupo);
   senão a escolha feita no seletor (só vale para o nome digitado) ou o grupo já usado
   em outro exercício próprio com o mesmo nome. */
function groupForName(name, isTypedCustom) {
  if (getLibraryNameSet().has(String(name).trim().toLowerCase())) return null;
  const chosen = store.overlay && store.overlay.customGroup;
  if (isTypedCustom && isSelectableGroup(chosen)) return chosen;
  return customGroupFor(name);
}

function groupSelectHtml() {
  const cur = store.overlay.customGroup || "";
  return `<label class="ex-picker-group-select">
    <span>Grupo muscular</span>
    <select id="exPickerGroup" aria-label="Grupo muscular do novo exercício">
      ${groupOptionsHtml(cur)}
    </select>
  </label>`;
}

export function renderExercisePickerList() {
  const listEl = document.getElementById("exPickerList");
  if (!listEl || !store.overlay || store.overlay.type !== "exercisePicker") return;
  const { mode, selected } = store.overlay;
  const qRaw = store.overlay.query.trim();
  const q = qRaw.toLowerCase();
  const multi = mode === "add" || mode === "quick";
  const itemHtml = (n) => {
    if (multi) {
      return `<label class="ex-picker-item">
        <input type="checkbox" data-name="${escapeAttr(n)}" ${selected.has(n) ? "checked" : ""}>
        ${exThumbHtml(
          {
            name: n
          },
          "sm"
        )}
        <span>${escapeHtml(n)}</span>
      </label>`;
    }
    return `<button type="button" class="ex-picker-item" data-role="pickexname" data-name="${escapeAttr(n)}">
      ${exThumbHtml(
        {
          name: n
        },
        "sm"
      )}
      <span>${escapeHtml(n)}</span>
    </button>`;
  };
  const customRowHtml = () => {
    if (multi) {
      return `<label class="ex-picker-item ex-picker-custom">
        <input type="checkbox" id="exPickerCustomCheck" ${store.overlay.customChecked ? "checked" : ""}>
        <span>${ICONS.plus} Adicionar “${escapeHtml(qRaw)}”</span>
      </label>`;
    }
    return `<button type="button" class="ex-picker-item ex-picker-custom" data-role="pickexname" data-name="${escapeAttr(qRaw)}">
      ${ICONS.plus} Usar “${escapeHtml(qRaw)}”
    </button>`;
  };
  let html = "";
  if (q) {
    const allNames = getAllExerciseNames();
    const filtered = allNames.filter((n) => n.toLowerCase().includes(q));
    const exactMatch = allNames.some((n) => n.toLowerCase() === q);
    if (!exactMatch) {
      html += customRowHtml();
      html += groupSelectHtml();
    }
    filtered.forEach((n) => {
      html += itemHtml(n);
    });
  } else {
    const custom = getCustomExerciseNames();
    if (custom.length) {
      html += `<details class="ex-picker-group">
        <summary class="ex-picker-group-title"><span>Meus exercícios</span> <span class="ex-picker-count">${custom.length}</span></summary>
        <div class="ex-picker-group-list">${custom.map(itemHtml).join("")}</div>
      </details>`;
    }
    Object.keys(EXERCISE_LIBRARY).forEach((group) => {
      const list = EXERCISE_LIBRARY[group];
      html += `<details class="ex-picker-group">
        <summary class="ex-picker-group-title"><span>${escapeHtml(group)}</span> <span class="ex-picker-count">${list.length}</span></summary>
        <div class="ex-picker-group-list">${list.map(itemHtml).join("")}</div>
      </details>`;
    });
  }
  listEl.innerHTML = html;
  listEl.querySelectorAll("details.ex-picker-group").forEach((d) => {
    d.addEventListener("toggle", () => {
      if (!d.open) return;
      listEl.querySelectorAll("details.ex-picker-group[open]").forEach((o) => {
        if (o !== d) o.open = false;
      });
      d.scrollIntoView({
        block: "nearest"
      });
    });
  });
  const groupSel = document.getElementById("exPickerGroup");
  if (groupSel)
    groupSel.addEventListener("change", (e) => {
      store.overlay.customGroup = e.target.value;
    });
  if (multi) {
    const customCheck = document.getElementById("exPickerCustomCheck");
    if (customCheck)
      customCheck.addEventListener("change", (e) => {
        store.overlay.customChecked = e.target.checked;
      });
    listEl.querySelectorAll('input[type="checkbox"][data-name]').forEach((cb) => {
      cb.addEventListener("change", (e) => {
        const n = e.target.dataset.name;
        if (e.target.checked) store.overlay.selected.add(n);
        else store.overlay.selected.delete(n);
      });
    });
  } else {
    listEl.querySelectorAll('[data-role="pickexname"]').forEach((btn) => {
      btn.addEventListener("click", async () => {
        const name = btn.dataset.name;
        const w = store.data.workouts[store.overlay.letter];
        const ex = w.exercises.find((e) => e.id === store.overlay.exId);
        if (!ex) return;
        ex.name = name;
        if (isCardioName(name)) ex.type = "cardio";
        const group = groupForName(name, name.toLowerCase() === qLower());
        if (group) ex.group = group;
        else delete ex.group;
        haptic(6);
        closeOverlay();
        render();
        await persist();
      });
    });
  }
}
