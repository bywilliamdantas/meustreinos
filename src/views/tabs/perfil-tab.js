import { ICONS } from "../../data/icons.js";
import { store } from "../../store.js";
import { avatarInnerHtml, userDisplayName } from "../../ui/helpers.js";
import { escapeAttr, escapeHtml } from "../../utils/dom.js";
import { computeWeeklyStreak, sessionsThisMonth, sessionsThisWeek } from "../../workouts/sessions.js";
import { bodySorted } from "../../body-tracking.js";
import { fmtW, unit } from "../../utils/format.js";

/* Tela Perfil — separado de render.js na v10.4 (antes, render() montava TODAS as abas a cada toque). */
export function renderPerfilTab() {
  const streak = computeWeeklyStreak();
  const thisWeek = sessionsThisWeek();
  const total = sessionsThisMonth();
  /* -------- perfil -------- */
  const st = store.data.settings;
  const lastW = bodySorted()
    .filter((e) => e.weight != null)
    .pop();
  const weightTxt = lastW ? `${fmtW(lastW.weight)} <small>${unit()}</small>` : "—";
  const heightTxt = st.heightCm ? `${(st.heightCm / 100).toFixed(2).replace(".", ",")} <small>m</small>` : "—";
  const age = st.birthYear ? new Date().getFullYear() - st.birthYear : null;
  const ageTxt = age ? `${age} <small>anos</small>` : "—";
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
      <div class="perfil-body-stats">
        <div><span class="pb-num">${weightTxt}</span><span class="pb-label">Peso atual</span></div>
        <div><span class="pb-num">${heightTxt}</span><span class="pb-label">Altura</span></div>
        <div><span class="pb-num">${ageTxt}</span><span class="pb-label">Idade</span></div>
      </div>
      <div class="perfil-stats">
        <div class="perfil-stat"><span class="perfil-stat-num" data-count="${streak}">0</span><span class="perfil-stat-label">${streak === 1 ? "semana seguida" : "semanas seguidas"}</span></div>
        <div class="perfil-stat"><span class="perfil-stat-num" data-count="${thisWeek}">0</span><span class="perfil-stat-label">essa semana</span></div>
        <div class="perfil-stat"><span class="perfil-stat-num" data-count="${total}">0</span><span class="perfil-stat-label">no mês</span></div>
      </div>
    </div>
    ${store.perfilEditData ? meusDadosFormHtml() : ""}
    <div class="card perfil-menu">
      <button type="button" class="perfil-menu-item" id="perfilDadosBtn">${ICONS.user}<span>Meus dados</span>${ICONS.right}</button>
      <button type="button" class="perfil-menu-item" id="perfilMetasBtn">${ICONS.target}<span>Minhas metas</span>${ICONS.right}</button>
      <button type="button" class="perfil-menu-item" id="perfilAjustesBtn">${ICONS.lock}<span>Conta e acesso</span>${ICONS.right}</button>
      <button type="button" class="perfil-menu-item" id="perfilSuporteBtn">${ICONS.help}<span>Suporte</span>${ICONS.right}</button>
    </div>
    <div class="card perfil-menu">
      <button type="button" class="perfil-menu-item danger" id="logoutBtn">${ICONS.logout}<span>Sair</span></button>
    </div>
  </div>`;
  return perfilHtml;
}

/* "Meus dados" (v10.7): nome de exibição, altura e ano de nascimento — só neste perfil, opcionais. */
function meusDadosFormHtml() {
  const st = store.data.settings;
  return `<form class="card meus-dados" id="meusDadosForm">
    <p class="account-sub">Meus dados</p>
    <label class="cloud-field"><span>Nome de exibição</span><input id="mdNome" maxlength="40" value="${escapeAttr(userDisplayName())}"></label>
    <div class="md-row">
      <label class="cloud-field"><span>Altura (cm)</span><input id="mdAltura" inputmode="numeric" maxlength="3" value="${escapeAttr(st.heightCm || "")}" placeholder="170"></label>
      <label class="cloud-field"><span>Ano de nascimento</span><input id="mdAno" inputmode="numeric" maxlength="4" value="${escapeAttr(st.birthYear || "")}" placeholder="1997"></label>
    </div>
    <div class="idle-hint">O peso vem do último registro em Progresso → Corpo. Estes dados ficam só nos seus treinos (e no seu backup).</div>
    <div class="pin-error" id="mdError" role="alert"></div>
    <div class="cloud-actions two">
      <button type="button" class="footer-btn" id="mdCancel">Cancelar</button>
      <button type="submit" class="footer-btn primary">Salvar</button>
    </div>
  </form>`;
}
