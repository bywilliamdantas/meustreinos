import { backupOffer, workoutsSinceBackup } from "../../backup/backup-reminder.js";
import { MONTH_NAMES_FULL, WEEKDAY_FULL } from "../../data/constants.js";
import { ICONS } from "../../data/icons.js";
import { heroMuscleSvg } from "../../icons-svg.js";
import { store } from "../../store.js";
import { avatarInnerHtml, colorFor, toneVars, userDisplayName } from "../../ui/helpers.js";
import { escapeAttr, escapeHtml } from "../../utils/dom.js";
import { dateKeyFromDate, fmtDuration, todayKey } from "../../utils/format.js";
import {
  computeWeeklyStreak,
  currentWeeklyGoal,
  isRestLetter,
  sessionsFor,
  sessionsThisMonth,
  sessionsThisWeek,
  sessionsThisYear,
  totalDays,
  totalDurationForDay
} from "../../workouts/sessions.js";
import { cycleProgress, estimateWorkoutMs, nextWorkoutLetter, workoutLabel } from "../../workouts/workouts.js";
import { workoutGroups } from "./workout-groups.js";

/* Aba Início — separado de render.js na v10.4 (antes, render() montava TODAS as abas a cada toque). */
export function renderHomeTab() {
  const next = nextWorkoutLetter();
  const a = store.data.activeSession;
  const isRunning = a.state === "running";
  const isPaused = a.state === "paused";
  const hasActive = isRunning || isPaused;
  const todayArr = sessionsFor(todayKey());
  const todayCount = todayArr.length;
  const streak = computeWeeklyStreak();
  const weeklyGoal = currentWeeklyGoal();
  const total = sessionsThisMonth();
  const thisWeek = sessionsThisWeek();
  const yearTotal = sessionsThisYear();
  const now = new Date();
  const weekdayLabel = WEEKDAY_FULL[now.getDay()];
  const heroKey = hasActive ? a.letter : todayCount ? todayArr[todayArr.length - 1].letter : next;
  const heroW = store.data.workouts[heroKey] || {
    name: heroKey,
    exercises: []
  };
  let banners = "";
  if (store.loadFailed) {
    banners += `<div class="banner"><span>Não foi possível carregar seus dados salvos.</span><button id="retryLoadBtn">tentar de novo</button></div>`;
  }
  if (store.updateAvailable) {
    banners += `<div class="banner info"><span>Nova versão do app disponível.</span><button id="updateBtn">atualizar</button></div>`;
  }
  const bkSettings = store.data.settings;
  const bkOffer = backupOffer({
    every: bkSettings.backupEvery,
    lastBackupAt: bkSettings.lastBackupAt,
    snoozedUntil: bkSettings.backupSnoozedUntil,
    workoutsSince: workoutsSinceBackup(store.data.sessions, store.data.workouts, bkSettings.lastBackupAt),
    hasData: totalDays() > 0
  });
  if (bkOffer.offer) {
    const w = bkOffer.workouts;
    const reasonTxt =
      bkOffer.reason === "never"
        ? "Você ainda não exportou um backup"
        : bkOffer.reason === "days"
          ? `Já fazem ${Math.floor(bkOffer.days)} dias sem backup`
          : `${w} treino${w === 1 ? "" : "s"} desde o último backup`;
    banners += `<div class="banner info backup-banner"><span class="banner-ico" aria-hidden="true">${ICONS.download}</span><span class="banner-text"><strong>Backup recomendado</strong><span>${reasonTxt}.</span></span><span class="banner-actions"><button id="backupSnoozeBtn" class="muted">Depois</button><button id="backupNowBtn" class="banner-cta">Exportar</button></span></div>`;
  }
  // v10.5: sessão aberta pelo login antigo (apelido) — convida a entrar com o e-mail
  if (!store.currentUser.uid) {
    banners += `<div class="banner info backup-banner"><span class="banner-ico" aria-hidden="true">${ICONS.user}</span><span class="banner-text"><strong>Novo login por e-mail</strong><span>Entre com seu e-mail para ativar o backup na conta e a recuperação de senha.</span></span><span class="banner-actions"><button class="banner-cta fb-connect-btn">Entrar</button></span></div>`;
  }
  const bannersHtml = banners ? `<div class="banners">${banners}</div>` : "";
  const todayDuration = totalDurationForDay(todayKey());
  const todayIsRest = todayCount > 0 && isRestLetter(todayArr[todayArr.length - 1].letter);
  let eyebrowText = "Próximo treino";
  if (isRunning) eyebrowText = "Treinando agora";
  else if (isPaused) eyebrowText = "Pausado";
  else if (todayIsRest) eyebrowText = "Descanso";
  else if (todayCount === 1) eyebrowText = "Treino de hoje";
  else if (todayCount > 1) eyebrowText = todayCount + " treinos hoje";
  const heroSub =
    todayCount > 0
      ? todayDuration
        ? `concluído em ${fmtDuration(todayDuration)}`
        : "concluído hoje"
      : store.data.workouts[heroKey]?.isRest
        ? "dia de recuperação"
        : hasActive
          ? "toque em Detalhes para registrar"
          : heroW.exercises && heroW.exercises.length
            ? workoutGroups(heroW).map(escapeHtml).join(" · ") || "pronto para começar?"
            : "adicione exercícios para começar";
  const heroEmpty = !hasActive && todayCount === 0 && !heroW.isRest && !(heroW.exercises && heroW.exercises.length);
  let heroActionsHtml;
  if (!hasActive) {
    heroActionsHtml = `<div class="hero-v2-actions">
      <button type="button" class="hero-v2-btn primary" id="startBtn">${ICONS.playSm} Iniciar</button>
      <button type="button" class="hero-v2-btn ghost" id="statusBtn">${ICONS.calendarSmall} Detalhes</button>
    </div>${heroEmpty ? `<button type="button" class="hero-empty-cta" id="buildWorkoutBtn">${ICONS.plus} Montar este treino</button>` : ""}`;
  } else if (isRunning) {
    heroActionsHtml = `<div class="hero-v2-actions">
      <button type="button" class="hero-v2-btn primary" id="stopBtn">${ICONS.pauseSm} Pausar</button>
      <button type="button" class="hero-v2-btn ghost" id="endBtn">${ICONS.check} Finalizar</button>
    </div>
    <button type="button" class="hero-v2-link" id="statusBtn">Ver detalhes do treino</button>`;
  } else {
    heroActionsHtml = `<div class="hero-v2-actions">
      <button type="button" class="hero-v2-btn primary" id="startBtn">${ICONS.playSm} Retomar</button>
      <button type="button" class="hero-v2-btn ghost" id="endBtn">${ICONS.check} Finalizar</button>
    </div>
    <button type="button" class="hero-v2-link" id="statusBtn">Ver detalhes do treino</button>`;
  }
  const heroSecondaryRowHtml =
    !hasActive && todayCount > 0
      ? `<div class="hero-v2-secondary-row">
         <button type="button" class="hero-v2-chip" id="editTodayBtn">${ICONS.pencil} Editar</button>
         <button type="button" class="hero-v2-chip undo" id="undoTodayBtn">${ICONS.trash} Desfazer</button>
         <button type="button" class="hero-v2-chip" id="addSecondBtn">${ICONS.plus} Novo</button>
       </div>`
      : "";
  const heroEstMs = !hasActive && todayCount === 0 ? estimateWorkoutMs(heroW) : 0;
  const heroEstHtml = heroEstMs ? `<span class="hero-v2-est">${ICONS.timer} ~${Math.round(heroEstMs / 60000)} min</span>` : "";
  /* barra do ciclo: um segmento por treino da rotina; preenchido = já feito neste ciclo */
  const cyc = cycleProgress();
  const cycDoneCount = cyc.order.filter((l) => cyc.done.has(l)).length;
  const cycleHtml =
    cyc.order.length > 1
      ? `<div class="hero-cycle" aria-label="Ciclo: ${cycDoneCount} de ${cyc.order.length} treinos feitos">
      <div class="hero-cycle-head"><span>Ciclo</span><span>${cycDoneCount}/${cyc.order.length}</span></div>
      <div class="hero-cycle-bar">${cyc.order
        .map(
          (l) => `<span class="hero-cycle-seg${cyc.done.has(l) ? " done" : ""}${l === heroKey && !cyc.done.has(l) ? " current" : ""}">${escapeHtml(l)}</span>`
        )
        .join("")}</div>
    </div>`
      : "";
  const heroHtml = `<div class="card hero-card-v2" id="heroCard">
    <div class="hero-muscle">${heroMuscleSvg()}</div>
    <div class="hero-v2-top">
      <span class="hero-v2-badge">${eyebrowText}</span>
      ${heroEstHtml}
      <div class="hero-clock hidden" id="heroClock">
        ${ICONS.timer}
        <span class="clock-time" id="heroClockTime">00:00</span>
      </div>
    </div>
    <div class="hero-v2-body">
      <div class="hero-v2-name">${escapeHtml(heroW.name || workoutLabel(heroKey))}</div>
      <div class="hero-v2-sub">${heroSub}</div>
    </div>
    ${cycleHtml}
    ${heroActionsHtml}
    ${heroSecondaryRowHtml}
  </div>`;
  const statsRowHtml = `<div class="stats-row-v3">
    <div class="stat-card-v3 year${yearTotal === 0 ? " zero" : ""}">
      <span class="stat-mini">${ICONS.calendarSmall}</span>
      <span class="stat-num" data-count="${yearTotal}">0</span>
      <span class="stat-label">${yearTotal === 1 ? "treino no ano" : "treinos no ano"}</span>
    </div>
    <div class="stat-card-v3 streak${streak === 0 ? " zero" : ""}">
      <span class="stat-mini">${ICONS.flame}</span>
      <span class="stat-num" data-count="${streak}">0</span>
      <span class="stat-label">${streak === 1 ? "semana seguida" : "semanas seguidas"}</span>
    </div>
    <div class="stat-card-v3 month">
      <span class="stat-mini">${ICONS.trophy}</span>
      <span class="stat-num" data-count="${total}">0</span>
      <span class="stat-label">${total === 1 ? "treino no mês" : "treinos no mês"}</span>
    </div>
  </div>`;
  const hour = now.getHours();
  const greetWord = hour < 5 ? "Boa madrugada," : hour < 12 ? "Bom dia," : hour < 18 ? "Boa tarde," : "Boa noite,";
  const dateLabel = `${weekdayLabel}, ${now.getDate()} de ${MONTH_NAMES_FULL[now.getMonth()]}`;
  const firstName = (userDisplayName() || "Treinador").split(" ")[0];
  const greetHtml = `<div class="greet-row">
    <div>
      <div class="greet-date">${dateLabel}</div>
      <div class="greet-hello">${greetWord} <span class="accent">${escapeHtml(firstName)}</span></div>
    </div>
    <div class="greet-actions">
      <button type="button" class="greet-bell" id="greetBellBtn" aria-label="Lembretes">${ICONS.bell}</button>
      <button type="button" class="greet-avatar" id="openPerfilBtn" aria-label="Abrir perfil">${avatarInnerHtml()}</button>
    </div>
  </div>`;
  const weekDayShort = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const wOffset = store.data.settings.weekStartsMonday ? (now.getDay() === 0 ? 6 : now.getDay() - 1) : now.getDay();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - wOffset);
  weekStart.setHours(0, 0, 0, 0);
  let weekDotsHtml = `<div class="card week-dots-card">
    <div class="week-dots-head"><p class="section-title">Esta semana</p><span class="week-goal-pill${thisWeek >= weeklyGoal ? " met" : ""}"><strong>${thisWeek}</strong>/${weeklyGoal} da meta</span></div>
    <span class="week-meter" style="--pct:${Math.min(100, Math.round((thisWeek / Math.max(1, weeklyGoal)) * 100))}%" aria-hidden="true"></span>
    <div class="week-dots">`;
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    const dk = dateKeyFromDate(d);
    const dArr = sessionsFor(dk);
    const done = dArr.some((s) => !isRestLetter(s.letter));
    const restOnly = !done && dArr.length > 0 && dArr.every((s) => isRestLetter(s.letter));
    const isToday = dk === todayKey();
    const idx = store.data.settings.weekStartsMonday ? (i + 1) % 7 : i;
    const doneEntry = done ? dArr.filter((s) => !isRestLetter(s.letter)).pop() : null;
    const doneLetter = doneEntry && doneEntry.letter;
    const dayStyle = doneLetter && store.data.workouts[doneLetter] ? ` style="${toneVars(colorFor(doneLetter, store.data.order))}"` : "";
    const cls = `week-day${done ? " done" : ""}${restOnly ? " rest" : ""}${isToday ? " today" : ""}`;
    const mark = done
      ? `<span class="week-day-mark" aria-hidden="true">${ICONS.checkDouble}</span>`
      : restOnly
        ? `<span class="week-day-mark" aria-hidden="true">${ICONS.moonSmall}</span>`
        : "";
    const main = `<span class="week-day-main">${done ? `<span class="week-day-letter">${escapeHtml(doneLetter || "✓")}</span>` : ""}<span class="week-day-num">${d.getDate()}</span></span>`;
    const label = `${WEEKDAY_FULL[d.getDay()]}, ${d.getDate()}${done ? ` — ${store.data.workouts[doneLetter]?.name || workoutLabel(doneLetter)}, concluído` : restOnly ? " — descanso" : ""}`;
    const tile = done
      ? `<button type="button" class="${cls}"${dayStyle} data-role="weekdaydetail" data-datekey="${dk}" aria-label="${escapeAttr(label)}">${mark}${main}</button>`
      : `<div class="${cls}"${dayStyle} role="img" aria-label="${escapeAttr(label)}">${mark}${main}</div>`;
    weekDotsHtml += `<div class="week-dot-col">
      <span class="week-dot-label">${weekDayShort[idx]}</span>
      ${tile}
    </div>`;
  }
  weekDotsHtml += `</div></div>`;
  const homeHtml = `${greetHtml}${bannersHtml}${heroHtml}${statsRowHtml}${weekDotsHtml}`;
  return homeHtml;
}
