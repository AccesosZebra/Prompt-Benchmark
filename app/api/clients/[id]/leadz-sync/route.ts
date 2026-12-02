import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getClient } from "@/lib/db/clients";
import { listLeadzSyncEvents } from "@/lib/db/leadz-sync-events";
import { syncVersionToLeadz } from "@/lib/leadz/sync";
import { handleError, jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const schema = z.object({ version_id: z.string().uuid("version_id debe ser un UUID válido.") });

/** The last sends to LeadZ, newest first. */
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    return NextResponse.json(await listLeadzSyncEvents(id));
  } catch (err) {
    return handleError(err);
  }
}

/** Sends one of the client's versions to LeadZ again: the "Reintentar" path.
 *  Promoting already sends on its own (api/versions/[id]/promote). */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const { version_id } = schema.parse(await req.json());
    const client = await getClient(id);
    if (!client) return jsonError("Cliente no encontrado.", 404);
    if (client.crm !== "leadz") return jsonError("Este cliente no usa LeadZ.", 400);
    const version = client.versions.find((v) => v.id === version_id);
    if (!version) return jsonError("La versión no es de este cliente.", 404);
    return NextResponse.json(await syncVersionToLeadz(client, { id: version.id, content: version.content ?? "" }));
  } catch (err) {
    return handleError(err);
  }
}
