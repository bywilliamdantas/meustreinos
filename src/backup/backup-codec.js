/* Compressão do backup na conta (v10.5): JSON → gzip (se o navegador tiver CompressionStream) → base64,
   dividido em partes que cabem num documento do Firestore (limite de 1 MiB). Funções puras, testadas em
   tests/backup-codec.test.mjs. */
export const PART_CHARS = 700000;

export function splitParts(b64, size = PART_CHARS) {
  const parts = [];
  for (let i = 0; i < b64.length; i += size) parts.push(b64.slice(i, i + size));
  return parts.length ? parts : [""];
}

export async function gzipBase64(text) {
  if (typeof CompressionStream === "undefined") return { gzip: false, b64: utf8ToB64(text) };
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  return { gzip: true, b64: bytesToB64(buf) };
}

export async function gunzipBase64(b64, gzip) {
  if (!gzip) return b64ToUtf8(b64);
  const bytes = b64ToBytes(b64);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

function bytesToB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const utf8ToB64 = (text) => bytesToB64(new TextEncoder().encode(text));
const b64ToUtf8 = (b64) => new TextDecoder().decode(b64ToBytes(b64));

