import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getClient, updateClient } from "@/lib/db/clients";
import { getLeadzCreds } from "@/lib/db/leadz-settings";
import { deleteVinculo } from "@/lib/leadz/client";
import { handleError, jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** The slug pattern from LeadZ's openapi.yaml. Null removes the instance. */
const schema = z.object({
  instance_id: z
    .string()
    .regex(/^[a-z0-9-]{2,24}$/, "Instancia de LeadZ no válida.")
    .nullable(),
});

/**
 * Picks, changes or removes a LeadZ client's instance.
 *
 * Leaving an instance unlinks it in LeadZ (DELETE /vinculo): its prompt stays
 * as it is, and its console stops saying it is synced with Prompt Studio. That
 * call is best effort: if LeadZ does not answer, the change still goes through
 * and the response carries `aviso`, because being stuck on an instance we want
 * to leave is worse than a stale "synced" line over there.
 *
 * Any change resets the version counter: a new instance starts at v1 (and if
 * it already holds a higher version of this prompt, the sync bumps past it).
 */
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const client = await getClient(id);
    if (!client) return jsonError("Cliente no encontrado.", 404);
    if (client.crm !== "leadz") return jsonError("Este cliente no usa LeadZ.", 400);
    const { instance_id } = schema.parse(await req.json());
    if (instance_id === client.leadz_instance_id) return NextResponse.json({ client });

    let aviso: string | null = null;
    if (client.leadz_instance_id) {
      const creds = await getLeadzCreds();
      const r = creds ? await deleteVinculo(creds, client.leadz_instance_id) : null;
      if (!r) {
        aviso = `No se desvinculó ${client.leadz_instance_id} en LeadZ: falta la llave en Ajustes.`;
      } else if (!r.ok && r.error.codigo !== "instancia_inexistente") {
        // An instance that no longer exists has nothing left to unlink.
        aviso = `No se pudo desvincular ${client.leadz_instance_id} en LeadZ: ${r.error.mensaje}`;
      }
    }
    const updated = await updateClient(id, { leadz_instance_id: instance_id, leadz_prompt_version: 0 });
    return NextResponse.json({ client: updated, aviso });
  } catch (err) {
    return handleError(err);
  }
}
