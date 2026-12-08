/* ============================================================
   Provedor de conta (v10.5): ponte entre o app e o Firebase.

   - O SDK do Firebase (firebase-impl.js) só é baixado quando algo precisa
     dele (login, senha, backup na conta). Abrir o app com a sessão já salva
     não depende dele — o app continua abrindo offline.
   - Nos testes (Node/JSDOM), window.__MT_FAKE_AUTH__ substitui o Firebase
     por um provedor falso com as mesmas funções.
   ============================================================ */

let implPromise = null;

export function loadProvider() {
  if (typeof window !== "undefined" && window.__MT_FAKE_AUTH__) return Promise.resolve(window.__MT_FAKE_AUTH__);
  if (!implPromise)
    implPromise = import("./firebase-impl.js").catch((e) => {
      implPromise = null; // sem rede na primeira vez: tenta de novo depois
      throw Object.assign(new Error("offline"), { code: "app/offline", cause: e });
    });
  return implPromise;
}

/* Mensagem em português para os erros do Firebase (code "auth/..."). */
export function authErrorMessage(e) {
  const code = (e && e.code) || "";
  const MAP = {
    "auth/invalid-email": "E-mail inválido.",
    "auth/missing-email": "Digite seu e-mail.",
    "auth/missing-password": "Digite sua senha.",
    "auth/invalid-credential": "E-mail ou senha inválidos.",
    "auth/wrong-password": "Senha incorreta.",
    "auth/user-not-found": "E-mail ou senha inválidos.",
    "auth/user-disabled": "Esta conta foi desativada. Fale com seu treinador.",
    "auth/too-many-requests": "Muitas tentativas. Espere alguns minutos e tente de novo.",
    "auth/network-request-failed": "Sem conexão. Verifique a internet e tente de novo.",
    "auth/weak-password": "Senha fraca: use pelo menos 6 caracteres.",
    "auth/password-does-not-meet-requirements": "A senha não atende aos requisitos de segurança.",
    "auth/requires-recent-login": "Por segurança, entre de novo e repita a operação.",
    "auth/expired-action-code": "Este link expirou. Peça um novo em “Esqueci minha senha”.",
    "auth/invalid-action-code": "Este link já foi usado ou não é válido. Peça um novo.",
    "permission-denied": "Sem permissão no banco de dados. Confira as regras do Firestore.",
    unavailable: "Sem conexão com o servidor. Tente de novo.",
    "app/offline": "Sem conexão. Verifique a internet e tente de novo.",
    "app/no-user": "Entre com seu e-mail para usar esta função.",
    "app/partial-backup": "O backup na conta está incompleto. Envie um novo.",
    "auth/email-already-in-use": "Já existe uma conta com esse e-mail.",
    "auth/operation-not-allowed": "Cadastro por e-mail desativado no Firebase (Authentication → Configurações → Ações do usuário).",
    "app/no-access": "Seu acesso ainda não foi liberado. Fale com seu treinador.",
    "app/blocked": "Seu acesso está bloqueado. Fale com seu treinador."
  };
  return MAP[code] || MAP[code.replace(/^firestore\//, "")] || "Não foi possível concluir. Tente de novo.";
}

export const MIN_PASSWORD = 6;
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || "").trim());

/* Primeiro gestor do app (também precisa estar nas regras do Firestore — ver README).
   Os demais gestores são marcados no painel de gestão. */
export const GESTOR_INICIAL = "williamadrianodantas@gmail.com";
