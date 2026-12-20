import { confetti } from "../../ui/confetti.js";
import { SET_TYPE_LABEL, SET_TYPE_NAME } from "../../config.js";
import { MONTH_NAMES_FULL, SET_TYPES, WEEKDAY_FULL } from "../../data/constants.js";
import { ICONS } from "../../data/icons.js";
import { exThumbHtml } from "../../exercises/exercise-visuals.js";
import { findExercise, lastLoggedValue, restForExercise } from "../../exercises/exercises.js";
import { persist } from "../../persistence.js";
import { markSessionsDirty } from "../../storage/session-store.js";
import { checkPR, exercisePRs, suggestNext } from "../../stats/prs.js";
import { store } from "../../store.js";
import { colorFor, toneVars } from "../../ui/helpers.js";
import { showToast } from "../../ui/toast.js";
import { escapeAttr, escapeHtml, haptic, safeUrl } from "../../utils/dom.js";
import { fmtClock, fmtDuration, fmtW, fromDisp, toDisp, todayKey, unit, weightStep } from "../../utils/format.js";
import { newSessionId } from "../../utils/ids.js";
import { isCardio, isWork, parseNum, roundToStep } from "../../utils/numbers.js";
import { activeElapsedMs, pauseActiveSession, startActiveSession, shareFromUi, syncWakeLock } from "../../workouts/active-session.js";
import {
  describeIntensity,
  intensityBaseline,
  sessionDurationMs,
  sessionHasData,
  sessionIntensityDetail,
  sessionsFor,
  stampSnapshot
} from "../../workouts/sessions.js";
import { DEFAULT_SETS, previousSetValues, shouldStartRest } from "../../workouts/rest-rules.js";
import { badgeText, extraKeys, isExtraKey, workoutLabel } from "../../workouts/workouts.js";
import { render } from "../render.js";
import { closeOverlay, renderOverlay } from "./overlay-manager.js";
import { openPlates } from "./plates-panel.js";
import { startRestTimer } from "./rest-timer.js";

const HINT_KEY = "gym-hint-settype-dismissed";
function hintDismissed() {
  try {
    return localStorage.getItem(HINT_KEY) === "1";
  } catch (e) {
    return false;
  }
}

export function ensureSetsForExercise(log, exId, defaultSets) {
  if (!Array.isArray(log[exId])) {
    const n = Math.max(1, parseInt(defaultSets, 10) || DEFAULT_SETS);
    log[exId] = Array.from(
      {
        length: n
      },
      () => ({
        weight: null,
        reps: null,
        done: false
      })
    );
  }
  return log[exId];
}

export function ensureCardioSets(log, exId) {
  if (!Array.isArray(log[exId]) || log[exId].length === 0) {
    log[exId] = [
      {
        minutes: null,
        done: false
      }
    ];
  }
  log[exId].forEach((s) => {
    if (!("minutes" in s)) s.minutes = null;
    if (!("done" in s)) s.done = false;
  });
  return log[exId];
}

/* Lista de exercícios exibida na folha do dia.
   - Sessão em andamento / nova: usa o treino atual (pode ter séries novas).
   - Sessão já registrada (finalizada ou de dia anterior): mostra SÓ o que foi
     registrado, com a quantidade de séries salva — mudar o treino depois
     (séries, exercícios apagados/adicionados) não altera o histórico. */
export function sessionExerciseList(w, log, sess, dateKey) {
  const template = (w && w.exercises) || [];
  const frozen = !!(sess && sessionHasData(sess.log) && (sess.endedAt || dateKey < todayKey()));
  if (!frozen)
    return {
      list: template,
      frozen: false
    };
  const base = Array.isArray(sess.snapshot) && sess.snapshot.length ? sess.snapshot : template;
  const seen = new Set();
  const list = [];
  base.forEach((ex) => {
    if (Array.isArray(log[ex.id]) && log[ex.id].length && !seen.has(ex.id)) {
      seen.add(ex.id);
      list.push(ex);
    }
  });
  Object.keys(log).forEach((id) => {
    if (seen.has(id) || !Array.isArray(log[id]) || !log[id].length) return;
    const fromTemplate = template.find((e) => e.id === id);
    const isCardioLog = log[id].some((s) => s && s.minutes != null);
    list.push(
      fromTemplate || {
        id,
        name: "Exercício removido",
        type: isCardioLog ? "cardio" : "strength"
      }
    );
  });
  return {
    list,
    frozen: true
  };
}

/* v10.10: blocos de superset/circuito — índices seguidos ligados por ex.ss (o último do bloco não tem ss) */
export function ssBlocks(w) {
  const out = [];
  let cur = [];
  (w.exercises || []).forEach((ex, i) => {
    cur.push(i);
    if (!isLinkedNext(w, i)) {
      out.push(cur);
      cur = [];
    }
  });
  if (cur.length) out.push(cur);
  return out;
}
/* "rodada 2 de 3": rodada = séries de trabalho feitas no exercício mais atrasado do bloco, + 1 */
export function ssRoundText(exs, log) {
  const counts = exs.map((ex) => {
    const sets = (log && log[ex.id]) || [];
    const work = sets.filter((x) => x.type !== "warm");
    return { total: Math.max(work.length, parseInt(ex.sets, 10) || 0), done: work.filter((x) => x.done).length };
  });
  const total = Math.max(1, ...counts.map((c) => c.total));
  const done = Math.min(...counts.map((c) => c.done));
  if (done >= total) return "rodadas concluídas";
  return `rodada ${done + 1} de ${total}`;
}
function refreshSsRounds(root, dayEx) {
  root.querySelectorAll(".ss-block").forEach((b) => {
    const ids = (b.dataset.ss || "").split(",");
    const exs = ids.map((id) => dayEx.find((e) => e.id === id)).filter(Boolean);
    const el = b.querySelector("[data-ss-round]");
    if (el && exs.length) el.textContent = ssRoundText(exs, store.overlay.log);
  });
}

export function isLinkedNext(w, idx) {
  const ex = w.exercises[idx];
  return !!(ex && ex.ss && idx < w.exercises.length - 1);
}

export function ensureMeta(exId) {
  store.overlay.meta = store.overlay.meta || {};
  store.overlay.meta[exId] = store.overlay.meta[exId] || {};
  return store.overlay.meta[exId];
}

export function cleanMeta(meta) {
  const out = {};
  Object.keys(meta || {}).forEach((id) => {
    const m = meta[id] || {};
    const note = (m.note || "").trim();
    const rpe = m.rpe != null && !isNaN(m.rpe) ? m.rpe : null;
    if (note || rpe != null) {
      out[id] = {};
      if (rpe != null) out[id].rpe = rpe;
      if (note) out[id].note = note;
    }
  });
  return out;
}

export function scheduleAutoSave() {
  clearTimeout(store.autoSaveTimer);
  store.autoSaveTimer = setTimeout(() => {
    store.autoSaveTimer = null;
    autoSaveOverlay();
  }, 350);
}

export function flushAutoSave() {
  if (store.autoSaveTimer) {
    clearTimeout(store.autoSaveTimer);
    store.autoSaveTimer = null;
    autoSaveOverlay();
  }
}

export function setDefaults(ex, dateKey) {
  const last = lastLoggedValue(ex.id, dateKey);
  if (isCardio(ex)) {
    const dm = parseInt(ex.mins, 10) || null;
    return {
      minutes: dm != null ? dm : last && last.minutes != null ? last.minutes : 20
    };
  }
  const dr = parseInt(ex.reps, 10) || null;
  return {
    weight: last && last.weight != null ? last.weight : 0,
    reps: dr != null ? dr : last && last.reps != null ? last.reps : 10
  };
}

export function commitSetDefaults(ex, set, dateKey) {
  if (!ex) return;
  const d = setDefaults(ex, dateKey);
  if (isCardio(ex)) {
    if (set.minutes == null) set.minutes = d.minutes;
  } else {
    if (set.weight == null) set.weight = d.weight;
    if (set.reps == null) set.reps = d.reps;
  }
}

export function setNumHtml(s, i) {
  const t = SET_TYPES.includes(s.type) ? s.type : "normal";
  return (t === "normal" ? String(i + 1) : SET_TYPE_LABEL[t]) + (s.pr ? `<span class="set-pr">${ICONS.trophy}</span>` : "");
}

/* v10.9.1: valor que não cabe no campo (ex.: "102,5" num celular estreito) diminui a fonte só daquele
   campo, até 11px, em vez de cortar o número. Sem medida de layout (jsdom), não faz nada. */
const FIT_MIN_PX = 11;
export function fitStepValue(el) {
  if (!el || !el.clientWidth) return;
  el.style.removeProperty("font-size");
  if (el.scrollWidth <= el.clientWidth + 1) return;
  let fs = parseFloat(getComputedStyle(el).fontSize) || 19;
  while (el.scrollWidth > el.clientWidth + 1 && fs > FIT_MIN_PX) {
    fs -= 1;
    el.style.fontSize = fs + "px";
  }
}
export function fitStepValues(root) {
  if (!root) return;
  root.querySelectorAll("input.step-value.input").forEach(fitStepValue);
}

export function refreshSetInputs(root, exid, setidx) {
  const set = store.overlay.log[exid] && store.overlay.log[exid][setidx];
  if (!set) return;
  const q = (f) => root.querySelector(`[data-field="${f}"][data-exid="${exid}"][data-setidx="${setidx}"]`);
  const w = q("weight");
  if (w && set.weight != null) w.value = fmtW(set.weight);
  fitStepValue(w);
  const r = q("reps");
  if (r && set.reps != null) r.value = String(set.reps);
  fitStepValue(r);
  const m = q("minutes");
  if (m && set.minutes != null) m.textContent = set.minutes;
}

// Modo foco: só o exercício atual fica aberto; os outros mostram o progresso (ex.: 2/4).
function applyFocus(root, focusId) {
  const rows = [...root.querySelectorAll(".sheet-ex-row")];
  if (rows.length < 2 || !root.querySelector(".sheet-set")) return;
  const isDone = (r) => {
    const s = [...r.querySelectorAll(".sheet-set")];
    return s.length > 0 && s.every((x) => x.classList.contains("done"));
  };
  const cur = (focusId && rows.find((r) => r.dataset.exid === focusId)) || rows.find((r) => !isDone(r)) || rows[rows.length - 1];
  rows.forEach((r) => {
    r.classList.toggle("is-collapsed", r !== cur);
    const n = r.querySelector(".sheet-ex-name");
    if (n) n.dataset.progress = r.querySelectorAll(".sheet-set.done").length + "/" + r.querySelectorAll(".sheet-set").length;
  });
  fitStepValues(cur); // o exercício que abriu agora tem largura para medir
}

/* v10.10: só sessão finalizada e com séries tem resumo para compartilhar */
function shareableSession() {
  const o = store.overlay;
  if (!o || !o.sessionId) return false;
  const s = sessionsFor(o.dateKey).find((x) => x.id === o.sessionId);
  return !!(s && s.endedAt && sessionHasData(s.log));
}

export function renderDayOverlay(root) {
  const { dateKey, letter, log, startedAt, mode } = store.overlay;
  const [y, m, dd] = dateKey.split("-").map(Number);
  const d = new Date(y, m - 1, dd);
  const isToday = dateKey === todayKey();
  const dateLabel = `${WEEKDAY_FULL[d.getDay()]}, ${dd} de ${MONTH_NAMES_FULL[m - 1]}`;
  const w = store.data.workouts[letter] || {
    exercises: []
  };
  const a = store.data.activeSession;
  const hasActiveHere = (a.state === "running" || a.state === "paused") && dateKey === todayKey() && a.letter === letter;
  const elapsed = hasActiveHere ? Math.floor(activeElapsedMs() / 1000) : Math.floor((Date.now() - startedAt) / 1000);
  const sessObj = store.overlay.sessionId ? sessionsFor(dateKey).find((s) => s.id === store.overlay.sessionId) : null;
  const shown = sessionExerciseList(w, log, sessObj && sessObj.letter === letter ? sessObj : null, dateKey);
  const dayEx = shown.list;
  store.overlay.frozen = shown.frozen;
  const wv = {
    ...w,
    exercises: dayEx
  };
  const hasExercises = !w.isRest && dayEx.length > 0;
  const exercisesHtml = w.isRest
    ? `<div class="sheet-empty">Dia de descanso — nada para registrar.</div>`
    : dayEx.length
      ? `<div class="sheet-exercises">${ssBlocks(wv)
          .map((blk) => {
            const rows = blk
              .map((i) => {
                const ex = dayEx[i];
                const linked = isLinkedNext(wv, i) || (i > 0 && isLinkedNext(wv, i - 1));
                if (isCardio(ex)) return renderCardioRow(ex, log, dateKey, linked);
                return renderStrengthRow(ex, log, dateKey, linked);
              })
              .join("");
            if (blk.length < 2) return rows;
            const names = blk.map((i) => dayEx[i].name || "exercício");
            return `<section class="ss-block" data-ss="${escapeAttr(blk.map((i) => dayEx[i].id).join(","))}" aria-label="${escapeAttr((blk.length > 2 ? "Circuito: " : "Superset: ") + names.join(" + "))}">
              <div class="ss-head">${ICONS.link}<b>${blk.length > 2 ? "Circuito" : "Superset"}</b><span class="ss-n">${blk.length} exercícios</span><span class="ss-round" data-ss-round>${escapeHtml(
                ssRoundText(
                  blk.map((i) => dayEx[i]),
                  log
                )
              )}</span></div>
              <p class="ss-hint">Faça uma série de cada, em sequência. O descanso começa só no fim da rodada.</p>
              ${rows}
            </section>`;
          })
          .join("")}</div>`
      : `<div class="empty-state">
            <div class="empty-icon">${ICONS.dumbbell}</div>
            <p class="empty-title">Treino sem exercícios</p>
            <p class="empty-sub">Adicione exercícios na aba "Treinos" antes de registrar.</p>
          </div>`;
  let durationLabel = "—";
  let finishedMs = null; /* duração só de sessão encerrada (ao vivo distorceria o ritmo) */
  if (hasActiveHere) durationLabel = fmtClock(elapsed);
  else if (store.overlay.sessionId) {
    const sess = sessionsFor(dateKey).find((s) => s.id === store.overlay.sessionId);
    const ms = sess ? sessionDurationMs(sess) : null;
    if (ms) {
      durationLabel = fmtDuration(ms);
      finishedMs = ms;
    }
  }
  const intensityDetail = sessionIntensityDetail(wv, log, {
    meta: store.overlay.meta,
    history: intensityBaseline(letter, dateKey),
    durationMs: finishedMs
  });
  const intensity = intensityDetail ? intensityDetail.label : null;
  const intensityTip = escapeAttr(describeIntensity(intensityDetail));
  const color = colorFor(letter, store.data.order);
  const focusHtml = hasActiveHere && hasExercises ? `<div class="focus-card" id="focusCard">${focusInnerHtml(dayEx, a.state === "paused")}</div>` : "";
  const sessionHeadHtml = `<div class="sheet-session-head">
    <div class="ssh-top">
      <span class="ssh-badge" style="${toneVars(color)}">${w.isRest ? ICONS.moonSmall : escapeHtml(badgeText(letter))}</span>
      <div class="ssh-titles">
        <div class="ssh-name" id="sheetTitle"><span class="sr-only">Registrar treino: </span>${escapeHtml(w.name || workoutLabel(letter))}</div>
        <div class="ssh-date" id="sheetSubtitle">${isToday ? "Hoje" : escapeHtml(dateLabel)}${hasActiveHere ? ` · <span class="ssh-live">em andamento</span>` : ""}</div>
      </div>
      <button class="icon-btn" id="sheetClose" aria-label="fechar">${ICONS.close}</button>
    </div>
    ${
      hasExercises
        ? `<div class="ssh-stats">
      <div class="ssh-stat"><span class="ssh-stat-num" id="sheetClockTime">${durationLabel}</span><span class="ssh-stat-label">duração</span></div>
      <div class="ssh-stat"><span class="ssh-stat-num">${dayEx.length}</span><span class="ssh-stat-label">exercício${dayEx.length === 1 ? "" : "s"}</span></div>
      <div class="ssh-stat" title="${intensityTip}"><span class="ssh-stat-num">${intensity || "—"}</span><span class="ssh-stat-label">intensidade</span></div>
    </div>`
        : ""
    }
  </div>`;
  let html = `<div class="sheet-backdrop" id="sheetBackdrop"></div>`;
  html += `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle sheetSubtitle" id="daySheet">
    <div class="sheet-handle" id="sheetHandle"></div>
    ${sessionHeadHtml}
    ${focusHtml}
    <div class="sheet-chips">
      ${store.data.order
        .concat(extraKeys())
        .map((k) => {
          const wk = store.data.workouts[k];
          const label = wk?.isRest ? "Desc." : isExtraKey(k) ? (wk?.name || "Avulso").slice(0, 14) : k;
          const active = k === letter;
          return `<button class="chip${active ? " on" : ""}" data-role="sheetletter" data-letter="${escapeAttr(k)}" aria-pressed="${active}"${active ? ` style="${toneVars(colorFor(k, store.data.order))}"` : ""}>${escapeHtml(label)}</button>`;
        })
        .join("")}
    </div>
    ${hasExercises && !hintDismissed() ? `<p class="sheet-hint" id="sheetHint"><span>Toque no número da série para marcar aquecimento (A), drop set (D) ou até a falha (F). Aquecimento não entra nas estatísticas.</span><button type="button" class="sheet-hint-dismiss" id="sheetHintDismiss">Entendi</button></p>` : ""}
    ${exercisesHtml}
    ${
      hasExercises
        ? `<details class="sheet-note-more"${store.overlay.note ? " open" : ""}><summary>Observações do treino</summary><label class="sheet-note-wrap"><span class="sr-only">Observações do treino</span>
      <textarea id="sessionNote" class="sheet-note-area" rows="2" placeholder="Sono, dor, energia…">${escapeHtml(store.overlay.note || "")}</textarea></label></details>`
        : ""
    }
    <div class="sheet-actions">
      ${mode === "new" ? `<button class="cta-btn" id="sheetCreate">Salvar treino</button>` : ""}
      ${mode !== "new" && shareableSession() ? `<button type="button" class="footer-btn share-btn" id="sheetShare">${ICONS.share} Compartilhar resumo</button>` : ""}
    </div>
  </div>`;
  root.innerHTML = html;
  applyFocus(root);
  const shareBtn = root.querySelector("#sheetShare");
  if (shareBtn)
    shareBtn.addEventListener("click", () => {
      haptic(6);
      shareFromUi(store.overlay.dateKey, store.overlay.sessionId);
    });
  root.querySelectorAll(".sheet-ex-name").forEach((n) =>
    n.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      applyFocus(root, n.closest(".sheet-ex-row").dataset.exid);
    })
  );
  document.getElementById("sheetBackdrop").addEventListener("click", closeOverlay);
  document.getElementById("sheetClose").addEventListener("click", closeOverlay);
  const hintBtn = document.getElementById("sheetHintDismiss");
  if (hintBtn)
    hintBtn.addEventListener("click", () => {
      try {
        localStorage.setItem(HINT_KEY, "1");
      } catch (e) {}
      document.getElementById("sheetHint")?.remove();
    });
  if (store.sheetClockInterval) {
    clearInterval(store.sheetClockInterval);
    store.sheetClockInterval = null;
  }
  const clockEl = document.getElementById("sheetClockTime");
  if (clockEl && hasActiveHere) {
    store.sheetClockInterval = setInterval(() => {
      const a2 = store.data.activeSession;
      const hasActive = (a2.state === "running" || a2.state === "paused") && dateKey === todayKey() && a2.letter === letter;
      if (!hasActive) return;
      const t = fmtClock(Math.floor(activeElapsedMs() / 1000));
      clockEl.textContent = t;
      const fc = document.getElementById("focusClock");
      if (fc) fc.textContent = t;
    }, 1000);
  }
  bindFocusCard(root, dayEx);
  fitStepValues(root); // v10.9.1: números longos não cortam
  document.querySelectorAll('[data-role="sheetletter"]').forEach((b) => {
    b.addEventListener("click", () => {
      if (store.overlay.frozen && b.dataset.letter !== store.overlay.letter) {
        haptic(6);
        showToast("Treino já registrado — as séries salvas não podem ser trocadas");
        return;
      }
      haptic(6);
      store.overlay.letter = b.dataset.letter;
      renderOverlay();
    });
  });
  root.querySelectorAll(".step-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      haptic(6);
      const exid = btn.dataset.exid;
      const setidx = parseInt(btn.dataset.setidx, 10);
      const role = btn.dataset.role;
      const sets = store.overlay.log[exid];
      if (!sets || !sets[setidx]) return;
      const set = sets[setidx];
      commitSetDefaults(findExercise(exid), set, store.overlay.dateKey);
      if (role === "wplus" || role === "wminus") {
        const cur = set.weight != null ? toDisp(Number(set.weight)) : 0;
        const next = Math.max(0, roundToStep(cur + (role === "wplus" ? 1 : -1) * weightStep(), 0.1));
        set.weight = fromDisp(next);
      } else if (role === "rplus" || role === "rminus") {
        const cur = set.reps != null ? Number(set.reps) : 0;
        set.reps = Math.max(0, cur + (role === "rplus" ? 1 : -1));
      } else if (role === "mplus" || role === "mminus") {
        const cur = set.minutes != null ? Number(set.minutes) : 0;
        set.minutes = Math.max(0, cur + (role === "mplus" ? 1 : -1));
      } else {
        return;
      }
      refreshSetInputs(root, exid, setidx);
      autoSaveOverlay();
    });
  });
  root.querySelectorAll('input.step-value.input[data-field="weight"]').forEach((inp) => {
    inp.addEventListener("input", () => {
      const exid = inp.dataset.exid;
      const setidx = parseInt(inp.dataset.setidx, 10);
      const sets = store.overlay.log[exid];
      if (!sets || !sets[setidx]) return;
      sets[setidx].weight = fromDisp(parseNum(inp.value));
      fitStepValue(inp);
      autoSaveOverlay();
    });
    inp.addEventListener("blur", () => {
      const exid = inp.dataset.exid;
      const setidx = parseInt(inp.dataset.setidx, 10);
      const sets = store.overlay.log[exid];
      if (!sets || !sets[setidx]) return;
      const wv = sets[setidx].weight;
      inp.value = wv == null ? "" : fmtW(wv);
      fitStepValue(inp);
    });
  });
  root.querySelectorAll('input.step-value.input[data-field="reps"]').forEach((inp) => {
    inp.addEventListener("input", () => {
      const exid = inp.dataset.exid;
      const setidx = parseInt(inp.dataset.setidx, 10);
      const sets = store.overlay.log[exid];
      if (!sets || !sets[setidx]) return;
      sets[setidx].reps = parseNum(inp.value);
      fitStepValue(inp);
      autoSaveOverlay();
    });
    inp.addEventListener("blur", () => {
      const exid = inp.dataset.exid;
      const setidx = parseInt(inp.dataset.setidx, 10);
      const sets = store.overlay.log[exid];
      if (!sets || !sets[setidx]) return;
      const r = sets[setidx].reps;
      inp.value = r == null ? "" : String(r);
    });
  });
  root.querySelectorAll('[data-role="settype"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const exid = btn.dataset.exid;
      const setidx = parseInt(btn.dataset.setidx, 10);
      const sets = store.overlay.log[exid];
      if (!sets || !sets[setidx]) return;
      const set = sets[setidx];
      const cur = SET_TYPES.indexOf(set.type || "normal");
      const next = SET_TYPES[(cur + 1) % SET_TYPES.length];
      if (next === "normal") delete set.type;
      else set.type = next;
      if (next === "warm") set.pr = false;
      haptic(6);
      btn.innerHTML = setNumHtml(set, setidx);
      const row = btn.closest(".sheet-set");
      SET_TYPES.forEach((t) => row.classList.remove("t-" + t));
      row.classList.add("t-" + next);
      btn.setAttribute("aria-label", `série ${setidx + 1}, tipo ${SET_TYPE_NAME[next]}. Toque para mudar`);
      autoSaveOverlay();
    });
  });
  root.querySelectorAll('[data-role="toggleSet"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const exid = btn.dataset.exid;
      const setidx = parseInt(btn.dataset.setidx, 10);
      const sets = store.overlay.log[exid];
      if (!sets || !sets[setidx]) return;
      const set = sets[setidx];
      const ex = findExercise(exid);
      set.done = !set.done;
      let prMsg = null;
      if (set.done) {
        commitSetDefaults(ex, set, store.overlay.dateKey);
        refreshSetInputs(root, exid, setidx);
        set.pr = false;
        if (ex && !isCardio(ex) && isWork(set)) {
          prMsg = checkPR(exid, set, sets, setidx);
          if (prMsg) set.pr = true;
        }
      } else {
        set.pr = false;
      }
      const row = btn.closest(".sheet-set");
      row.classList.toggle("done", set.done);
      {
        const exRow = btn.closest(".sheet-ex-row");
        const all = [...exRow.querySelectorAll(".sheet-set")];
        if (set.done && all.every((x) => x.classList.contains("done"))) {
          applyFocus(root, exid);
          setTimeout(() => applyFocus(root), 700);
        } else applyFocus(root, exid);
      }
      const numBtn = row.querySelector('[data-role="settype"]');
      if (numBtn) numBtn.innerHTML = setNumHtml(set, setidx);
      refreshFocusCard(root, dayEx);
      refreshSsRounds(root, dayEx);
      autoSaveOverlay();
      if (set.done) {
        if (prMsg) {
          haptic([30, 50, 30, 50, 80]);
          confetti();
          showToast(prMsg);
        } else {
          haptic([10, 30, 10]);
        }
        if (ex && ex.ss) {
          if (!prMsg) showToast("Superset — vá para o próximo exercício");
        } else if (shouldStartRest(ex, sets, setidx, !!root.querySelector(".sheet-set:not(.done)"))) {
          startRestTimer(exid, restInfo(ex, exid, dayEx));
        }
      } else {
        haptic(6);
      }
    });
  });
  root.querySelectorAll('[data-role="repeatprev"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const exid = btn.dataset.exid;
      const setidx = parseInt(btn.dataset.setidx, 10);
      const sets = store.overlay.log[exid];
      if (!sets || !sets[setidx]) return;
      const ex = findExercise(exid);
      const prev = previousSetValues(sets, setidx, ex ? setDefaults(ex, store.overlay.dateKey) : null);
      if (!prev) return;
      if (prev.weight != null) sets[setidx].weight = prev.weight;
      if (prev.reps != null) sets[setidx].reps = prev.reps;
      refreshSetInputs(root, exid, setidx);
      haptic(8);
      autoSaveOverlay();
    });
  });
  /* v10.10: calculadora de anilhas com o peso da série atual (a primeira ainda não feita) */
  root.querySelectorAll('[data-role="plates"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      haptic(6);
      const exid = btn.dataset.exid;
      const ex = findExercise(exid);
      const sets = store.overlay.log[exid] || [];
      let idx = sets.findIndex((x) => !x.done);
      if (idx < 0) idx = Math.max(0, sets.length - 1);
      const def = ex ? setDefaults(ex, store.overlay.dateKey) : {};
      const kg = sets[idx] && sets[idx].weight != null ? sets[idx].weight : def.weight;
      openPlates({
        exId: exid,
        name: ex ? ex.name : "",
        weight: kg != null ? toDisp(Number(kg)) : 0,
        opener: btn,
        onApply: sets[idx]
          ? (disp) => {
              commitSetDefaults(ex, sets[idx], store.overlay.dateKey);
              sets[idx].weight = fromDisp(disp);
              refreshSetInputs(root, exid, idx);
              autoSaveOverlay();
            }
          : null
      });
    });
  });
  root.querySelectorAll('[data-role="applysuggest"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const exid = btn.dataset.exid;
      const ex = findExercise(exid);
      const sug = suggestNext(ex, store.overlay.dateKey);
      const sets = store.overlay.log[exid];
      if (!sug || !sets) return;
      sets.forEach((s, i) => {
        if (s.done) return;
        s.weight = sug.weight;
        s.reps = sug.reps;
        refreshSetInputs(root, exid, i);
      });
      haptic(8);
      autoSaveOverlay();
      showToast("Sugestão aplicada");
    });
  });
  root.querySelectorAll('[data-role="exrpe"]').forEach((sel) => {
    sel.addEventListener("change", () => {
      const v = sel.value ? parseInt(sel.value, 10) : null;
      ensureMeta(sel.dataset.exid).rpe = v;
      autoSaveOverlay();
    });
  });
  root.querySelectorAll('[data-role="exnote"]').forEach((inp) => {
    inp.addEventListener("input", () => {
      ensureMeta(inp.dataset.exid).note = inp.value;
      scheduleAutoSave();
    });
  });
  const noteEl = document.getElementById("sessionNote");
  if (noteEl)
    noteEl.addEventListener("input", () => {
      store.overlay.note = noteEl.value;
      scheduleAutoSave();
    });
  const createBtn = document.getElementById("sheetCreate");
  if (createBtn)
    createBtn.addEventListener("click", () => {
      const { dateKey: dk, letter: lt, log: lg, startedAt: st, mode: md } = store.overlay;
      if (md !== "new") return;
      const arr = sessionsFor(dk).slice();
      const cleanLog = JSON.parse(JSON.stringify(lg));
      Object.keys(cleanLog).forEach((exId) => {
        cleanLog[exId] = (cleanLog[exId] || []).filter((s) => s.minutes != null || s.weight != null || s.reps != null || s.done);
      });
      const meta = cleanMeta(store.overlay.meta);
      const note = (store.overlay.note || "").trim();
      let sess = arr.find((s) => s.letter === lt && !s.endedAt);
      if (sess) {
        sess.log = cleanLog;
      } else {
        sess = {
          id: newSessionId(),
          letter: lt,
          log: cleanLog,
          startedAt: st,
          endedAt: null
        };
        arr.push(sess);
      }
      if (Object.keys(meta).length) sess.meta = meta;
      else delete sess.meta;
      if (note) sess.note = note;
      else delete sess.note;
      stampSnapshot(sess);
      store.data.sessions[dk] = arr;
      markSessionsDirty(dk);
      haptic([10, 40, 10]);
      closeOverlay();
      render();
      persist();
      showToast("Séries salvas");
    });
  enableSheetDrag(root.querySelector("#daySheet"), root.querySelector("#sheetHandle"));
  syncWakeLock();
}

export function autoSaveOverlay() {
  if (!store.overlay || store.overlay.type !== "day") return;
  const { dateKey, sessionId, letter, log, startedAt, mode } = store.overlay;
  /* Treino novo: só grava sozinho se for o treino em andamento de hoje. Assim as séries já feitas
     sobrevivem a fechar a página/o app (o registro fica "aberto", sem endedAt, e é retomado em
     "Detalhes"). Registros avulsos de outros dias continuam exigindo "Salvar treino". */
  if (mode === "new") {
    const act = store.data.activeSession;
    const activeHere = (act.state === "running" || act.state === "paused") && dateKey === todayKey() && act.letter === letter;
    if (!activeHere) return;
  }
  const arr = sessionsFor(dateKey).slice();
  let sess = arr.find((s) => s.id === sessionId);
  if (!sess) {
    sess = {
      id: sessionId || newSessionId(),
      letter,
      log: {},
      startedAt,
      endedAt: null
    };
    arr.push(sess);
  }
  sess.letter = letter;
  sess.log = JSON.parse(JSON.stringify(log));
  const meta = cleanMeta(store.overlay.meta);
  if (Object.keys(meta).length) sess.meta = meta;
  else delete sess.meta;
  const note = (store.overlay.note || "").trim();
  if (note) sess.note = note;
  else delete sess.note;
  if (!sess.startedAt) sess.startedAt = startedAt;
  stampSnapshot(sess);
  store.data.sessions[dateKey] = arr;
  if (!store.overlay.sessionId) store.overlay.sessionId = sess.id; // próximas gravações atualizam este mesmo registro
  markSessionsDirty(dateKey);
  persist();
}

export function exExtrasHtml(ex) {
  const meta = (store.overlay.meta && store.overlay.meta[ex.id]) || {};
  const rpeOpts =
    `<option value="">RPE</option>` +
    [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${meta.rpe === n ? "selected" : ""}>RPE ${n}</option>`).join("");
  const has = meta.rpe != null || !!meta.note;
  const label = has ? [meta.rpe != null ? `RPE ${meta.rpe}` : "", meta.note ? "observação" : ""].filter(Boolean).join(" · ") : "RPE e observação";
  return `<details class="sheet-ex-more"${has ? " open" : ""}><summary>${escapeHtml(label)}</summary><div class="sheet-ex-extra">
    <select class="sheet-rpe" data-role="exrpe" data-exid="${escapeAttr(ex.id)}" aria-label="Esforço percebido (RPE)">${rpeOpts}</select>
    <input class="sheet-note" type="text" data-role="exnote" data-exid="${escapeAttr(ex.id)}" value="${escapeAttr(meta.note || "")}" placeholder="Observação…" aria-label="Observação do exercício" autocomplete="off">
  </div></details>`;
}

export function exNameHtml(ex, fallback, linked, completed) {
  const url = safeUrl(ex.link);
  return `<div class="sheet-ex-name${linked ? " linked" : ""}">
    ${exThumbHtml(ex, undefined, { zoom: true })}
    <span class="sheet-ex-title">${escapeHtml(ex.name || fallback)}</span>
    ${linked ? `<span class="ss-badge">superset</span>` : ""}
    ${url ? `<a class="ex-link" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer" aria-label="Ver vídeo ou técnica">${ICONS.link}</a>` : ""}
    ${completed ? `<span class="ex-done-badge" aria-label="exercício concluído">${ICONS.checkSm}</span>` : ""}
  </div>`;
}

export function renderStrengthRow(ex, log, dateKey, linked) {
  const last = lastLoggedValue(ex.id, dateKey);
  const sets = ensureSetsForExercise(log, ex.id, ex.sets);
  const def = setDefaults(ex, dateKey);
  const restSec = restForExercise(ex.id);
  const sug = suggestNext(ex, dateKey);
  const pr = exercisePRs(ex.id);
  const workSets = sets.filter(isWork);
  const allDone = workSets.length > 0 && workSets.every((s) => s.done);
  const lastLabel = last
    ? `última vez: ${last.weight != null ? fmtW(last.weight) + " " + unit() : "—"} × ${last.reps != null ? last.reps : "—"}`
    : "primeira vez registrando";
  const restLabel = ex.ss ? "sem descanso (superset)" : `descanso ${restSec}s`;
  return `<div class="sheet-ex-row${linked ? " linked" : ""}" data-exid="${escapeAttr(ex.id)}">
    ${exNameHtml(ex, "Exercício", linked, allDone)}
    <div class="sheet-ex-last">${lastLabel} · ${restLabel}${pr ? ` · recorde ${fmtW(pr.maxWeight)} ${unit()}` : ""}</div>
    <button type="button" class="ex-tool-btn" data-role="plates" data-exid="${escapeAttr(ex.id)}" aria-label="Calcular anilhas de ${escapeAttr(ex.name)}">${ICONS.dumbbell || ""}<span>Anilhas</span></button>
    ${sug ? `<button type="button" class="suggest-chip" data-role="applysuggest" data-exid="${escapeAttr(ex.id)}"><span>${escapeHtml(sug.text)}</span><b>aplicar</b></button>` : ""}
    <div class="sheet-sets" data-exid="${escapeAttr(ex.id)}">
      ${sets
        .map((s, i) => {
          const initialWeight = s.weight != null ? s.weight : def.weight;
          const initialReps = s.reps != null ? s.reps : def.reps;
          const t = SET_TYPES.includes(s.type) ? s.type : "normal";
          return `<div class="sheet-set ${s.done ? "done" : ""} t-${t}" data-setidx="${i}">
          <button type="button" class="sheet-set-num" data-role="settype" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}" aria-label="série ${i + 1}, tipo ${SET_TYPE_NAME[t]}. Toque para mudar">${setNumHtml(s, i)}</button>
          <div class="step-group">
            <button class="step-btn" data-role="wminus" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}" aria-label="diminuir peso">−</button>
            <input class="step-value input" type="text" inputmode="decimal"
              data-field="weight" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}"
              value="${escapeAttr(fmtW(initialWeight))}"
              aria-label="peso em ${unit()}">
            <span class="step-unit">${unit()}</span>
            <button class="step-btn" data-role="wplus" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}" aria-label="aumentar peso">+</button>
          </div>
          <div class="step-group reps-only">
            <input class="step-value input" type="text" inputmode="numeric" enterkeyhint="done"
              data-field="reps" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}"
              value="${escapeAttr(initialReps != null && initialReps !== "" ? String(initialReps) : "")}"
              aria-label="repetições da série ${i + 1}">
          </div>
          <button class="sheet-set-check" data-role="toggleSet" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}" aria-label="marcar série ${i + 1}">${ICONS.check}</button>
        </div>${i > 0 ? `<button type="button" class="set-repeat" data-role="repeatprev" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}" aria-label="repetir peso e reps da série ${i}">${ICONS.refresh}<span>repetir anterior</span></button>` : ""}`;
        })
        .join("")}
    </div>
    ${exExtrasHtml(ex)}
  </div>`;
}

export function renderCardioRow(ex, log, dateKey, linked) {
  const last = lastLoggedValue(ex.id, dateKey);
  const sets = ensureCardioSets(log, ex.id);
  const def = setDefaults(ex, dateKey);
  const allDone = sets.length > 0 && sets.every((s) => s.done);
  const lastLabel = last && last.minutes != null ? `última vez: ${last.minutes} min` : "primeira vez registrando";
  return `<div class="sheet-ex-row${linked ? " linked" : ""}" data-exid="${escapeAttr(ex.id)}">
    ${exNameHtml(ex, "Cardio", linked, allDone)}
    <div class="sheet-ex-last">${lastLabel}</div>
    <div class="sheet-sets" data-exid="${escapeAttr(ex.id)}">
      ${sets
        .map((s, i) => {
          const initialMin = s.minutes != null ? s.minutes : def.minutes;
          return `<div class="sheet-set ${s.done ? "done" : ""}" data-setidx="${i}">
          <div class="sheet-set-num">${i + 1}</div>
          <div class="step-group">
            <button class="step-btn" data-role="mminus" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}" aria-label="diminuir minutos">−</button>
            <div class="step-value" data-field="minutes" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}">${initialMin}</div>
            <span class="step-unit">min</span>
            <button class="step-btn" data-role="mplus" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}" aria-label="aumentar minutos">+</button>
          </div>
          <button class="sheet-set-check" data-role="toggleSet" data-exid="${escapeAttr(ex.id)}" data-setidx="${i}" aria-label="marcar ${i + 1}">${ICONS.check}</button>
        </div>`;
        })
        .join("")}
    </div>
    ${exExtrasHtml(ex)}
  </div>`;
}

export function enableSheetDrag(sheetEl, handleEl) {
  if (!sheetEl || !handleEl) return;
  let startY = 0,
    curY = 0,
    dragging = false;
  handleEl.addEventListener("pointerdown", (e) => {
    dragging = true;
    startY = e.clientY;
    curY = 0;
    sheetEl.classList.add("dragging");
    handleEl.setPointerCapture(e.pointerId);
  });
  handleEl.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    curY = Math.max(0, e.clientY - startY);
    sheetEl.style.transform = `translateY(${curY}px)`;
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    sheetEl.classList.remove("dragging");
    if (curY > 100) {
      closeOverlay();
    } else {
      sheetEl.style.transform = "";
    }
    curY = 0;
  };
  handleEl.addEventListener("pointerup", end);
  handleEl.addEventListener("pointercancel", end);
}

export async function undoToday() {
  const dateKey = todayKey();
  const arr = sessionsFor(dateKey);
  if (arr.length === 0) return;
  arr.pop();
  if (arr.length === 0) delete store.data.sessions[dateKey];
  else store.data.sessions[dateKey] = arr;
  markSessionsDirty(dateKey);
  const a = store.data.activeSession;
  if (a.startedDate === dateKey && a.state !== "idle") {
    a.state = "idle";
    a.letter = null;
    a.elapsedMs = 0;
    a.startedAt = null;
    a.startedDate = null;
  }
  render();
  await persist();
  showToast("Desfeito");
}

/* ============================================================
   EM FOCO (v10.7): exercício e série atuais, cronômetro grande,
   Pausar/Retomar e "Concluir série" (marca a próxima série pendente).
   ============================================================ */
function currentFocus(dayEx) {
  const log = store.overlay.log || {};
  let doneSets = 0;
  let totalSets = 0;
  let cur = null;
  dayEx.forEach((ex) => {
    const sets = (log[ex.id] || []).filter((x) => x && x.type !== "warm");
    totalSets += sets.length;
    sets.forEach((x) => x.done && doneSets++);
    if (!cur) {
      const all = log[ex.id] || [];
      const idx = all.findIndex((x) => x && !x.done);
      if (idx >= 0) cur = { ex, idx, total: all.length };
    }
  });
  return { cur, doneSets, totalSets };
}

function focusInnerHtml(dayEx, paused) {
  const { cur, doneSets, totalSets } = currentFocus(dayEx);
  const pct = totalSets ? Math.round((doneSets / totalSets) * 100) : 0;
  const R = 44;
  const C = 2 * Math.PI * R;
  const elapsed = fmtClock(Math.floor(activeElapsedMs() / 1000));
  return `<div class="fc-ring" role="img" aria-label="${doneSets} de ${totalSets} séries feitas">
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="pc-ring-bg" cx="50" cy="50" r="${R}"/><circle class="pc-ring-fg" cx="50" cy="50" r="${R}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct / 100)).toFixed(1)}"/></svg>
      <span class="fc-clock" id="focusClock">${elapsed}</span>
      <span class="fc-ring-sub">${doneSets}/${totalSets} séries</span>
    </div>
    <div class="fc-info">
      ${
        cur
          ? `<span class="fc-label">${paused ? "Pausado · " : ""}Exercício atual</span>
      <span class="fc-name">${escapeHtml(cur.ex.name || "Exercício")}</span>
      <span class="fc-set">Série ${cur.idx + 1} de ${cur.total}</span>`
          : `<span class="fc-label">Tudo feito</span><span class="fc-name">Todas as séries concluídas</span><span class="fc-set">Finalize o treino na tela inicial</span>`
      }
      <div class="fc-actions">
        <button type="button" class="footer-btn" id="focusPauseBtn">${paused ? ICONS.playSm + " Retomar" : ICONS.pauseSm + " Pausar"}</button>
        ${cur ? `<button type="button" class="footer-btn primary" id="focusDoneBtn" data-exid="${escapeAttr(cur.ex.id)}" data-setidx="${cur.idx}">${ICONS.check} Concluir série</button>` : ""}
      </div>
    </div>`;
}

/* v10.8: o que o timer de descanso mostra (nome do exercício e a próxima série a fazer) */
function restInfo(ex, exid, dayEx) {
  let next = "";
  try {
    const { cur } = currentFocus(dayEx);
    if (cur) {
      const ns = (store.overlay.log[cur.ex.id] || [])[cur.idx] || {};
      const carga =
        ns.weight != null && ns.weight !== "" ? ` · ${fmtW(ns.weight)} ${unit()}` + (ns.reps ? ` × ${ns.reps}` : "") : ns.reps ? ` · ${ns.reps} reps` : "";
      next =
        cur.ex.id === exid
          ? `Próxima: ${cur.idx + 1}ª de ${cur.total} séries${carga}`
          : `Próximo: ${cur.ex.name || "exercício"} · ${cur.idx + 1}ª de ${cur.total} séries${carga}`;
    }
  } catch (e) {}
  return { name: (ex && ex.name) || "", next };
}

function refreshFocusCard(root, dayEx) {
  const card = document.getElementById("focusCard");
  if (!card) return;
  card.innerHTML = focusInnerHtml(dayEx, store.data.activeSession.state === "paused");
  bindFocusCard(root, dayEx);
}

function bindFocusCard(root, dayEx) {
  const pauseBtn = document.getElementById("focusPauseBtn");
  if (pauseBtn)
    pauseBtn.addEventListener("click", () => {
      const st = store.data.activeSession;
      if (st.state === "running") pauseActiveSession();
      else if (st.state === "paused") startActiveSession(st.letter);
      refreshFocusCard(root, dayEx);
      refreshSsRounds(root, dayEx);
    });
  const doneBtn = document.getElementById("focusDoneBtn");
  if (doneBtn)
    doneBtn.addEventListener("click", () => {
      const target = root.querySelector(
        `[data-role="toggleSet"][data-exid="${doneBtn.dataset.exid.replace(/"/g, "")}"][data-setidx="${doneBtn.dataset.setidx}"]`
      );
      if (target) {
        target.click(); // mesmo caminho do ✓ da série: recorde, descanso, salvamento
        target.closest(".sheet-ex-row")?.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });
}
