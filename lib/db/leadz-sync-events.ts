/**
 * The log of every prompt sent to LeadZ (migration 034), good or bad. What the
 * client's LeadZ card reads to show the last sync and its error.
 */
import { getSupabase } from "../supabase";

export type LeadzSyncEvent = {
  id: string;
  client_id: string | null;
  version_id: string | null;
  instance_id: string | null;
  leadz_version: number | null;
  status: "success" | "error";
  resultado: string | null;
  codigo: string | null;
  mensaje: string | null;
  aviso: string | null;
  created_at: string;
};

export async function logLeadzSyncEvent(
  input: Omit<LeadzSyncEvent, "id" | "created_at">,
): Promise<void> {
  const { error } = await getSupabase().from("leadz_sync_events").insert(input);
  // Logging must never break the sync itself.
  if (error) console.error(`No se pudo registrar el evento de LeadZ: ${error.message}`);
}

export async function listLeadzSyncEvents(clientId: string, limit = 10): Promise<LeadzSyncEvent[]> {
  const { data, error } = await getSupabase()
    .from("leadz_sync_events")
    .select("*")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`No se pudo leer el historial de LeadZ: ${error.message}`);
  return (data ?? []) as LeadzSyncEvent[];
}
