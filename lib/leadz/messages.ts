/**
 * The line a person reads after a prompt was sent to LeadZ. Client-safe (no
 * server imports), shared by the Library and the Editor.
 */
export type LeadzSyncResult =
  | { ok: true; resultado: string; leadz_version: number; aviso: { codigo: string; mensaje: string } | null }
  | { ok: false; codigo: string; mensaje: string };

export function leadzSyncMessage(r: LeadzSyncResult): string {
  if (r.ok) {
    if (r.aviso?.codigo === "editado_en_crm") {
      return r.resultado === "actualizado"
        ? `Enviado a LeadZ como v${r.leadz_version}. Alguien lo había editado en LeadZ; esta versión lo reemplazó.`
        : `LeadZ ya tenía la v${r.leadz_version}, pero alguien la editó allá y la edición sigue. Promueve de nuevo para reemplazarla.`;
    }
    return `Enviado a LeadZ como v${r.leadz_version}.`;
  }
  return `No se envió a LeadZ: ${r.mensaje}`;
}
