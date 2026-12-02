import { NextResponse } from "next/server";

import { getLeadzCreds } from "@/lib/db/leadz-settings";
import { listInstancias } from "@/lib/leadz/client";
import { handleError, jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Probes the saved LeadZ connection with GET /instancias, which needs a valid
 * key and says how many instances have the agent on. LeadZ's own message is
 * passed through on failure (401 bad key, 503 integration off in LeadZ).
 */
export async function POST() {
  try {
    const creds = await getLeadzCreds();
    if (!creds) return jsonError("Falta guardar la llave de LeadZ.", 400);
    const r = await listInstancias(creds);
    if (!r.ok) return jsonError(r.error.mensaje, 502);
    return NextResponse.json({
      ok: true,
      instancias: r.data.instancias.length,
      sin_respuesta: r.data.sin_respuesta.length,
    });
  } catch (err) {
    return handleError(err);
  }
}
