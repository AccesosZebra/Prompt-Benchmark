"use client";

import { useEffect, useState } from "react";
import { IconRefresh } from "@tabler/icons-react";
import { Button } from "@/components/ui/Button";
import { InfoHint } from "@/components/ui/InfoHint";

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
 */
export function LeadzInstanceCard({
  clientId,
  instanceId,
  onChanged,
  onToast,
}: {
  clientId: string;
  instanceId: string | null;
  onChanged: () => void;
  onToast: (message: string) => void;
}) {
  const [instancias, setInstancias] = useState<Instancia[] | null>(null);
  const [sinRespuesta, setSinRespuesta] = useState<Instancia[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [selected, setSelected] = useState(instanceId ?? "");
  const [busy, setBusy] = useState(false);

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
    </div>
  );
}
