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
  return `No se envió a LeadZ. ${leadzErrorHint(r.codigo, r.mensaje)}`;
}

/** What to do about each LeadZ error, from the integration guide's table.
 *  Falls back to LeadZ's own message, which is already in Spanish. */
const HINTS: Record<string, string> = {
  sin_instancia: "Elige la instancia de LeadZ de este cliente.",
  sin_llave: "Falta configurar la llave de LeadZ en Ajustes.",
  no_autorizado: "La llave de LeadZ no es válida o se rotó. Revísala en Ajustes.",
  no_configurado: "La integración está apagada en LeadZ. Avisa a quien administra LeadZ.",
  instancia_inexistente: "Esa instancia ya no existe en LeadZ. Elige otra.",
  instancia_sin_agente: "La instancia tiene el agente apagado. Enciéndelo en LeadZ (Módulos, Agente conversacional) y reintenta.",
  instancia_rechazo: "La instancia rechazó la petición; puede que aún no tenga esta integración. Avisa a quien administra LeadZ.",
  demasiadas_peticiones: "LeadZ recibió demasiadas peticiones. Espera un minuto y reintenta.",
  instancia_no_contesto: "La instancia no contestó. Reintenta en un momento.",
  timeout: "LeadZ no contestó a tiempo. Reintenta en un momento.",
  red: "No se pudo conectar con LeadZ. Reintenta en un momento.",
};

export function leadzErrorHint(codigo: string | null, mensaje: string | null): string {
  return (codigo && HINTS[codigo]) || mensaje || "Error desconocido de LeadZ.";
}
