import { NextRequest, NextResponse } from "next/server";

import { getLeadzCreds } from "@/lib/db/leadz-settings";
import { listInstancias, type ListInstanciasData } from "@/lib/leadz/client";
import { handleError, jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

/** LeadZ asks each instance, so the list takes up to ~8 s; the docs ask for a
 *  one minute cache. In memory, per server instance, which is enough for that.
 *  `?fresh=1` skips it. */
let cache: { at: number; data: ListInstanciasData } | null = null;
const TTL_MS = 60_000;

export async function GET(req: NextRequest) {
  try {
    const fresh = req.nextUrl.searchParams.get("fresh") === "1";
    if (!fresh && cache && Date.now() - cache.at < TTL_MS) return NextResponse.json(cache.data);
    const creds = await getLeadzCreds();
    if (!creds) return jsonError("Falta configurar la llave de LeadZ en Ajustes.", 400);
    const r = await listInstancias(creds);
    if (!r.ok) return jsonError(r.error.mensaje, 502);
    cache = { at: Date.now(), data: r.data };
    return NextResponse.json(r.data);
  } catch (err) {
    return handleError(err);
  }
}
