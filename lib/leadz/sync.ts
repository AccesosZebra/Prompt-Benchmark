/**
 * Sends a version's prompt to the client's LeadZ instance (Sprint 19).
 *
 * The version number LeadZ gets is ours, per client (clients.leadz_prompt_version),
 * not the Studio's "v1.3": LeadZ wants an integer that grows on every publish,
 * and promoting an older Studio version must still arrive as a NEW version
 * there. So every send is `counter + 1`, and the counter only moves when LeadZ
 * accepts it. A retry after a lost answer reuses the same number, which LeadZ
 * answers with `sin_cambios` (it never writes twice).
 *
 * `prompt_id` is the client's id: stable, and it fits LeadZ's pattern.
 */
import { getLeadzCreds } from "../db/leadz-settings";
import { logLeadzSyncEvent } from "../db/leadz-sync-events";
import { updateClient, type Client } from "../db/clients";
import { putPrompt, type LeadzResult, type PutPromptData } from "./client";
import { nextStep } from "./next-step";

export type LeadzSyncOutcome =
  | {
      ok: true;
      resultado: "actualizado" | "sin_cambios";
      leadz_version: number;
      aviso: { codigo: string; mensaje: string } | null;
    }
  | { ok: false; codigo: string; mensaje: string; leadz_version: number | null };

// shortcut: one quick retry inside the request instead of LeadZ's suggested
// 2 s / 10 s / 60 s / 5 min / 30 min ladder, which needs a job queue. Upgrade
// if real syncs fail on transient errors often enough to matter.
const RETRY_DELAY_MS = 2_000;

export async function syncVersionToLeadz(
  client: Client,
  version: { id: string; content: string },
): Promise<LeadzSyncOutcome> {
  const instanceId = client.leadz_instance_id;
  const log = (o: LeadzSyncOutcome) =>
    logLeadzSyncEvent({
      client_id: client.id,
      version_id: version.id,
      instance_id: instanceId,
      leadz_version: o.leadz_version,
      status: o.ok ? "success" : "error",
      resultado: o.ok ? o.resultado : null,
      codigo: o.ok ? null : o.codigo,
      mensaje: o.ok ? (o.aviso?.mensaje ?? null) : o.mensaje,
      aviso: o.ok ? (o.aviso?.codigo ?? null) : null,
    });

  if (!instanceId) {
    const o: LeadzSyncOutcome = { ok: false, codigo: "sin_instancia", mensaje: "Elige la instancia de LeadZ en la ficha del cliente.", leadz_version: null };
    await log(o);
    return o;
  }
  const creds = await getLeadzCreds();
  if (!creds) {
    const o: LeadzSyncOutcome = { ok: false, codigo: "sin_llave", mensaje: "Falta configurar la llave de LeadZ en Ajustes.", leadz_version: null };
    await log(o);
    return o;
  }

  let sent = client.leadz_prompt_version + 1;
  const done = { retried: false, bumped: false };
  let r: LeadzResult<PutPromptData>;
  for (;;) {
    r = await putPrompt(creds, instanceId, { contenido: version.content, prompt_id: client.id, version: sent });
    if (r.ok) break;
    const step = nextStep(r.error, sent, done);
    if (step.action === "stop") break;
    if (step.action === "retry") {
      done.retried = true;
      await new Promise((res) => setTimeout(res, RETRY_DELAY_MS));
    } else {
      done.bumped = true;
    }
    sent = step.version;
  }

  if (!r.ok) {
    const o: LeadzSyncOutcome = { ok: false, codigo: r.error.codigo, mensaje: r.error.mensaje, leadz_version: sent };
    await log(o);
    return o;
  }

  const accepted = r.data.vinculo?.version ?? sent;
  await updateClient(client.id, { leadz_prompt_version: accepted });
  const o: LeadzSyncOutcome = { ok: true, resultado: r.data.resultado, leadz_version: accepted, aviso: r.data.aviso ?? null };
  await log(o);
  return o;
}
