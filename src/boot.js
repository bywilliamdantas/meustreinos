import { enforceSessionExpiry, readSession, touchSession, verifyAccessInBackground } from "./auth/session.js";
import { refreshBackupInfo, takeAutoBackup } from "./backup/auto-backup.js";
import { requestPersistentStorage } from "./backup/storage-status.js";
import { initAudioUnlock } from "./audio/beep.js";
import { storageKey } from "./config.js";
import { precacheExerciseImages } from "./exercises/image-cache.js";
import { loadData, persist, persistOnHide, storageAvailable } from "./persistence.js";
import { checkReminder } from "./reminders.js";
import { getTabFromHash, initRouter } from "./router.js";
import { store } from "./store.js";
import { loadAvatarIntoStore } from "./storage/avatar.js";
import { migrateLegacyStorage } from "./storage/legacy-migration.js";
import { migrateSessionsToIdb, sessionsMode } from "./storage/session-store.js";
import { applyTheme, getThemePref } from "./theme.js";
import "./ui/exercise-lightbox.js";
import { showToast } from "./ui/toast.js";
import { backgroundUpdateCheck, checkForUpdate, reloadOnce } from "./update/sw-update.js";
import { readResetCodeFromUrl, renderLogin } from "./views/login-view.js";
import { rememberAccount } from "./auth/account.js";
import { flushAutoSave } from "./views/overlays/day-overlay.js";
import { renderRestTimer } from "./views/overlays/rest-timer.js";
import { render } from "./views/render.js";
import { renderHeroClock, syncWakeLock } from "./workouts/active-session.js";

/* Grava já o que está na folha do treino (observações têm debounce de 350 ms). */
function flushPendingOverlay() {
  try {
    flushAutoSave();
  } catch (e) {}
}

/* Ao esconder/fechar a página: primeiro a folha do treino, depois o núcleo + diário. */
function saveOnHide() {
  flushPendingOverlay();
  persistOnHide();
}

/* Baixa as fotos dos exercícios para o cache offline (no primeiro acesso após o login e, depois,
   só o que faltar). Roda em segundo plano, sem segurar a tela. */
function startImagePrecache() {
  precacheExerciseImages().then((r) => {
    if (r && r.downloaded > 0 && r.failed === 0 && r.cached === 0) showToast("Imagens dos exercícios salvas para uso offline");
  });
}

/* ============================================================
   BOOT
   ============================================================ */
export async function bootApp() {
  const app = document.getElementById("app");
  if (app) app.innerHTML = `<div class="loading">carregando…</div>`;
  await loadData();
  await migrateLegacyStorage();
  try {
    await migrateSessionsToIdb(); // histórico → IndexedDB (idempotente; não apaga a cópia antiga)
  } catch (e) {}
  await loadAvatarIntoStore();
  await refreshBackupInfo();
  await takeAutoBackup(false);
  render();
  requestPersistentStorage();
  startImagePrecache();
  if (store.data.settings.restTimerActive) {
    const rt = store.data.settings.restTimerActive;
    // descanso que acabou com o app fechado some em silêncio; pausado ou em tempo extra continua
    if (rt.paused == null && !rt.over && !store.data.settings.restOvertime && rt.endsAt <= Date.now()) {
      store.data.settings.restTimerActive = null;
      persist();
    } else {
      renderRestTimer();
    }
  }
  checkReminder();
}

/* ============================================================
   INIT
   ============================================================ */
(async function init() {
  initAudioUnlock();
  applyTheme(getThemePref());
  initRouter();
  if (!storageAvailable()) {
    store.loadFailed = true;
    store.currentUser = readSession();
    if (store.currentUser) render();
    else renderLogin();
    showToast("Armazenamento indisponível (modo privado?).");
    return;
  }
  // link "criar nova senha" do e-mail: abre a tela de nova senha antes de tudo
  store.resetCode = readResetCodeFromUrl();
  if (store.resetCode) {
    renderLogin();
  } else {
    store.currentUser = readSession();
    if (store.currentUser) {
      touchSession(true);
      if (store.currentUser.uid && store.currentUser.role !== "gestor")
        rememberAccount(store.currentUser.username, store.currentUser.uid, store.currentUser.email, store.currentUser.roles);
      setTimeout(verifyAccessInBackground, 3000); // bloqueado/sem liberação → sai (só com internet)
      store.activeTab = getTabFromHash() || "inicio";
      await bootApp();
    } else {
      renderLogin();
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && store.currentUser) saveOnHide();
    if (document.visibilityState === "visible" && store.currentUser) {
      enforceSessionExpiry();
      if (!store.currentUser) return;
      touchSession();
      checkReminder();
      renderRestTimer();
      renderHeroClock();
      syncWakeLock();
      backgroundUpdateCheck();
    }
  });
  setInterval(
    () => {
      if (store.currentUser) {
        enforceSessionExpiry();
        if (store.currentUser) checkReminder();
      }
    },
    5 * 60 * 1000
  );
  window.addEventListener("beforeunload", () => {
    if (!store.currentUser) return;
    flushPendingOverlay();
    if (sessionsMode() === "idb") {
      persistOnHide();
      return;
    }
    try {
      window.localStorage.setItem(storageKey(), JSON.stringify(store.data));
    } catch (e) {}
  });
  // no iOS o app costuma ser encerrado sem beforeunload: grava ao esconder
  window.addEventListener("pagehide", () => {
    if (store.currentUser) saveOnHide();
  });
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    if (mq.addEventListener)
      mq.addEventListener("change", () => {
        if (getThemePref() === "auto") applyTheme("auto");
      });
  }
})();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("sw.js", {
        updateViaCache: "none"
      });
      store.swRegistration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) {
        store.updateAvailable = reg;
        render();
      }
      reg.addEventListener("updatefound", () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
            store.updateAvailable = reg;
            render();
          }
        });
      });
      const btn = document.getElementById("checkUpdateBtn");
      if (btn && !btn.dataset.bound) {
        btn.dataset.bound = "1";
        btn.addEventListener("click", checkForUpdate);
      }
      setTimeout(backgroundUpdateCheck, 2500);
    } catch (e) {}
  });
  navigator.serviceWorker.addEventListener("controllerchange", reloadOnce);
}
