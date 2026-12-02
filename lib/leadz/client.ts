/**
 * Client for the LeadZ hub's Prompt Studio API (Sprint 20).
 *
 * Server-side only: it carries the plaintext key. Every call goes from our
 * server to the hub (the API has no CORS on purpose). Contract in the LeadZ
 * repo's prompt-studio-integration docs (API.md, openapi.yaml).
 *
 * Calls never throw: they return `{ ok: false, error }` with LeadZ's own stable
 * `codigo`, because the sync logic branches on it (retry a 502, bump the
 * version on a 409, stop on a 401). Network failures and timeouts get codes of
 * ours, `red` and `timeout`, with `status: null`.
 */

export type LeadzCreds = { baseUrl: string; apiKey: string };

export type LeadzVinculo = {
  vinculado: boolean;
  prompt_id: string;
  version: number;
  sincronizado_at: string;
  editado_en_crm: boolean;
} | null;

export type LeadzInstancia = { id: string; nombre: string };

export type LeadzError = {
  /** HTTP status, or null when no response arrived. */
  status: number | null;
  codigo: string;
  mensaje: string;
  /** Only on version_vieja and version_en_uso. */
  version_actual?: number;
};

export type LeadzResult<T> = { ok: true; data: T } | { ok: false; error: LeadzError };

export type ListInstanciasData = {
  instancias: (LeadzInstancia & { vinculado: boolean; vinculo: LeadzVinculo })[];
  sin_respuesta: LeadzInstancia[];
};

export type GetPromptData = {
  instancia: LeadzInstancia;
  prompt: { contenido: string; origen: "prompt_studio" | "manual"; at: string | null } | null;
  vinculo: LeadzVinculo;
};

export type PutPromptData = {
  instancia: LeadzInstancia;
  resultado: "actualizado" | "sin_cambios";
  vinculo: LeadzVinculo;
  aviso?: { codigo: string; mensaje: string };
};

export type DeleteVinculoData = {
  instancia: LeadzInstancia;
  resultado: "desvinculado" | "sin_vinculo";
  vinculo: LeadzVinculo;
};

/** The docs ask for 30 s per request. */
const TIMEOUT_MS = 30_000;

async function request<T>(
  creds: LeadzCreds,
  method: "GET" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<LeadzResult<T>> {
  const url = `${creds.baseUrl.replace(/\/+$/, "")}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${creds.apiKey}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      return { ok: false, error: { status: null, codigo: "timeout", mensaje: "LeadZ no contestó en 30 segundos." } };
    }
    return { ok: false, error: { status: null, codigo: "red", mensaje: "No se pudo conectar con LeadZ." } };
  }

  let json: any = null;
  try {
    json = await res.json();
  } catch {
    // Not JSON: a proxy page, an outage. Handled below by the shape check.
  }

  if (res.ok && json?.ok === true) {
    const { ok: _ok, ...data } = json;
    return { ok: true, data: data as T };
  }
  const e = json?.error;
  if (e && typeof e.codigo === "string") {
    return {
      ok: false,
      error: {
        status: res.status,
        codigo: e.codigo,
        mensaje: typeof e.mensaje === "string" ? e.mensaje : e.codigo,
        ...(typeof e.version_actual === "number" ? { version_actual: e.version_actual } : {}),
      },
    };
  }
  return {
    ok: false,
    error: { status: res.status, codigo: "respuesta_invalida", mensaje: `LeadZ contestó ${res.status} sin el formato esperado.` },
  };
}

const instancePath = (id: string) => `/instancias/${encodeURIComponent(id)}`;

export function listInstancias(creds: LeadzCreds) {
  return request<ListInstanciasData>(creds, "GET", "/instancias");
}

export function getPrompt(creds: LeadzCreds, instanceId: string) {
  return request<GetPromptData>(creds, "GET", `${instancePath(instanceId)}/prompt`);
}

export function putPrompt(
  creds: LeadzCreds,
  instanceId: string,
  body: { contenido: string; prompt_id: string; version: number },
) {
  return request<PutPromptData>(creds, "PUT", `${instancePath(instanceId)}/prompt`, body);
}

export function deleteVinculo(creds: LeadzCreds, instanceId: string) {
  return request<DeleteVinculoData>(creds, "DELETE", `${instancePath(instanceId)}/vinculo`);
}
