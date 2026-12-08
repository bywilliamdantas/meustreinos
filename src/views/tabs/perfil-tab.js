import { ICONS } from "../../data/icons.js";
import { store } from "../../store.js";
import { avatarInnerHtml, userDisplayName } from "../../ui/helpers.js";
import { escapeAttr, escapeHtml } from "../../utils/dom.js";
import { computeWeeklyStreak, sessionsThisMonth, sessionsThisWeek } from "../../workouts/sessions.js";

/* Tela Perfil — separado de render.js na v10.4 (antes, render() montava TODAS as abas a cada toque). */
export function renderPerfilTab() {
  const streak = computeWeeklyStreak();
  const thisWeek = sessionsThisWeek();
  const total = sessionsThisMonth();
  /* -------- perfil -------- */
  const perfilHtml = `<div class="perfil-page">
    <div class="perfil-head">
      <button type="button" class="back-link perfil-back" id="perfilBackBtn">${ICONS.left} Voltar</button>
      <div class="perfil-avatar-wrap">
        <div class="perfil-avatar">${avatarInnerHtml()}</div>
        <button type="button" class="perfil-avatar-edit" id="perfilAvatarBtn" aria-label="Alterar foto">${ICONS.camera}</button>
        <input type="file" id="perfilAvatarInput" accept="image/*" hidden>
      </div>
      <div class="perfil-name-row">
        <span class="perfil-name ${store.perfilEditingName ? "hidden" : ""}" id="perfilNameText">${escapeHtml(userDisplayName())}</span>
        <input class="perfil-name-input ${store.perfilEditingName ? "" : "hidden"}" id="perfilNameInput" value="${escapeAttr(userDisplayName())}" maxlength="40" placeholder="Seu nome">
      </div>
      <div class="perfil-username">@${escapeHtml(store.currentUser.username)}</div>
      <div class="perfil-stats">
        <div class="perfil-stat"><span class="perfil-stat-num" data-count="${streak}">0</span><span class="perfil-stat-label">${streak === 1 ? "semana seguida" : "semanas seguidas"}</span></div>
        <div class="perfil-stat"><span class="perfil-stat-num" data-count="${thisWeek}">0</span><span class="perfil-stat-label">essa semana</span></div>
        <div class="perfil-stat"><span class="perfil-stat-num" data-count="${total}">0</span><span class="perfil-stat-label">no mês</span></div>
      </div>
    </div>
    <div class="card perfil-menu">
      <button type="button" class="perfil-menu-item" id="perfilAjustesBtn">${ICONS.user}<span>Meus dados</span>${ICONS.right}</button>
      <button type="button" class="perfil-menu-item" id="perfilNotifBtn">${ICONS.bell}<span>Notificações</span>${ICONS.right}</button>
      <button type="button" class="perfil-menu-item" id="perfilSuporteBtn">${ICONS.help}<span>Suporte</span>${ICONS.right}</button>
      <button type="button" class="perfil-menu-item danger" id="logoutBtn">${ICONS.logout}<span>Sair</span></button>
    </div>
  </div>`;
  return perfilHtml;
}
