"use client";

import { useCallback, useEffect, useState } from "react";
import { IconRefresh, IconSend } from "@tabler/icons-react";
import { Button } from "@/components/ui/Button";
import { InfoHint } from "@/components/ui/InfoHint";
import type { LeadzSyncEvent } from "@/lib/db/leadz-sync-events";
import { leadzErrorHint, leadzSyncMessage } from "@/lib/leadz/messages";

type Instancia = {
  id: string;
  nombre: string;
  vinculo?: { vinculado: boolean; version: number } | null;
};

/**
 * Where a LeadZ client's prompt goes: one instance of the LeadZ fleet. The
 * list only holds instances with the agent on (Switch 1); the ones that did
 * not answer in time are listed but disabled. The saved slug stays selectable
 * even when the list fails or no longer has it, so the card never looks like
 * it lost the setting.
 *
 * Below the picker, the sync state: the last send (or its error, with
 * "Reintentar" for the production version) and what LeadZ says now, which is
 * where an edit made by hand in LeadZ's console shows up.
 */
export function LeadzInstanceCard({
  clientId,
  instanceId,
  versions,
  productionVersionId,
  leadzVersion,
  onChanged,
  onToast,
}: {
  clientId: string;
  instanceId: string | null;
  /** To name the Studio version a sync event sent. */
  versions: { id: string; version_number: string }[];
  productionVersionId: string | null;
  /** The counter LeadZ last accepted; reloads the state when it moves. */
  leadzVersion: number;
  onChanged: () => void;
  onToast: (message: string, durationMs?: number) => void;
}) {
  const [instancias, setInstancias] = useState<Instancia[] | null>(null);
  const [sinRespuesta, setSinRespuesta] = useState<Instancia[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [selected, setSelected] = useState(instanceId ?? "");
  const [busy, setBusy] = useState(false);
  const [lastEvent, setLastEvent] = useState<LeadzSyncEvent | null>(null);
  const [status, setStatus] = useState<{
    vinculo: { vinculado: boolean; version: number; editado_en_crm: boolean } | null;
    error?: string;
  } | null>(null);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/leadz-sync`);
      const events: LeadzSyncEvent[] = res.ok ? await res.json() : [];
      setLastEvent(events[0] ?? null);
    } catch {
      setLastEvent(null);
    }
    if (!instanceId) return setStatus(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/leadz-status`);
      const data = await res.json();
      setStatus(res.ok ? data : { vinculo: null, error: data.error ?? "No se pudo leer el estado en LeadZ." });
    } catch {
      setStatus({ vinculo: null, error: "No se pudo leer el estado en LeadZ." });
    }
  }, [clientId, instanceId]);

  useEffect(() => {
    loadState();
  }, [loadState, leadzVersion, productionVersionId]);

  async function retry() {
    if (!productionVersionId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/leadz-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version_id: productionVersionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "No se pudo reenviar.");
      onToast(leadzSyncMessage(data), 7000);
      if (data.ok) onChanged();
      else loadState();
    } catch (e) {
      onToast(e instanceof Error ? e.message : "No se pudo reenviar.");
    } finally {
      setBusy(false);
    }
  }

  async function loadList(fresh = false) {
    setListError(null);
    try {
      const res = await fetch(`/api/integrations/leadz/instancias${fresh ? "?fresh=1" : ""}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "No se pudo leer la lista de LeadZ.");
      setInstancias(data.instancias);
      setSinRespuesta(data.sin_respuesta ?? []);
    } catch (e) {
      setListError(e instanceof Error ? e.message : "No se pudo leer la lista de LeadZ.");
      setInstancias([]);
    }
  }

  useEffect(() => {
    loadList();
  }, []);

  useEffect(() => setSelected(instanceId ?? ""), [instanceId]);

  async function save(next: string | null) {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/leadz-instance`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instance_id: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar la instancia.");
      onToast(data.aviso ?? (next ? "Instancia guardada." : "Instancia quitada."));
      onChanged();
    } catch (e) {
      onToast(e instanceof Error ? e.message : "No se pudo guardar la instancia.");
    } finally {
      setBusy(false);
    }
  }

  const known = instancias?.some((i) => i.id === instanceId) || sinRespuesta.some((i) => i.id === instanceId);
  const nameOf = (id: string | null) =>
    [...(instancias ?? []), ...sinRespuesta].find((i) => i.id === id)?.nombre ?? id;

  return (
    <div className="n8n-card">
      <div className="row-between">
        <p className="section-label" style={{ margin: 0, display: "flex", gap: 6 }}>
          Instancia de LeadZ
          <InfoHint text="Al promover una versión, el prompt se manda a esta instancia. Solo aparecen las que tienen el agente encendido en LeadZ (Módulos, Agente conversacional)." />
        </p>
        <Button
          size="sm"
          variant="ghost"
          icon={<IconRefresh size={13} />}
          onClick={() => loadList(true)}
          disabled={busy || instancias === null}
          aria-label="Recargar la lista de instancias"
        >
          Recargar
        </Button>
      </div>

      <p className="field-hint">
        {instanceId ? `Ahora: ${nameOf(instanceId)}` : "Sin instancia: el prompt no se manda a ningún lado."}
      </p>

      <div className="field" style={{ marginBottom: 0 }}>
        <label className="field-label" htmlFor="leadz-instance">
          Instancia
        </label>
        <select
          id="leadz-instance"
          className="select"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          disabled={busy || instancias === null}
        >
          <option value="">{instancias === null ? "Cargando…" : "Elige una instancia"}</option>
          {instanceId && !known && <option value={instanceId}>{instanceId}</option>}
          {instancias?.map((i) => (
            <option key={i.id} value={i.id}>
              {i.nombre}
              {i.vinculo?.vinculado ? ` · vinculada a v${i.vinculo.version}` : ""}
            </option>
          ))}
          {sinRespuesta.map((i) => (
            <option key={i.id} value={i.id} disabled>
              {i.nombre} · sin respuesta, reintenta
            </option>
          ))}
        </select>
        {listError && <p className="form-error">{listError}</p>}
      </div>

      <div className="row-between" style={{ marginTop: "0.75rem", justifyContent: "flex-end", gap: 8 }}>
        {instanceId && (
          <Button size="sm" variant="ghost" onClick={() => save(null)} disabled={busy}>
            Quitar
          </Button>
        )}
        <Button
          size="sm"
          variant="primary"
          onClick={() => save(selected)}
          disabled={busy || !selected || selected === instanceId}
        >
          {busy ? "Guardando…" : "Guardar"}
        </Button>
      </div>

      {instanceId && (
        <div style={{ marginTop: "1rem" }}>
          <p className="section-label" style={{ marginBottom: 4 }}>
            Sincronización
          </p>
          <SyncLine event={lastEvent} versions={versions} />
          {status?.vinculo?.editado_en_crm && (
            <p className="form-error" role="status">
              Alguien editó el prompt a mano en LeadZ después de la última sincronización. La
              próxima versión que promuevas lo reemplaza; el texto editado queda en el log de LeadZ.
            </p>
          )}
          {status?.vinculo && !status.vinculo.vinculado && (
            <p className="field-hint">
              LeadZ la tiene desvinculada: el prompt se edita allá. Promover una versión la vuelve a
              vincular.
            </p>
          )}
          {status?.error && <p className="field-hint">{status.error}</p>}
          {lastEvent?.status === "error" && productionVersionId && (
            <div className="row-between" style={{ justifyContent: "flex-end", marginTop: 8 }}>
              <Button
                size="sm"
                variant="secondary"
                icon={<IconSend size={13} />}
                onClick={retry}
                disabled={busy}
              >
                {busy ? "Enviando…" : "Reintentar"}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SyncLine({
  event,
  versions,
}: {
  event: LeadzSyncEvent | null;
  versions: { id: string; version_number: string }[];
}) {
  if (!event) {
    return (
      <p className="field-hint">Todavía no se ha mandado nada. Se manda al promover una versión.</p>
    );
  }
  const when = new Date(event.created_at).toLocaleString("es-MX", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const studio = versions.find((v) => v.id === event.version_id)?.version_number;
  if (event.status === "success") {
    return (
      <p className="field-hint">
        {studio ? `${studio} enviada` : "Enviada"} como v{event.leadz_version} · {when}
        {event.resultado === "sin_cambios" ? " · ya estaba" : ""}
      </p>
    );
  }
  return (
    <p className="form-error" role="alert">
      {studio ? `${studio} no se envió` : "No se envió"} · {when}. {leadzErrorHint(event.codigo, event.mensaje)}
    </p>
  );
}
