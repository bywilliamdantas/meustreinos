import { ICONS } from "../../data/icons.js";
import { exThumbHtml } from "../../exercises/exercise-visuals.js";
import { exerciseHistory, groupOptionsHtml, isCustomExerciseName } from "../../exercises/exercises.js";
import { store } from "../../store.js";
import { colorFor, toneVars } from "../../ui/helpers.js";
import { escapeAttr, escapeHtml } from "../../utils/dom.js";
import { todayKey } from "../../utils/format.js";
import { isCardio } from "../../utils/numbers.js";
import { sessionsFor } from "../../workouts/sessions.js";
import { badgeText, categoryForWorkout, cycleProgress, estimateWorkoutMs, extraKeys, isExtraKey, nextWorkoutLetter } from "../../workouts/workouts.js";
import { isLinkedNext } from "../overlays/day-overlay.js";
import { workoutGroups } from "./workout-groups.js";
import { activeRoutineName } from "../overlays/routines-overlay.js";

/* Aba Treinos (lista e edição) — separado de render.js na v10.4 (antes, render() montava TODAS as abas a cada toque). */
export function renderTreinosTab() {
  const next = nextWorkoutLetter();
  const a = store.data.activeSession;
  const hasActive = a.state === "running" || a.state === "paused";
  const todayArr = sessionsFor(todayKey());
  /* -------- workout edit card -------- */
  function renderWorkoutEditCard(key) {
    const w = store.data.workouts[key];
    if (!w) return "";
    const color = colorFor(key, store.data.order);
    return `<div class="card workout-card" data-letter="${escapeAttr(key)}">
      <div class="workout-head">
        <div class="workout-chip" style="${toneVars(color)}">${w.isRest ? ICONS.moonSmall : escapeHtml(badgeText(key))}</div>
        <input class="workout-title-input" data-role="wname" data-letter="${escapeAttr(key)}" value="${escapeAttr(w.name)}" placeholder="${w.isRest ? "Nome do descanso" : "Nome do treino"}" aria-label="Nome de ${w.isRest ? "descanso" : "treino " + escapeAttr(key)}">
        <span class="edit-pencil">${ICONS.pencil}</span>
        ${w.isRest ? "" : `<button class="icon-btn" data-role="dupworkout" data-letter="${escapeAttr(key)}" aria-label="duplicar treino ${escapeAttr(key)}">${ICONS.copy}</button>`}
        ${store.data.order.length > 1 || isExtraKey(key) ? `<button class="icon-btn" data-role="delworkout" data-letter="${escapeAttr(key)}" aria-label="excluir ${w.isRest ? "descanso" : "treino " + escapeAttr(key)}">${ICONS.trash}</button>` : ""}
      </div>
      ${isExtraKey(key) ? `<div class="extra-note">${ICONS.info}<span>Treino avulso: fica no histórico, mas não entra no ciclo nem muda o próximo treino.</span></div>` : ""}
      ${
        w.isRest
          ? `<div class="rest-note">Dia de descanso — sem exercícios para registrar.</div>`
          : `
      ${
        w.exercises.length > 0
          ? w.exercises
              .map((ex, exIdx) => {
                const cardio = isCardio(ex);
                const hasHist = exerciseHistory(ex.id).length > 0;
                return `
        <div class="exercise-row${isLinkedNext(w, exIdx) || (exIdx > 0 && isLinkedNext(w, exIdx - 1)) ? " linked" : ""}" data-exid="${escapeAttr(ex.id)}">
          <div class="ex-row-top">
            <button type="button" class="ex-name-input ex-name-btn" data-role="openexname" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" aria-label="Escolher nome do exercício">
              ${exThumbHtml(ex, "sm")}
              <span class="ex-name-text ${ex.name ? "" : "placeholder"}">${ex.name ? escapeHtml(ex.name) : cardio ? "Escolher exercício (Esteira, Bike...)" : "Escolher exercício"}</span>
              ${ICONS.pencil}
            </button>
            <button class="progress-btn" data-role="viewprogress" data-exid="${escapeAttr(ex.id)}" data-name="${escapeAttr(ex.name || "Exercício")}" ${hasHist ? "" : "disabled"} aria-label="Ver progresso">${ICONS.chart}</button>
            <button class="ex-del" data-role="delex" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" aria-label="remover exercício">${ICONS.close}</button>
          </div>
          <details class="ex-more" data-exid="${escapeAttr(ex.id)}"${store.exMoreOpen && store.exMoreOpen.has(ex.id) ? " open" : ""}>
          <summary class="ex-more-summary"><span>Mais opções</span><span class="ex-more-tags">${cardio ? "Cardio" : "Força"}${ex.ss ? " · Superset" : ""}${ex.link ? " · Link" : ""}</span></summary>
          <div class="ex-type-toggle">
            <button class="ex-type-btn ${cardio ? "" : "active"}" data-role="extype" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" data-type="strength">${ICONS.dumbbell} Força</button>
            <button class="ex-type-btn ${cardio ? "active" : ""}" data-role="extype" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" data-type="cardio">${ICONS.cardio} Cardio</button>
          </div>
          ${
            !cardio && isCustomExerciseName(ex.name)
              ? `<label class="ex-picker-group-select">
            <span>Grupo muscular</span>
            <select data-role="exgroup" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" aria-label="Grupo muscular de ${escapeAttr(ex.name)}">
              ${groupOptionsHtml(ex.group)}
            </select>
          </label>`
              : ""
          }
          <div class="ex-tools">
            <button class="tool-btn icon" data-role="exmove" data-dir="-1" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" ${exIdx === 0 ? "disabled" : ""} aria-label="mover exercício para cima">${ICONS.up}</button>
            <button class="tool-btn icon" data-role="exmove" data-dir="1" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" ${exIdx === w.exercises.length - 1 ? "disabled" : ""} aria-label="mover exercício para baixo">${ICONS.down}</button>
            ${exIdx < w.exercises.length - 1 ? `<button class="tool-btn ${ex.ss ? "active" : ""}" data-role="exss" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" aria-pressed="${!!ex.ss}">Superset com o próximo</button>` : ""}
            <button class="tool-btn ${ex.link ? "active" : ""}" data-role="exlink" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" aria-label="link de vídeo ou técnica">${ICONS.link} Link</button>
          </div>
          </details>
          ${
            cardio
              ? `
            <div class="ex-row-bottom">
              <label class="ex-field"><span>Minutos</span><input data-role="exmins" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" value="${escapeAttr(ex.mins || "")}" placeholder="30" inputmode="numeric" aria-label="Minutos"></label>
            </div>
          `
              : `
            <div class="ex-row-bottom">
              <label class="ex-field"><span>Séries</span><input data-role="exsets" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" value="${escapeAttr(ex.sets)}" placeholder="3" inputmode="numeric" aria-label="Séries"></label>
              <label class="ex-field"><span>Reps</span><input data-role="exreps" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" value="${escapeAttr(ex.reps)}" placeholder="12" inputmode="numeric" aria-label="Repetições"></label>
              <label class="ex-field"><span>Descanso (s)</span><input data-role="exrest" data-letter="${escapeAttr(key)}" data-exid="${escapeAttr(ex.id)}" value="${escapeAttr(ex.rest || "")}" placeholder="90" inputmode="numeric" aria-label="Descanso em segundos"></label>
            </div>
          `
          }
        </div>`;
              })
              .join("")
          : `<div class="empty-state">
          <div class="empty-icon">${ICONS.dumbbell}</div>
          <p class="empty-title">Nenhum exercício ainda</p>
          <p class="empty-sub">Toque em "Adicionar exercício" para começar a montar este treino.</p>
        </div>`
      }
      <button class="add-exercise-btn" data-role="addex" data-letter="${escapeAttr(key)}">${ICONS.plus} Adicionar exercício</button>
      `
      }
    </div>`;
  }
  let workoutsHtml = "";
  if (store.treinosView === "edit" && store.treinosEditKey && store.data.workouts[store.treinosEditKey]) {
    workoutsHtml = `<button type="button" class="back-link" id="treinosBackBtn">${ICONS.left} Treinos</button>` + renderWorkoutEditCard(store.treinosEditKey);
  } else {
    store.treinosView = "list";
    const cats = [];
    const extras = extraKeys();
    store.data.order.concat(extras).forEach((k) => {
      const c = categoryForWorkout(store.data.workouts[k]);
      if (!cats.includes(c)) cats.push(c);
    });
    if (!cats.includes(store.treinosFilter)) store.treinosFilter = "all";
    const filterChipsHtml =
      cats.length > 1
        ? `<div class="wf-seg" role="tablist" aria-label="Filtrar treinos">
      <button type="button" role="tab" aria-selected="${store.treinosFilter === "all"}" class="wf-chip ${store.treinosFilter === "all" ? "active" : ""}" data-role="wfilter" data-cat="all">Todos</button>
      ${cats.map((c) => `<button type="button" role="tab" aria-selected="${store.treinosFilter === c}" class="wf-chip ${store.treinosFilter === c ? "active" : ""}" data-role="wfilter" data-cat="${escapeAttr(c)}">${escapeHtml(c)}</button>`).join("")}
    </div>`
        : "";
    const lastDoneLetter = todayArr.length ? todayArr[todayArr.length - 1].letter : null;
    const reordering = !!store.treinosReorder && store.data.order.length > 1;
    const canStart = !hasActive;
    const canDelete = store.data.order.length > 1;
    /* v10.10: mais de uma rotina — mostra qual está em uso e abre a troca */
    workoutsHtml =
      `<button type="button" class="routine-btn" id="routineBtn" aria-label="Rotina em uso: ${escapeAttr(activeRoutineName())}. Trocar ou criar rotina">${ICONS.exCore}<span class="routine-btn-txt"><span class="routine-btn-k">Rotina</span><b>${escapeHtml(activeRoutineName())}</b></span><span class="routine-btn-go">trocar</span></button>` +
      filterChipsHtml;
    const cardHtml = (key, idx, extra) => {
      const w = store.data.workouts[key];
      const cat = categoryForWorkout(w);
      if (store.treinosFilter !== "all" && cat !== store.treinosFilter) return "";
      const color = colorFor(key, store.data.order);
      const estMs = estimateWorkoutMs(w);
      const nEx = w.exercises.length;
      const metaTxt = w.isRest
        ? "Dia de recuperação no ciclo"
        : extra && !nEx
          ? "Sem exercícios ainda · toque para montar"
          : `${nEx} exercício${nEx === 1 ? "" : "s"}${estMs ? ` · ~${Math.round(estMs / 60000)} min` : ""}`;
      const groups = workoutGroups(w);
      const tagsHtml = groups.length ? `<span class="wl-tags">${groups.map((g) => `<span class="wl-tag">${escapeHtml(g)}</span>`).join("")}</span>` : "";
      const doneToday = key === lastDoneLetter;
      const isNext = !extra && !w.isRest && key === next && !doneToday;
      let sideHtml = "";
      if (reordering && !extra) {
        sideHtml = `<span class="wl-reorder">
          <button type="button" class="reorder-btn" data-role="moveup" data-letter="${escapeAttr(key)}" ${idx === 0 ? "disabled" : ""} aria-label="mover para cima">${ICONS.up}</button>
          <button type="button" class="reorder-btn" data-role="movedown" data-letter="${escapeAttr(key)}" ${idx === store.data.order.length - 1 ? "disabled" : ""} aria-label="mover para baixo">${ICONS.down}</button>
        </span>`;
      } else if (doneToday) {
        sideHtml = `<span class="wl-side"><span class="wl-check">${ICONS.checkSm}</span></span>`;
      } else if (!w.isRest && canStart && nEx) {
        sideHtml = `<span class="wl-side">${isNext ? `<span class="wl-next">Próximo</span>` : ""}<button type="button" class="wl-play ${isNext ? "primary" : ""}" data-role="startworkout" data-letter="${escapeAttr(key)}" aria-label="Iniciar ${escapeAttr(w.name || "treino " + key)}">${ICONS.playSm}</button></span>`;
      } else if (isNext) {
        sideHtml = `<span class="wl-side"><span class="wl-next">Próximo</span></span>`;
      }
      const swipeable = !reordering;
      return `<div class="wl-swipe${w.isRest ? " rest" : ""}" data-letter="${escapeAttr(key)}"${swipeable ? ' data-swipe="1"' : ""}>
        ${
          swipeable
            ? `<button type="button" class="wl-swipe-action edit" data-role="swipeedit" data-letter="${escapeAttr(key)}" tabindex="-1" aria-hidden="true" aria-label="Editar ${escapeAttr(w.name || key)}">${ICONS.pencil}<span>Editar</span></button>
        <button type="button" class="wl-swipe-action delete" data-role="swipedelete" data-letter="${escapeAttr(key)}" tabindex="-1" aria-hidden="true" aria-label="Excluir ${escapeAttr(w.name || key)}"${canDelete || extra ? "" : " disabled"}>${ICONS.trash}<span>Excluir</span></button>`
            : ""
        }
        <div class="workout-list-card${reordering ? " reordering" : ""}${w.isRest ? " rest" : ""}" data-role="openworkout" data-letter="${escapeAttr(key)}" role="button" tabindex="0">
          <span class="wl-letter${extra ? " extra" : ""}" style="${toneVars(color)}">${w.isRest ? ICONS.moon : escapeHtml(badgeText(key))}</span>
          <span class="wl-info">
            <span class="wl-name">${escapeHtml(w.name)}</span>
            <span class="wl-meta">${metaTxt}</span>
            ${tagsHtml}
          </span>
          ${sideHtml}
        </div>
      </div>`;
    };
    store.data.order.forEach((key, idx) => {
      workoutsHtml += cardHtml(key, idx, false);
    });
    /* v10.11: o ciclo usa a mesma barra visual do card da Início */
    const cyc = cycleProgress();
    const nextK = nextWorkoutLetter();
    const cycleBar = store.data.order
      .map((k) => {
        const rest = store.data.workouts[k]?.isRest;
        const done = cyc.done.has(k);
        return `<span class="hero-cycle-seg${done ? " done" : ""}${!rest && k === nextK && !done ? " current" : ""}${rest ? " rest" : ""}">${rest ? ICONS.moonSmall : escapeHtml(k)}</span>`;
      })
      .join("");
    const cycleLabel = store.data.order.map((k) => (store.data.workouts[k]?.isRest ? "descanso" : k)).join(", ");
    workoutsHtml += `<div class="wl-footer">
      <div class="wl-cycle" role="img" aria-label="Ciclo: ${escapeAttr(cycleLabel)}"><span class="wl-cycle-k">Ciclo</span><div class="hero-cycle-bar">${cycleBar}</div></div>
      ${store.data.order.length > 1 ? `<button type="button" class="wl-toolbar-btn${reordering ? " active" : ""}" id="reorderToggleBtn" aria-pressed="${reordering}">${reordering ? "Concluir" : "Reordenar"}</button>` : ""}
    </div>
    ${hintHtml("swipe", "Arraste um treino para a direita para editar ou para a esquerda para excluir. Abrindo o treino, as mesmas ações ficam no topo.")}`;
    /* v10.9: treinos avulsos — fora do ciclo (um dia só de cardio, um treino específico...) */
    const extrasShown = extras.filter((k) => store.treinosFilter === "all" || categoryForWorkout(store.data.workouts[k]) === store.treinosFilter);
    workoutsHtml += `<section class="extras-section" aria-labelledby="extrasTitle">
      <div class="extras-head">
        <h2 class="section-title m-0" id="extrasTitle">Treinos avulsos</h2>
        <span class="extras-tag">fora do ciclo</span>
      </div>
      ${hintHtml("extras", "Para um dia só de cardio ou um treino específico. Fica no histórico e conta na meta da semana, mas não entra no ciclo nem muda o próximo treino.")}
      ${extras.length ? "" : `<p class="extras-hint">Nenhum avulso ainda. Use o + no topo para criar.</p>`}
      ${extrasShown.map((k) => cardHtml(k, -1, true)).join("")}
      ${extras.length && !extrasShown.length ? `<p class="extras-hint">Nenhum treino avulso neste filtro.</p>` : ""}
    </section>`;
  }
  return workoutsHtml;
}

/* v10.11: dicas que aparecem até a pessoa tocar em "Entendi" (localStorage, por aparelho, como a dica da folha do dia) */
function hintHtml(id, text) {
  let seen = false;
  try {
    seen = localStorage.getItem(`gym-hint-${id}-dismissed`) === "1";
  } catch (e) {}
  if (seen) return "";
  return `<p class="sheet-hint list-hint"><span>${text}</span><button type="button" class="sheet-hint-dismiss" data-role="dismisshint" data-hint="${id}">Entendi</button></p>`;
}
