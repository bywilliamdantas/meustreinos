/* ============================================================
   FOTOS DE PROGRESSO (v10.10)
   Ficam só no IndexedDB deste aparelho (comprimidas em JPEG ~1080px).
   Não vão para o backup na nuvem nem para o arquivo exportado: fotos
   pesam e são pessoais. Por isso a tela avisa isso ao usuário.
   ============================================================ */
import { userId } from "../config.js";
import { store } from "../store.js";
import { ST_PHOTOS, idbDelete, idbPut, runTx } from "./idb.js";

export const PHOTO_MAX_PX = 1080;

export function listPhotos(user = userId()) {
  return runTx(ST_PHOTOS, "readonly", (s) => {
    const r = s.index("user").getAll(user);
    return () => sortPhotos(r.result || []);
  });
}

/* mais antiga primeiro; no mesmo dia, pela hora em que foi adicionada */
export function sortPhotos(list) {
  return list.slice().sort((a, b) => (a.date === b.date ? String(a.createdAt).localeCompare(String(b.createdAt)) : a.date < b.date ? -1 : 1));
}

export function newPhotoId() {
  return "ph" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export async function addPhoto(date, dataUrl, user = userId()) {
  const rec = { id: newPhotoId(), user, date, dataUrl, createdAt: new Date().toISOString() };
  await idbPut(ST_PHOTOS, rec);
  return rec;
}

export function deletePhoto(id) {
  return idbDelete(ST_PHOTOS, id);
}

/* store.photos: null = ainda não carregou; [] = carregou e não há fotos; "erro" = IndexedDB indisponível */
export async function loadPhotosIntoStore() {
  try {
    store.photos = await listPhotos();
  } catch (e) {
    store.photos = "erro";
  }
  return store.photos;
}
