import { NextRequest, NextResponse } from "next/server";

import { getClient } from "@/lib/db/clients";
import { getLeadzCreds } from "@/lib/db/leadz-settings";
import { getPrompt } from "@/lib/leadz/client";
import { handleError, jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * What LeadZ holds for this client's instance right now: whether the prompt
 * is still linked to us and whether someone edited it in LeadZ's console
 * since the last sync. The prompt text itself is left out until the diff view
 * exists (it is up to 120 000 characters nobody reads yet).
 */
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const client = await getClient(id);
    if (!client) return jsonError("Cliente no encontrado.", 404);
    if (client.crm !== "leadz" || !client.leadz_instance_id) return NextResponse.json({ vinculo: null, prompt: null });
    const creds = await getLeadzCreds();
    if (!creds) return jsonError("Falta configurar la llave de LeadZ en Ajustes.", 400);
    const r = await getPrompt(creds, client.leadz_instance_id);
    if (!r.ok) return NextResponse.json({ error: r.error.mensaje, codigo: r.error.codigo }, { status: 502 });
    return NextResponse.json({
      vinculo: r.data.vinculo,
      prompt: r.data.prompt ? { origen: r.data.prompt.origen, at: r.data.prompt.at } : null,
    });
  } catch (err) {
    return handleError(err);
  }
}
