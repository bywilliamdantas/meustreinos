// Backup na conta (v10.5): compressão + base64 + partes, ida e volta sem perder nada.
import test from "node:test";
import assert from "node:assert/strict";
import { gunzipBase64, gzipBase64, PART_CHARS, splitParts } from "../src/backup/backup-codec.js";

const sample = JSON.stringify({
  order: ["A", "B"],
  workouts: { A: { name: "Peito e tríceps — ação", exercises: [] } },
  sessions: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`2026-01-${i}`, [{ id: "s" + i, letter: "A", log: { e1: [{ weight: 40.5, reps: 10, done: true }] } }]]))
});

test("gzip + base64: ida e volta idêntica (acentos incluídos) e bem menor", async () => {
  const { gzip, b64 } = await gzipBase64(sample);
  assert.equal(gzip, true);
  assert.ok(b64.length < sample.length / 3, `${b64.length} vs ${sample.length}`);
  assert.equal(await gunzipBase64(b64, gzip), sample);
});

test("sem CompressionStream (navegador antigo): só base64, ida e volta idêntica", async () => {
  const CS = globalThis.CompressionStream;
  globalThis.CompressionStream = undefined;
  try {
    const { gzip, b64 } = await gzipBase64(sample);
    assert.equal(gzip, false);
    assert.equal(await gunzipBase64(b64, gzip), sample);
  } finally {
    globalThis.CompressionStream = CS;
  }
});

test("partes: cada uma cabe num documento do Firestore e juntas refazem o texto", () => {
  const big = "x".repeat(PART_CHARS * 2 + 5);
  const parts = splitParts(big);
  assert.equal(parts.length, 3);
  assert.ok(parts.every((p) => p.length <= PART_CHARS));
  assert.ok(PART_CHARS * 1.0 < 1048576 - 1000); // < 1 MiB por documento, com folga
  assert.equal(parts.join(""), big);
  assert.deepEqual(splitParts(""), [""]);
});
