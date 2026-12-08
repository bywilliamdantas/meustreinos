import { forEachLoggedSet } from "../../stats/stats.js";
import { REST_COLOR } from "../../config.js";
import { ICONS } from "../../data/icons.js";
import { store } from "../../store.js";
import { colorFor, toneVars } from "../../ui/helpers.js";
import { escapeAttr, escapeHtml } from "../../utils/dom.js";
import { fmtDurationShort } from "../../utils/format.js";
import { isRestLetter, sessionsFor, totalDurationForDay } from "../../workouts/sessions.js";
import { workoutLabel } from "../../workouts/workouts.js";
import { buildMonthCalendar } from "../calendar.js";

function sameMonthKey(dk, y, m) {
  const [ky, km] = String(dk).split("-").map(Number);
  return ky === y && km === m;
}

/* Aba Histórico — separado de render.js na v10.4 (antes, render() montava TODAS as abas a cada toque). */
export function renderHistoricoTab() {
  /* -------- histórico -------- */
  const hmY = store.historyMonth.getFullYear();
  const hmPrefix = `${hmY}-${String(store.historyMonth.getMonth() + 1).padStart(2, "0")}-`;
  let hmTrainings = 0;
  let hmMs = 0;
  Object.keys(store.data.sessions).forEach((dk) => {
    const [ky, km] = dk.split("-").map(Number);
    if (ky !== hmY || km !== store.historyMonth.getMonth() + 1) return;
    hmTrainings += sessionsFor(dk).filter((s) => !isRestLetter(s.letter)).length;
    hmMs += totalDurationForDay(dk) || 0;
  });
  let hmVolume = 0;
  forEachLoggedSet((set, dk) => {
    if (!String(dk).startsWith(hmPrefix) && !sameMonthKey(dk, hmY, store.historyMonth.getMonth() + 1)) return;
    const wv = parseFloat(set && set.weight);
    const rv = parseFloat(set && set.reps);
    if (wv > 0 && rv > 0) hmVolume += wv * rv;
  });
  const hmMin = Math.round(hmMs / 60000);
  const hmTime = hmMin >= 60 ? `${Math.floor(hmMin / 60)}h${String(hmMin % 60).padStart(2, "0")}` : `${hmMin}min`;
  const hmVol = hmVolume >= 1000 ? `${(hmVolume / 1000).toFixed(hmVolume >= 10000 ? 0 : 1).replace(".", ",")}t` : `${Math.round(hmVolume)}kg`;
  const historySummaryHtml = `<div class="hist-summary">
    <div class="hist-sum-card"><span class="hist-sum-label">Treinos</span><span class="hist-sum-num">${hmTrainings}</span></div>
    <div class="hist-sum-card"><span class="hist-sum-label">Tempo total</span><span class="hist-sum-num">${hmTime}</span></div>
    <div class="hist-sum-card"><span class="hist-sum-label">Volume</span><span class="hist-sum-num">${hmVol}</span></div>
  </div>`;
  const legendWorkouts = store.data.order.filter((k) => !store.data.workouts[k]?.isRest);
  const hasRest = store.data.order.some((k) => store.data.workouts[k]?.isRest);
  let historyHtml = `${historySummaryHtml}<div class="card">
    <div class="legend">
      ${legendWorkouts.map((l) => `<div class="legend-item"><span class="legend-dot" style="${toneVars(colorFor(l, store.data.order))}"></span>${l}</div>`).join("")}
      ${hasRest ? `<div class="legend-item"><span class="legend-dot" style="${toneVars(REST_COLOR)}"></span>descanso</div>` : ""}

    </div>
    ${buildMonthCalendar(store.historyMonth)}
  </div>`;
  const monthKeys = Object.keys(store.data.sessions)
    .filter((k) => {
      const [ky, km] = k.split("-").map(Number);
      return ky === store.historyMonth.getFullYear() && km === store.historyMonth.getMonth() + 1;
    })
    .sort()
    .reverse();
  historyHtml += `<p class="section-title spaced-title">Sessões do mês</p>`;
  if (!monthKeys.length) {
    historyHtml += `<div class="empty-state">
      <div class="empty-icon">${ICONS.timer}</div>
      <p class="empty-title">Nenhuma sessão nesse mês</p>
      <p class="empty-sub">Os treinos que você concluir vão aparecer aqui.</p>
    </div>`;
  } else {
    const MONTH_PREVIEW = 5;
    const canCollapse = monthKeys.length > MONTH_PREVIEW;
    const expanded = !canCollapse || store.historyExpanded;
    const shownKeys = expanded ? monthKeys : monthKeys.slice(0, MONTH_PREVIEW);
    let monthTrainings = 0;
    let monthMs = 0;
    monthKeys.forEach((dk) => {
      monthTrainings += sessionsFor(dk).filter((s) => !isRestLetter(s.letter)).length;
      monthMs += totalDurationForDay(dk) || 0;
    });
    const summaryBits = [`${monthKeys.length} dia${monthKeys.length === 1 ? "" : "s"}`, `${monthTrainings} treino${monthTrainings === 1 ? "" : "s"}`];
    if (monthMs) summaryBits.push(fmtDurationShort(monthMs));
    historyHtml += `<div class="month-sessions-summary">${summaryBits.join(" · ")}</div>
    <div class="card month-sessions-card compact">${shownKeys
      .map((dk) => {
        const arr = sessionsFor(dk);
        const [, m, d] = dk.split("-").map(Number);
        const dur = totalDurationForDay(dk);
        return `<button type="button" class="month-session-row" data-role="openhistoryday" data-datekey="${escapeAttr(dk)}">
        <span class="ms-date">${d}/${m}</span>
        <span class="ms-letters">${arr
          .map((s) => {
            const isRest = isRestLetter(s.letter);
            const bg = s.letter && store.data.workouts[s.letter] && !isRest ? colorFor(s.letter, store.data.order) : REST_COLOR;
            const wk = s.letter && store.data.workouts[s.letter];
            const title = (wk && wk.name) || (s.letter ? workoutLabel(s.letter) : "");
            return `<span class="ms-item"><span class="ms-chip" style="${toneVars(bg)}">${isRest ? ICONS.moonSmall : s.letter || "?"}</span>${title ? `<span class="ms-title">${escapeHtml(title)}</span>` : ""}</span>`;
          })
          .join("")}</span>
        ${dur ? `<span class="ms-duration">${fmtDurationShort(dur)}</span>` : ""}
        <span class="ms-arrow">${ICONS.right}</span>
      </button>`;
      })
      .join(
        ""
      )}${canCollapse ? `<button type="button" class="month-sessions-toggle" id="monthSessionsToggle">${expanded ? "Mostrar menos" : `Ver todas (${monthKeys.length} dias)`}</button>` : ""}</div>`;
  }
  return historyHtml;
}
