/**
 * Run with: node --test --experimental-strip-types lib/leadz/next-step.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { nextStep } from "./next-step.ts";

const fresh = { retried: false, bumped: false };
const err = (codigo: string, status: number | null, version_actual?: number) => ({
  codigo,
  status,
  mensaje: codigo,
  ...(version_actual !== undefined ? { version_actual } : {}),
});

test("502 and network errors retry once with the same number", () => {
  assert.deepEqual(nextStep(err("instancia_no_contesto", 502), 4, fresh), { action: "retry", version: 4 });
  assert.deepEqual(nextStep(err("red", null), 4, fresh), { action: "retry", version: 4 });
  assert.deepEqual(nextStep(err("red", null), 4, { retried: true, bumped: false }), { action: "stop" });
});

test("timeout and 429 are not retried inside the request", () => {
  assert.deepEqual(nextStep(err("timeout", null), 4, fresh), { action: "stop" });
  assert.deepEqual(nextStep(err("demasiadas_peticiones", 429), 4, fresh), { action: "stop" });
});

test("an older or reused number jumps past what LeadZ holds, once", () => {
  assert.deepEqual(nextStep(err("version_vieja", 409, 7), 1, fresh), { action: "bump", version: 8 });
  assert.deepEqual(nextStep(err("version_en_uso", 409, 3), 3, fresh), { action: "bump", version: 4 });
  assert.deepEqual(nextStep(err("version_vieja", 409, 7), 8, { retried: false, bumped: true }), { action: "stop" });
});

test("errors that repeating cannot fix stop", () => {
  for (const c of ["no_autorizado", "instancia_sin_agente", "instancia_inexistente", "contenido_muy_largo", "no_configurado"]) {
    assert.deepEqual(nextStep(err(c, 400), 1, fresh), { action: "stop" });
  }
});
