import { ICONS } from "../data/icons.js";
import { attachHandlers } from "../event-handlers.js";
import { store } from "../store.js";
import { renderHeroClock, runCountUp, startHeroClockTicker, syncWakeLock } from "../workouts/active-session.js";
import { renderBodyCard } from "./body-view.js";
import { renderLogin } from "./login-view.js";
import { renderOverlay } from "./overlays/overlay-manager.js";
import { renderRestTimer } from "./overlays/rest-timer.js";
import { renderRecordsCard, renderStatsCard, renderWeekGroupsCard } from "./stats-view.js";
import { refreshStorageUsage } from "./storage-usage-view.js";
import { renderTabBar } from "./tabbar-view.js";
import { renderHomeTab } from "./tabs/home-tab.js";
import { renderTreinosTab } from "./tabs/treinos-tab.js";
import { renderHistoricoTab } from "./tabs/historico-tab.js";
import { renderAjustesTab } from "./tabs/ajustes-tab.js";
import { renderDadosBackupTab } from "./tabs/dados-backup-tab.js";
import { renderPerfilTab } from "./tabs/perfil-tab.js";
import { attachGestorHandlers, renderGestorHtml } from "./gestor-view.js";

/* ============================================================
   RENDER PRINCIPAL — monta só a tela visível (cada aba mora em views/tabs/).
   ============================================================ */
/* workoutGroups mudou para tabs/workout-groups.js; reexportado aqui para quem já importava daqui. */
export { workoutGroups } from "./tabs/workout-groups.js";

export function render() {
  if (!store.currentUser) {
    renderLogin();
    return;
  }
  const app = document.getElementById("app");
  const TAB_TITLES = {
    treinos: "Treinos",
    historico: "Histórico",
    progresso: "Progresso",
    ajustes: "Ajustes"
  };
  let content;
  if (store.currentUser.role === "gestor") {
    // v10.6: modo gestor — só o painel de gestão, sem abas de treino
    app.innerHTML = `<div class="tab-panel" id="tabPanel">${renderGestorHtml()}</div>`;
    attachHandlers();
    attachGestorHandlers();
    renderOverlay();
    renderTabBar();
    return;
  }
  if (store.perfilOpen) {
    content = renderPerfilTab();
  } else if (store.dadosBackupOpen) {
    content = renderDadosBackupTab();
  } else if (store.activeTab === "treinos") {
    const workoutsHtml = renderTreinosTab();
    content =
      store.treinosView === "edit"
        ? workoutsHtml
        : `<div class="tab-title-row"><h1 class="tab-title">${TAB_TITLES.treinos}</h1><button type="button" class="tab-title-add" id="addWorkoutBtn" aria-label="Novo treino">${ICONS.plus}</button></div>${workoutsHtml}`;
  } else if (store.activeTab === "historico") content = `<h1 class="tab-title">${TAB_TITLES.historico}</h1>${renderHistoricoTab()}`;
  else if (store.activeTab === "progresso")
    content = `<h1 class="tab-title">${TAB_TITLES.progresso}</h1>${renderStatsCard() + renderWeekGroupsCard() + renderRecordsCard() + renderBodyCard()}`;
  else if (store.activeTab === "ajustes")
    content = renderAjustesTab(); // o título fica dentro (some nas subtelas)
  else {
    store.activeTab = "inicio";
    content = renderHomeTab();
  }
  app.innerHTML = `<div class="tab-panel" id="tabPanel">${content}</div>`;
  attachHandlers();
  runCountUp();
  renderOverlay();
  renderRestTimer();
  renderHeroClock();
  startHeroClockTicker();
  syncWakeLock();
  renderTabBar();
  if (store.dadosBackupOpen && !store.perfilOpen) refreshStorageUsage();
}
