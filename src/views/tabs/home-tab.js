import { backupOffer, workoutsSinceBackup } from "../../backup/backup-reminder.js";
import { effectiveLastBackupAt } from "../../backup/account-backup.js";
import { bodySorted } from "../../body-tracking.js";
import { fmtW, unit } from "../../utils/format.js";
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
import { badgeText, cycleProgress, estimateWorkoutMs, extraKeys, nextWorkoutLetter, workoutLabel } from "../../workouts/workouts.js";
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
  const lastAnyBackup = effectiveLastBackupAt(); // v10.7: conta/Drive também contam
  const bkOffer = backupOffer({
    every: bkSettings.backupEvery,
    lastBackupAt: lastAnyBackup,
    snoozedUntil: bkSettings.backupSnoozedUntil,
    workoutsSince: workoutsSinceBackup(store.data.sessions, store.data.workouts, lastAnyBackup),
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
    </div>${heroEmpty ? `<button type="button" class="hero-empty-cta" id="buildWorkoutBtn">${ICONS.plus} Montar este treino</button>` : ""}${`<button type="button" class="hero-v2-link" id="extraStartBtn">${extraKeys().length ? "Fazer um treino avulso ou rápido" : "Fazer um treino rápido"} (fora do ciclo)</button>`}`;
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
  /* ---- Seu progresso (v10.7): anel da meta semanal + números reais ---- */
  const pct = Math.min(100, Math.round((thisWeek / Math.max(1, weeklyGoal)) * 100));
  const R = 42;
  const C = 2 * Math.PI * R;
  const lastWeight = bodySorted()
    .filter((e) => e.weight != null)
    .pop();
  const progressHtml = `<div class="card progress-card">
    <div class="pc-head"><p class="section-title m-0">Seu progresso</p><span class="pc-period">esta semana</span></div>
    <div class="pc-body">
      <div class="pc-ring" role="img" aria-label="${thisWeek} de ${weeklyGoal} treinos da meta semanal (${pct}%)">
        <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="pc-ring-bg" cx="50" cy="50" r="${R}"/><circle class="pc-ring-fg" cx="50" cy="50" r="${R}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct / 100)).toFixed(1)}"/></svg>
        <span class="pc-ring-num">${pct}<small>%</small></span>
      </div>
      <div class="pc-stats">
        <div class="pc-stat"><span class="pc-label">Meta da semana</span><span class="pc-val"><span data-count="${thisWeek}">0</span><small>/${weeklyGoal} treinos</small></span></div>
        <div class="pc-stat"><span class="pc-label">Sequência</span><span class="pc-val"><span data-count="${streak}">0</span><small> ${streak === 1 ? "semana" : "semanas"}</small></span></div>
        ${
          lastWeight
            ? `<div class="pc-stat"><span class="pc-label">Peso atual</span><span class="pc-val">${fmtW(lastWeight.weight)}<small> ${unit()}</small></span></div>`
            : `<div class="pc-stat"><span class="pc-label">No mês · no ano</span><span class="pc-val">${total}<small> · ${yearTotal} treinos</small></span></div>`
        }
      </div>
    </div>
    <button type="button" class="footer-btn primary pc-cta" id="goProgressBtn">Ver meu progresso ${ICONS.right}</button>
  </div>`;
  const shortcutsHtml = `<p class="section-title spaced-title">Atalhos</p>
  <div class="shortcuts">
    <button type="button" class="shortcut" data-goto="treinos">${ICONS.dumbbell}<span>Treinos</span></button>
    <button type="button" class="shortcut" data-goto="historico">${ICONS.calendarSmall}<span>Histórico</span></button>
    <button type="button" class="shortcut" data-goto="progresso">${ICONS.chart}<span>Estatísticas</span></button>
    <button type="button" class="shortcut" id="shortcutWeightBtn">${ICONS.target}<span>Registrar peso</span></button>
  </div>`;
  const PHRASES = [
    "Disciplina é o que te leva mais longe!",
    "Um treino de cada vez. Constância vence.",
    "O difícil de hoje é o aquecimento de amanhã.",
    "Seu único adversário é você de ontem.",
    "Feito é melhor que perfeito. Bora!",
    "Pequenos progressos ainda são progressos.",
    "Quem treina com constância colhe resultado."
  ];
  const phraseHtml = `<div class="card motivation-card"><span class="mc-ico">${ICONS.trophy}</span><p>${PHRASES[(now.getFullYear() * 400 + now.getMonth() * 31 + now.getDate()) % PHRASES.length]}</p></div>`;
  const hour = now.getHours();
  const greetSub =
    hour < 5 ? "Treino de madrugada? Respeito." : hour < 12 ? "Bora evoluir hoje?" : hour < 18 ? "Bora evoluir hoje?" : "Ainda dá tempo de treinar hoje.";
  const dateLabel = `${weekdayLabel}, ${now.getDate()} de ${MONTH_NAMES_FULL[now.getMonth()]}`;
  const firstName = (userDisplayName() || "Treinador").split(" ")[0];
  const greetHtml = `<div class="greet-row">
    <div>
      <div class="greet-date">${dateLabel}</div>
      <div class="greet-hello">Olá, <span class="accent">${escapeHtml(firstName)}</span>!</div>
      <div class="greet-sub">${greetSub}</div>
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
    <div class="week-dots-head"><p class="section-title">Frequência da semana</p><span class="week-goal-pill${thisWeek >= weeklyGoal ? " met" : ""}"><strong>${thisWeek}</strong>/${weeklyGoal} da meta</span></div>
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
    const main = `<span class="week-day-main">${done ? `<span class="week-day-letter">${escapeHtml(badgeText(doneLetter) || "✓")}</span>` : ""}<span class="week-day-num">${d.getDate()}</span></span>`;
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
  const homeHtml = `${greetHtml}${bannersHtml}${heroHtml}${progressHtml}${weekDotsHtml}${shortcutsHtml}${phraseHtml}`;
  return homeHtml;
}
