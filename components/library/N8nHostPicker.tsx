"use client";

import type { N8nHost } from "@/lib/db/clients";

/** "leadz" is not an n8n host: the agent lives inside LeadZ (Sprint 20).
 *  Only the Nuevo cliente modal offers it. */
export type AgentHome = N8nHost | "leadz";

type Props<T extends AgentHome> = {
  value: T;
  onChange: (value: T) => void;
  offerLeadz?: boolean;
};

/**
 * Mandatory "where does this agent live" question, shared by the new-client
 * and import modals. Independent of BindOnCreateToggle: this is a quick tag
 * (drives the Library's yellow host badge) that's always answered, whereas
 * binding a specific n8n connection/workflow/node is a separate, optional
 * follow-up step that can happen later.
 */
export function N8nHostPicker<T extends AgentHome = N8nHost>({ value, onChange, offerLeadz }: Props<T>) {
  return (
    <div className="field">
      <label className="field-label">¿Dónde vive el agente?</label>
      <div className="chip-row">
        <button
          type="button"
          className={`chip${value === "zebra" ? " active" : ""}`}
          onClick={() => onChange("zebra" as T)}
        >
          n8n de Zebra
        </button>
        <button
          type="button"
          className={`chip${value === "own" ? " active" : ""}`}
          onClick={() => onChange("own" as T)}
        >
          n8n propio del cliente
        </button>
        {offerLeadz && (
          <button
            type="button"
            className={`chip${value === "leadz" ? " active" : ""}`}
            onClick={() => onChange("leadz" as T)}
          >
            LeadZ
          </button>
        )}
      </div>
    </div>
  );
}
