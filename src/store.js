import { SCHEMA_VERSION } from "./data/constants.js";

export const store = {
  currentUser: null,
  authError: "",
  authBusy: false,
  loginUser: "",
  loginMode: null,
  activeTab: "inicio",
  treinosView: "list",
  treinosFilter: "all",
  treinosReorder: false,
  exMoreOpen: null,
  treinosEditKey: null,
  perfilOpen: false,
  perfilEditingName: false,
  perfilEditData: false, // v10.7: formulário "Meus dados" aberto no Perfil
  dadosBackupOpen: false,
  resetCode: null, // v10.5: código do link "nova senha" do e-mail (?mode=resetPassword&oobCode=…)
  linkPending: null,
  rolePending: null,
  forgotMode: false,
  historyView: "mes", // v10.7: Histórico "Por mês" | "Todos"
  historyAllLimit: 30, // v10.7: tela "Recuperar senha"
  gestorList: null,
  gestorFilter: "todos",
  gestorQuery: "",
  gestorOpen: null,
  gestorAddOpen: false, // v10.6: conta aluno+gestor esperando escolher como entrar // v10.5: primeiro login por e-mail esperando escolher o perfil do aparelho
  authInfo: "",
  ajustesSection: null, // v10.4: subtela aberta em Ajustes ("conta" | "treino" | "aparencia" | "sobre")
  data: {
    order: ["A", "B", "C"],
    workouts: {
      A: {
        name: "Treino A",
        exercises: []
      },
      B: {
        name: "Treino B",
        exercises: []
      },
      C: {
        name: "Treino C",
        exercises: []
      }
    },
    extras: [], // v10.9: treinos avulsos (fora do ciclo)
    sessions: {},
    body: [],
    schemaVersion: SCHEMA_VERSION,
    activeSession: {
      letter: null,
      state: "idle",
      elapsedMs: 0,
      startedAt: null,
      startedDate: null
    },
    settings: {
      reminder: {
        enabled: false,
        time: "18:00",
        lastNotifiedDate: null
      },
      lastBackupAt: null,
      backupEvery: 7,
      backupSnoozedUntil: null,
      workoutsCollapsed: false,
      collapsedSections: {},
      restDuration: 90,
      weekStartsMonday: false,
      weeklyGoal: null,
      restTimerActive: null,
      unit: "kg",
      keepAwake: true,
      beepEnabled: true,
      restTimerExpanded: false,
      restCountdownBeeps: true,
      restOvertime: false,
      avatarUrl: null,
      displayName: ""
    }
  },
  loadFailed: false,
  saveInFlight: false,
  exIdCounter: 1,
  restCounter: 1,
  overlay: null,
  updateAvailable: null,
  swRegistration: null,
  historyMonth: new Date(),
  historyExpanded: false,
  restTimerInterval: null,
  sheetClockInterval: null,
  heroClockInterval: null,
  toastTimer: undefined,
  wakeLock: null,
  storagePersisted: null,
  avatarUrl: null,
  photos: null, // v10.10: fotos de progresso (IndexedDB, só neste aparelho)
  backupCount: 0,
  backupList: [],
  autoBackupError: null,
  autoBackupWarned: false,
  storageUsage: null,
  storageUsageAt: 0,
  statsRange: 30,
  _libGroupMap: null,
  autoSaveTimer: null,
  updateBusy: false,
  reloadingForUpdate: false,
  lastBgCheck: 0
};

store.historyMonth.setDate(1);

store.historyMonth.setHours(0, 0, 0, 0);
