import { NextRequest, NextResponse } from "next/server";
import { promoteToProduction } from "@/lib/db/versions";
import { getClient } from "@/lib/db/clients";
import { syncVersionToLeadz } from "@/lib/leadz/sync";
import { handleError } from "@/lib/http";

type Params = { params: Promise<{ id: string }> };

/**
 * Marks the version as production. For a LeadZ client it also sends the
 * prompt to its instance, here on the server, so every place that promotes
 * (Library, Editor) publishes the same way. The promotion is already saved by
 * then: a LeadZ failure comes back in `leadz`, never as a failed promote.
 */
export async function POST(_req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const version = await promoteToProduction(id);
    const client = await getClient(version.client_id);
    if (client?.crm !== "leadz") return NextResponse.json(version);
    const leadz = await syncVersionToLeadz(client, { id: version.id, content: version.content });
    return NextResponse.json({ ...version, leadz });
  } catch (err) {
    return handleError(err);
  }
}
