import { APP_VERSION } from "../../data/constants.js";
import { ICONS } from "../../data/icons.js";
import { daysSince } from "../../exercises/exercises.js";
import { effectiveLastBackupAt } from "../../backup/account-backup.js";
import { store } from "../../store.js";
import { getThemePref } from "../../theme.js";
import { avatarInnerHtml, userDisplayName } from "../../ui/helpers.js";
import { escapeAttr, escapeHtml } from "../../utils/dom.js";
import { autoWeeklyGoal, currentWeeklyGoal } from "../../workouts/sessions.js";
import { hasPin, pinSupported } from "../../auth/pin.js";
import { MIN_PASSWORD } from "../../auth/provider.js";
import { readIdleDays } from "../../auth/session.js";
import { SESSION_IDLE_OPTIONS } from "../../data/constants.js";

/* Aba Ajustes — separado de render.js na v10.4 (antes, render() montava TODAS as abas a cada toque). */
export function renderAjustesTab() {
  /* -------- ajustes -------- */
  const r = store.data.settings.reminder;
  const themePref = getThemePref();
  const bkDays = daysSince(effectiveLastBackupAt()); // v10.7: conta/Drive também contam
  const bkTxt = bkDays === Infinity ? "nunca" : bkDays < 1 ? "hoje" : `há ${Math.floor(bkDays)} dia(s)`;
  const unitTxt = store.data.settings.unit === "lb" ? "lb" : "kg";
  const themeTxt = themePref === "light" ? "Tema claro" : themePref === "auto" ? "Tema automático" : "Tema escuro";
  const idleDays = readIdleDays(store.currentUser.username);
  const pinTxt =
    pinSupported() && hasPin(store.currentUser.username) ? "PIN ativo" : store.currentUser.uid ? escapeHtml(store.currentUser.email) : "conta não conectada";
  const SECTIONS = {
    conta: {
      title: "Conta e acesso",
      html: `${accountCardHtml()}
      <div class="card conta-extra">
      ${
        pinSupported()
          ? `<button type="button" class="settings-row" id="pinRowBtn">
        <span class="sr-icon">${ICONS.lock}</span>
        <span class="sr-info">
          <span class="sr-title">PIN de acesso</span>
          <span class="sr-sub">${hasPin(store.currentUser.username) ? "Ativo — entre com 4 dígitos neste aparelho" : "Troque a senha por 4 dígitos neste aparelho"}</span>
        </span>
        <span class="sr-chevron">${ICONS.right}</span>
      </button>`
          : ""
      }
      <div class="idle-row">
        <label class="reminder-row">
          <span>Manter conectado por</span>
          <select class="idle-select" id="idleDaysSelect" aria-label="Dias sem abrir o app até pedir login">
            ${[...new Set([...SESSION_IDLE_OPTIONS, readIdleDays(store.currentUser.username)])]
              .sort((a, b) => a - b)
              .map((d) => `<option value="${d}" ${d === readIdleDays(store.currentUser.username) ? "selected" : ""}>${d} dias</option>`)
              .join("")}
          </select>
        </label>
        <div class="idle-hint">Você só precisa entrar de novo se ficar esse tempo sem abrir o app, ou ao tocar em Sair. Não pede login na virada do dia nem no meio de um treino.</div>
      </div>
    </div>`
    },
    treino: {
      title: "Treino",
      html: `<div class="card">
      <label class="reminder-row">
        <span>Lembrete diário de treino</span>
        <span class="switch">
          <input type="checkbox" id="reminderToggle" ${r.enabled ? "checked" : ""} aria-label="Ativar lembrete diário">
          <span class="slider"></span>
        </span>
      </label>
      <div class="reminder-time-row${r.enabled ? "" : " hidden"}" id="reminderTimeRow">
        <span>Horário</span>
        <input type="time" id="reminderTime" value="${r.time}" aria-label="Horário do lembrete">
      </div>
      <div class="idle-hint" id="reminderHint">O lembrete só aparece com o app aberto: ele não toca com o app fechado.</div>
      <div class="reminder-row mt-14">
        <span>Duração do descanso padrão</span>
        <div class="step-group compact">
          <button class="step-btn" id="restMinus" aria-label="diminuir">−</button>
          <div class="step-value" id="restDurationVal">${store.data.settings.restDuration}s</div>
          <button class="step-btn" id="restPlus" aria-label="aumentar">+</button>
        </div>
      </div>
      <div class="reminder-row mt-14">
        <span>Semana começa na segunda</span>
        <span class="switch">
          <input type="checkbox" id="weekStartToggle" ${store.data.settings.weekStartsMonday ? "checked" : ""} aria-label="Semana começa na segunda">
          <span class="slider"></span>
        </span>
      </div>
      <div class="reminder-row mt-14">
        <div class="label-stack">
          <span>Meta semanal</span>
          <span class="label-sub">treinos por semana · padrão do ciclo: ${autoWeeklyGoal()}</span>
          <button type="button" class="footer-btn mini${store.data.settings.weeklyGoal == null ? " hidden" : ""}" id="weeklyGoalReset">Usar padrão</button>
        </div>
        <div class="step-group compact">
          <button class="step-btn" id="weeklyGoalMinus" aria-label="diminuir meta semanal">−</button>
          <div class="step-value" id="weeklyGoalVal">${currentWeeklyGoal()}</div>
          <button class="step-btn" id="weeklyGoalPlus" aria-label="aumentar meta semanal">+</button>
        </div>
      </div>
      <label class="reminder-row mt-14">
        <span>Som ao fim do descanso</span>
        <span class="switch">
          <input type="checkbox" id="beepToggle" ${store.data.settings.beepEnabled !== false ? "checked" : ""} aria-label="Tocar um beep quando o descanso acabar">
          <span class="slider"></span>
        </span>
      </label>
      <label class="reminder-row mt-14">
        <span>Bipes nos últimos 3 segundos</span>
        <span class="switch">
          <input type="checkbox" id="restTickToggle" ${store.data.settings.restCountdownBeeps !== false ? "checked" : ""} aria-label="Tocar um bipe curto em cada um dos 3 últimos segundos do descanso">
          <span class="slider"></span>
        </span>
      </label>
      <label class="reminder-row mt-14">
        <span>Contar o tempo extra depois do fim</span>
        <span class="switch">
          <input type="checkbox" id="restOverToggle" ${store.data.settings.restOvertime === true ? "checked" : ""} aria-label="Depois do fim, o timer continua na tela contando quanto tempo passou">
          <span class="slider"></span>
        </span>
      </label>
      <label class="reminder-row mt-14">
        <span>Abrir o timer em tela cheia</span>
        <span class="switch">
          <input type="checkbox" id="restFullToggle" ${store.data.settings.restTimerExpanded === true ? "checked" : ""} aria-label="Abrir o timer de descanso já expandido, em tela cheia">
          <span class="slider"></span>
        </span>
      </label>
      <div class="idle-hint" id="restEndHint">O aviso de fim de descanso só aparece com o app aberto. No timer, toque no relógio para expandir ou minimizar; o último modo usado vale para os próximos descansos.</div>
      <div class="reminder-row mt-14">
        <span>Manter a tela ligada no treino</span>
        <span class="switch">
          <input type="checkbox" id="keepAwakeToggle" ${store.data.settings.keepAwake ? "checked" : ""} aria-label="Manter a tela ligada durante o treino">
          <span class="slider"></span>
        </span>
      </div>
    </div>`
    },
    aparencia: {
      title: "Aparência",
      html: `<div class="card">
      <div class="reminder-row mb-14">
        <span>Tema</span>
      </div>
      <div class="theme-selector">
        <button class="theme-opt ${themePref === "light" ? "active" : ""}" data-role="settheme" data-theme="light">${ICONS.sunSmall} Claro</button>
        <button class="theme-opt ${themePref === "dark" ? "active" : ""}" data-role="settheme" data-theme="dark">${ICONS.moonSmall} Escuro</button>
        <button class="theme-opt ${themePref === "auto" ? "active" : ""}" data-role="settheme" data-theme="auto">${ICONS.autoSmall} Auto</button>
      </div>
      <div class="reminder-row mt-14">
        <span>Unidade de peso</span>
        <div class="theme-selector compact">
          <button class="theme-opt ${store.data.settings.unit === "kg" ? "active" : ""}" data-role="setunit" data-unit="kg">kg</button>
          <button class="theme-opt ${store.data.settings.unit === "lb" ? "active" : ""}" data-role="setunit" data-unit="lb">lb</button>
        </div>
      </div>
    </div>`
    },
    sobre: {
      title: "Sobre o app",
      html: `<div class="card">
      <div class="reminder-row">
        <div class="label-stack">
          <span>Versão do aplicativo</span>
          <span id="appVersionText" class="label-sub">${APP_VERSION}</span>
        </div>
        <button class="footer-btn compact" id="checkUpdateBtn">
          <span id="checkUpdateIcon">${ICONS.refresh}</span>
          <span id="checkUpdateLabel">Atualizar</span>
        </button>
      </div>
      <div class="reminder-row mt-14">
        <span>Último backup exportado</span>
        <span class="status-pill">${bkTxt}</span>
      </div>
    </div>
    <div class="app-footer">William Dantas - ©2026</div>`
    }
  };
  /* v10.4: Ajustes virou um menu de categorias; cada uma abre numa subtela (store.ajustesSection). */
  const sec = SECTIONS[store.ajustesSection];
  if (sec) {
    return `<button type="button" class="back-link" id="ajustesBackBtn">${ICONS.left} Ajustes</button>
    <h1 class="tab-title mt-2">${sec.title}</h1>
    ${sec.html}`;
  }
  const item = (section, icon, title, sub, id) =>
    `<button type="button" class="settings-row" ${id ? `id="${id}"` : `data-role="ajustessection" data-section="${section}"`}>
        <span class="sr-icon">${icon}</span>
        <span class="sr-info">
          <span class="sr-title">${title}</span>
          <span class="sr-sub">${sub}</span>
        </span>
        <span class="sr-chevron">${ICONS.right}</span>
      </button>`;
  const ajustesHtml = `
    <h1 class="tab-title">Ajustes</h1>
    <button type="button" class="card conta-row" id="openPerfilFromAjustesBtn">
      <span class="conta-avatar">${avatarInnerHtml()}</span>
      <span class="conta-info">
        <span class="conta-name">${escapeHtml(userDisplayName())}</span>
        <span class="conta-username">@${escapeHtml(store.currentUser.username)}</span>
      </span>
      ${ICONS.right}
    </button>
    <div class="card list ajustes-menu">
      ${item("conta", ICONS.lock, "Conta e acesso", `${pinTxt} · conectado por ${idleDays} dias`)}
      ${item("treino", ICONS.timer, "Treino", `Descanso ${store.data.settings.restDuration}s · meta ${currentWeeklyGoal()}×/semana · lembrete ${r.enabled ? r.time : "desligado"}`)}
      ${item("aparencia", themePref === "light" ? ICONS.sunSmall : ICONS.moonSmall, "Aparência", `${themeTxt} · ${unitTxt}`)}
      ${item("", ICONS.download, "Dados e backup", `Último backup: ${bkTxt}`, "openDadosBackupBtn")}
      ${item("sobre", ICONS.info, "Sobre o app", `Versão ${APP_VERSION}`)}
      ${item("", ICONS.share, "Compartilhar app", "Envie o link do Meus Treinos", "shareAppBtn")}
    </div>
    <div class="card list ajustes-menu danger-zone">
      <button type="button" class="settings-row danger" id="ajustesLogoutBtn">
        <span class="sr-icon">${ICONS.logout}</span>
        <span class="sr-info"><span class="sr-title">Sair da conta</span><span class="sr-sub">Seus treinos continuam salvos neste aparelho</span></span>
      </button>
    </div>
    <div class="app-footer">William Dantas - ©2026</div>`;
  return ajustesHtml;
}

/* Conta por e-mail (v10.5): e-mail, alterar senha e link de redefinição. */
export function accountCardHtml() {
  const u = store.currentUser;
  if (!u.uid)
    return `<div class="card account-card">
      <div class="account-head"><span class="account-title">Login por e-mail</span><span class="account-pill warn">não conectado</span></div>
      <p class="idle-hint">Entre com seu e-mail para ativar o backup automático na sua conta e poder recuperar a senha.</p>
      <button type="button" class="footer-btn primary fb-connect-btn">Entrar com e-mail</button>
    </div>`;
  return `<div class="card account-card">
      <div class="account-head"><span class="account-title">${escapeHtml(u.email)}</span><span class="account-pill">conectado</span></div>
      <form class="account-form" id="changePassForm" autocomplete="on">
        <input type="email" class="hidden" autocomplete="username" value="${escapeAttr(u.email)}" tabindex="-1" aria-hidden="true">
        <p class="account-sub">Alterar senha</p>
        <label class="cloud-field"><span>Senha atual</span><input type="password" id="cpCurrent" autocomplete="current-password"></label>
        <label class="cloud-field"><span>Nova senha (mínimo ${MIN_PASSWORD} caracteres)</span><input type="password" id="cpNew" autocomplete="new-password"></label>
        <label class="cloud-field"><span>Repita a nova senha</span><input type="password" id="cpNew2" autocomplete="new-password"></label>
        <div class="pin-error" id="cpError" role="alert"></div>
        <button type="submit" class="footer-btn primary" id="cpSubmit">Alterar senha</button>
      </form>
      <button type="button" class="account-link" id="cpSendLinkBtn">Esqueci a senha atual: enviar link para meu e-mail</button>
      ${u.role !== "gestor" && u.roles && u.roles.gestor ? `<button type="button" class="footer-btn" id="asGestorBtn">${ICONS.user} Entrar como gestor</button>` : ""}
    </div>`;
}
