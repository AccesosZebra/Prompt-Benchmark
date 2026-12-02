"use client";

import { useState } from "react";
import { IconDeviceFloppy, IconPlugConnected } from "@tabler/icons-react";

import { Button } from "@/components/ui/Button";
import { CollapsibleCard } from "@/components/ui/CollapsibleCard";

export type LeadzConfig = {
  base_url: string;
  api_key_masked: string | null;
  updated_at: string | null;
};

/**
 * The connection to the LeadZ hub, where a LeadZ client's prompt is sent.
 *
 * One for the whole workspace. The key is stored encrypted and only comes back
 * masked; leaving the field blank keeps it. "Probar conexión" tests what is
 * SAVED, so the order is save, then test.
 */
export function LeadzCard({
  config,
  onSaved,
  onToast,
}: {
  config: LeadzConfig;
  onSaved: (next: LeadzConfig) => void;
  onToast: (message: string) => void;
}) {
  const [baseUrl, setBaseUrl] = useState(config.base_url);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = baseUrl.trim() !== config.base_url || apiKey.trim() !== "";

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, string> = {};
      if (baseUrl.trim() !== config.base_url) body.base_url = baseUrl.trim();
      if (apiKey.trim()) body.api_key = apiKey.trim();
      const res = await fetch("/api/integrations/leadz", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar.");
      onSaved(data);
      setApiKey("");
      onToast("Conexión de LeadZ guardada.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar.");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/leadz/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "No se pudo probar la conexión.");
      const n = data.instancias as number;
      onToast(
        `La llave funciona. ${n} ${n === 1 ? "instancia" : "instancias"} con el agente encendido` +
          (data.sin_respuesta ? `, ${data.sin_respuesta} sin respuesta.` : "."),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al probar la conexión.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <CollapsibleCard title="LeadZ" hint={config.api_key_masked ? "Conectado" : "Sin llave"}>
      <p className="prompt-card-note">
        Los clientes con CRM LeadZ no usan n8n: al promover una versión, el prompt se manda a su
        instancia de LeadZ por esta conexión.
      </p>

      <div className="field">
        <label className="field-label" htmlFor="leadz-base-url">URL de la API</label>
        <input
          id="leadz-base-url"
          className="input"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          disabled={busy}
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="leadz-api-key">Llave</label>
        <input
          id="leadz-api-key"
          className="input"
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          disabled={busy}
          placeholder={
            config.api_key_masked
              ? `Dejar en blanco para conservar la actual (${config.api_key_masked})`
              : "La genera alguien de Zebra con acceso al Worker leadz-hooks"
          }
        />
      </div>

      {error && <p className="form-error">{error}</p>}

      <div className="prompt-card-actions">
        <Button
          variant="secondary"
          icon={<IconPlugConnected size={14} />}
          onClick={test}
          disabled={busy || !config.api_key_masked}
        >
          Probar conexión
        </Button>
        <Button
          variant="primary"
          icon={<IconDeviceFloppy size={14} />}
          onClick={save}
          disabled={busy || !dirty}
        >
          {busy ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </CollapsibleCard>
  );
}
