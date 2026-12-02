/**
 * The LeadZ hub connection (migration 034): URL and key.
 *
 * Singleton row like google-chat-settings.ts, but this one holds a secret:
 * the key is encrypted with lib/crypto.ts, like n8n connections, and only
 * `getLeadzCreds` ever decrypts it, for server-side calls in lib/leadz.
 */
import { getSupabase } from "../supabase";
import { encrypt, decrypt } from "../crypto";
import type { LeadzCreds } from "../leadz/client";

export type LeadzSettings = {
  base_url: string;
  /** "••••abcd", or null when no key is saved. */
  api_key_masked: string | null;
  updated_at: string | null;
};

const DEFAULT_BASE_URL = "https://hooks.zebraos.mx/v1/prompt-studio";

async function readRow(): Promise<{ base_url: string; api_key_encrypted: string | null; updated_at: string | null }> {
  const { data, error } = await getSupabase()
    .from("leadz_settings")
    .select("base_url, api_key_encrypted, updated_at")
    .eq("id", true)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer la conexión de LeadZ: ${error.message}`);
  return data ?? { base_url: DEFAULT_BASE_URL, api_key_encrypted: null, updated_at: null };
}

function mask(encrypted: string | null): string | null {
  if (!encrypted) return null;
  try {
    return `••••${decrypt(encrypted).slice(-4)}`;
  } catch {
    // Saved but undecryptable (KEY_ENCRYPTION_SECRET rotated).
    return "•••• (no legible)";
  }
}

export async function getLeadzSettings(): Promise<LeadzSettings> {
  const row = await readRow();
  return { base_url: row.base_url, api_key_masked: mask(row.api_key_encrypted), updated_at: row.updated_at };
}

/** The key is only rewritten when a new one is sent. */
export async function updateLeadzSettings(patch: { base_url?: string; api_key?: string }): Promise<LeadzSettings> {
  const update: Record<string, unknown> = {};
  if (patch.base_url !== undefined) update.base_url = patch.base_url;
  if (patch.api_key !== undefined) update.api_key_encrypted = encrypt(patch.api_key);
  const { data, error } = await getSupabase()
    .from("leadz_settings")
    .update(update)
    .eq("id", true)
    .select("base_url, api_key_encrypted, updated_at")
    .single();
  if (error) throw new Error(`No se pudo guardar la conexión de LeadZ: ${error.message}`);
  return { base_url: data.base_url, api_key_masked: mask(data.api_key_encrypted), updated_at: data.updated_at };
}

/** Server-side only. Null when no key is saved. Throws if it cannot be decrypted. */
export async function getLeadzCreds(): Promise<LeadzCreds | null> {
  const row = await readRow();
  if (!row.api_key_encrypted) return null;
  return { baseUrl: row.base_url, apiKey: decrypt(row.api_key_encrypted) };
}
