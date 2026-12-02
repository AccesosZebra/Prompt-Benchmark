/**
 * Tests for lib/leadz/client.ts with a stubbed fetch: no call reaches LeadZ.
 * Run with: node --test --experimental-strip-types lib/leadz/client.test.ts
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";

import { listInstancias, putPrompt, deleteVinculo } from "./client.ts";

const creds = { baseUrl: "https://hub.example/v1/prompt-studio/", apiKey: "ps_test_key_1234567890" };
const realFetch = globalThis.fetch;
let calls: { url: string; init: RequestInit }[] = [];

function stub(respond: () => Response | Promise<Response>) {
  calls = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond();
  }) as typeof fetch;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => {
  globalThis.fetch = realFetch;
});

test("success strips ok and sends the bearer key to the right url", async () => {
  stub(() => json(200, { ok: true, instancias: [{ id: "clinica-norte", nombre: "Clínica Norte", vinculado: false, vinculo: null }], sin_respuesta: [] }));
  const r = await listInstancias(creds);
  assert.equal(r.ok, true);
  assert.equal(r.ok && r.data.instancias[0].id, "clinica-norte");
  assert.equal(calls[0].url, "https://hub.example/v1/prompt-studio/instancias");
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, `Bearer ${creds.apiKey}`);
});

test("PUT sends the json body and encodes the instance id", async () => {
  stub(() => json(200, { ok: true, instancia: { id: "a", nombre: "A" }, resultado: "actualizado", vinculo: null }));
  await putPrompt(creds, "a/b", { contenido: "hola", prompt_id: "p1", version: 3 });
  assert.equal(calls[0].init.method, "PUT");
  assert.equal(calls[0].url, "https://hub.example/v1/prompt-studio/instancias/a%2Fb/prompt");
  assert.deepEqual(JSON.parse(calls[0].init.body as string), { contenido: "hola", prompt_id: "p1", version: 3 });
});

test("401 comes back with LeadZ's codigo", async () => {
  stub(() => json(401, { ok: false, error: { codigo: "no_autorizado", mensaje: "Llave inválida." } }));
  const r = await listInstancias(creds);
  assert.deepEqual(r, { ok: false, error: { status: 401, codigo: "no_autorizado", mensaje: "Llave inválida." } });
});

test("409 keeps version_actual", async () => {
  stub(() => json(409, { ok: false, error: { codigo: "version_vieja", mensaje: "x", version_actual: 8 } }));
  const r = await putPrompt(creds, "a", { contenido: "x", prompt_id: "p", version: 7 });
  assert.equal(!r.ok && r.error.version_actual, 8);
  assert.equal(!r.ok && r.error.codigo, "version_vieja");
});

test("timeout and network errors get our own codes", async () => {
  stub(() => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" })));
  const t = await deleteVinculo(creds, "a");
  assert.equal(!t.ok && t.error.codigo, "timeout");
  assert.equal(!t.ok && t.error.status, null);

  stub(() => Promise.reject(new TypeError("fetch failed")));
  const n = await deleteVinculo(creds, "a");
  assert.equal(!n.ok && n.error.codigo, "red");
});

test("a non-json error page is respuesta_invalida", async () => {
  stub(() => new Response("<html>502</html>", { status: 502 }));
  const r = await listInstancias(creds);
  assert.equal(!r.ok && r.error.codigo, "respuesta_invalida");
  assert.equal(!r.ok && r.error.status, 502);
});
