import { forEachLoggedSet } from "../../stats/stats.js";
import { EXTRA_COLOR, REST_COLOR } from "../../config.js";
import { ICONS } from "../../data/icons.js";
import { store } from "../../store.js";
import { colorFor, toneVars } from "../../ui/helpers.js";
import { escapeAttr, escapeHtml } from "../../utils/dom.js";
import { fmtDurationShort } from "../../utils/format.js";
import { isRestLetter, sessionDurationMs, sessionsFor, totalDurationForDay } from "../../workouts/sessions.js";
import { WEEKDAY_FULL } from "../../data/constants.js";
import { badgeText, extraKeys, workoutLabel } from "../../workouts/workouts.js";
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
  const hmVol = hmVolume >= 1000 ? `${(hmVolume / 1000).toFixed(hmVolume >= 10000 ? 0 : 1).replace(".", ",")} t` : `${Math.round(hmVolume)} kg`;
  const historySummaryHtml = `<div class="hist-summary">
    <div class="hist-sum-card"><span class="hist-sum-label">Treinos</span><span class="hist-sum-num">${hmTrainings}</span></div>
    <div class="hist-sum-card"><span class="hist-sum-label">Tempo total</span><span class="hist-sum-num">${hmTime}</span></div>
    <div class="hist-sum-card"><span class="hist-sum-label">Volume levantado</span><span class="hist-sum-num">${hmVol}</span></div>
  </div>`;
  const legendWorkouts = store.data.order.filter((k) => !store.data.workouts[k]?.isRest);
  const hasRest = store.data.order.some((k) => store.data.workouts[k]?.isRest);
  const view = store.historyView === "todos" ? "todos" : "mes";
  const segHtml = `<div class="wf-seg hist-seg" role="tablist" aria-label="Ver histórico">
    <button type="button" role="tab" class="wf-chip ${view === "mes" ? "active" : ""}" aria-selected="${view === "mes"}" data-hview="mes">Por mês</button>
    <button type="button" role="tab" class="wf-chip ${view === "todos" ? "active" : ""}" aria-selected="${view === "todos"}" data-hview="todos">Todos</button>
  </div>`;
  if (view === "todos") return segHtml + allSessionsHtml() + weeklyChartHtml();
  let historyHtml = `${segHtml}${historySummaryHtml}<div class="card">
    <div class="legend">
      ${legendWorkouts.map((l) => `<div class="legend-item"><span class="legend-dot" style="${toneVars(colorFor(l, store.data.order))}"></span><b>${escapeHtml(l)}</b>&nbsp;${escapeHtml(store.data.workouts[l]?.name || "")}</div>`).join("")}
      ${hasRest ? `<div class="legend-item"><span class="legend-dot" style="${toneVars(REST_COLOR)}"></span>descanso</div>` : ""}
      ${extraKeys().length ? `<div class="legend-item"><span class="legend-dot" style="${toneVars(EXTRA_COLOR)}"></span>avulso</div>` : ""}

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
  historyHtml += `<h2 class="section-title spaced-title">Sessões do mês</h2>`;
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
            const title = s.wname || (wk && wk.name) || (s.letter ? workoutLabel(s.letter) : "");
            return `<span class="ms-item"><span class="ms-chip" style="${toneVars(bg)}">${isRest ? ICONS.moonSmall : escapeHtml(badgeText(s.letter) || "?")}</span>${title ? `<span class="ms-title">${escapeHtml(title)}</span>` : ""}</span>`;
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
  return historyHtml + weeklyChartHtml();
}

/* ---- v10.7: "Todos" — linha do tempo de todas as sessões (mais nova primeiro) ---- */
function allSessionsHtml() {
  const rows = [];
  Object.keys(store.data.sessions)
    .sort()
    .reverse()
    .forEach((dk) =>
      sessionsFor(dk)
        .slice()
        .reverse()
        .forEach((sess) => rows.push({ dk, sess }))
    );
  if (!rows.length)
    return `<div class="empty-state"><div class="empty-icon">${ICONS.timer}</div><p class="empty-title">Nenhum treino registrado ainda</p><p class="empty-sub">Os treinos que você concluir vão aparecer aqui.</p></div>`;
  const limit = store.historyAllLimit || 30;
  const shown = rows.slice(0, limit);
  return `<div class="card list timeline-card">${shown
    .map(({ dk, sess }) => {
      const [y, m, d] = dk.split("-").map(Number);
      const wd = WEEKDAY_FULL[new Date(y, m - 1, d).getDay()].slice(0, 3);
      const rest = isRestLetter(sess.letter);
      const wk = sess.letter && store.data.workouts[sess.letter];
      const title = rest ? "Descanso" : sess.wname || (wk && wk.name) || (sess.letter ? workoutLabel(sess.letter) : "Treino");
      const ms = sessionDurationMs(sess);
      const done = !!sess.endedAt;
      const bg = !rest && wk ? colorFor(sess.letter, store.data.order) : REST_COLOR;
      return `<button type="button" class="tl-row" data-role="openhistoryday" data-datekey="${escapeAttr(dk)}">
        <span class="tl-check${done ? " done" : ""}" aria-hidden="true">${done ? ICONS.check : ICONS.timer}</span>
        <span class="tl-info"><span class="tl-title"><span class="ms-chip" style="${toneVars(bg)}">${rest ? ICONS.moonSmall : escapeHtml(badgeText(sess.letter) || "?")}</span>${escapeHtml(title)}</span>
        <span class="tl-sub">${wd}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}${ms ? ` · ${fmtDurationShort(ms)}` : ""}</span></span>
        <span class="tl-status${done ? "" : " open"}">${done ? "Concluído" : "Em aberto"}</span>
      </button>`;
    })
    .join(
      ""
    )}${rows.length > limit ? `<button type="button" class="month-sessions-toggle" id="histMoreBtn">Mostrar mais (${rows.length - limit})</button>` : ""}</div>`;
}

/* ---- v10.7: treinos por semana (últimas 8 semanas), com rótulos e valores ---- */
function weeklyChartHtml() {
  const monday = !!store.data.settings.weekStartsMonday;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - (monday ? (start.getDay() + 6) % 7 : start.getDay()));
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const ws = new Date(start);
    ws.setDate(start.getDate() - i * 7);
    weeks.push({ ws, n: 0 });
  }
  Object.keys(store.data.sessions).forEach((dk) => {
    const [y, m, d] = dk.split("-").map(Number);
    const t = new Date(y, m - 1, d).getTime();
    for (let i = weeks.length - 1; i >= 0; i--) {
      if (t >= weeks[i].ws.getTime()) {
        if (t < weeks[i].ws.getTime() + 7 * 864e5) weeks[i].n += sessionsFor(dk).filter((x) => !isRestLetter(x.letter)).length;
        break;
      }
    }
  });
  const max = Math.max(1, ...weeks.map((w) => w.n));
  return `<h2 class="section-title spaced-title">Sua evolução</h2>
  <div class="card week-chart" role="img" aria-label="Treinos por semana nas últimas 8 semanas: ${weeks.map((w) => w.n).join(", ")}">
    <div class="wc-caption">Treinos por semana · últimas 8 semanas</div>
    <div class="wc-bars">${weeks
      .map(
        (w, i) => `<div class="wc-col${i === weeks.length - 1 ? " current" : ""}">
        <span class="wc-val">${w.n}</span>
        <span class="wc-bar" style="--pct:${Math.round((w.n / max) * 100)}%"></span>
        <span class="wc-lbl">${String(w.ws.getDate()).padStart(2, "0")}/${String(w.ws.getMonth() + 1).padStart(2, "0")}</span>
      </div>`
      )
      .join("")}</div>
  </div>`;
}
