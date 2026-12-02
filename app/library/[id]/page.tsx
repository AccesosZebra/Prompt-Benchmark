"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  IconArrowLeft,
  IconCopy,
  IconReplace,
  IconSparkles,
  IconTrash,
  IconPencil,
  IconPlugConnected,
  IconGitBranch,
} from "@tabler/icons-react";
import type { ClientDetail } from "@/lib/db/clients";
import type { VersionListItem } from "@/lib/db/versions";
import { computeNextNumber } from "@/lib/version-utils";
import { relativeTimeEs } from "@/lib/format";
import { isNewVersion, N8N_HOST_LABEL } from "@/lib/badges";
import { LeadzInstanceCard } from "@/components/library/LeadzInstanceCard";
import { leadzSyncMessage } from "@/lib/leadz/messages";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { FindReplace } from "@/components/ui/FindReplace";
import { SearchableChip } from "@/components/ui/SearchableChip";
import { SegmentPicker } from "@/components/library/SegmentPicker";
import { AccountInput } from "@/components/library/AccountInput";
import { N8nDeploymentCard } from "@/components/library/N8nDeploymentCard";
import { N8nSyncHistory } from "@/components/library/N8nSyncHistory";
import { N8nSyncModal } from "@/components/library/N8nSyncModal";
import { ConversationHistory } from "@/components/library/ConversationHistory";
import { ClientToolsCard } from "@/components/library/ClientToolsCard";
import { OwnN8nHandoff } from "@/components/library/OwnN8nHandoff";
import { ClientN8nConnection } from "@/components/library/ClientN8nConnection";
import type { Crm } from "@/lib/crm";
import { resError } from "@/lib/res-error";

const SOURCE_LABELS: Record<string, string> = {
  manual: "Manual",
  editor_chat: "Editor",
  creator_chat: "Creator",
  imported: "Importado",
};

export default function ClientDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = Array.isArray(params.id) ? params.id[0] : (params.id as string);

  const [detail, setDetail] = useState<ClientDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [findOpen, setFindOpen] = useState(false);
  const editorTextareaRef = useRef<HTMLTextAreaElement>(null);
  // Which version is being viewed on the right. `null` = the editable draft
  // (the manual editing surface, seeded from production). A version id = a
  // read-only view of that snapshot.
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [autosavedAt, setAutosavedAt] = useState<Date | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  // What-changed note the user writes when finalizing a manual edit (optional).
  const [changeSummaryInput, setChangeSummaryInput] = useState("");
  // Editable target number for the new version (defaults to the auto minor bump).
  const [versionNumberInput, setVersionNumberInput] = useState("");
  // The version being promoted to production (opens the confirm modal).
  const [promoteTarget, setPromoteTarget] = useState<VersionListItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VersionListItem | null>(null);
  // Version the user wants to edit by hand while a draft already exists.
  const [replaceDraftTarget, setReplaceDraftTarget] = useState<VersionListItem | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  // Id of the version the draft was started from in this visit (not persisted).
  const [draftBaseId, setDraftBaseId] = useState("");
  // Opens the n8n sync modal after a promotion, when the client has bindings.
  const [syncTarget, setSyncTarget] = useState<
    { versionId: string; versionNumber: string; versionContent: string } | null
  >(null);
  const [busy, setBusy] = useState(false);

  // Inline editing of a version's change summary (add it after a quick save).
  const [editingSummaryId, setEditingSummaryId] = useState<string | null>(null);
  const [summaryDraft, setSummaryDraft] = useState("");
  const [savingSummary, setSavingSummary] = useState(false);

  // Inline editing of a version's number (manual override during beta).
  const [editingNumberId, setEditingNumberId] = useState<string | null>(null);
  const [numberDraft, setNumberDraft] = useState("");
  const [savingNumber, setSavingNumber] = useState(false);

  // Inline editing of the client name and segment from the detail header.
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [editingSegment, setEditingSegment] = useState(false);
  const [segmentDraft, setSegmentDraft] = useState("");
  const segmentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editingAccount, setEditingAccount] = useState(false);
  const [accountDraft, setAccountDraft] = useState("");

  const hasEdited = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${id}`);
      if (!res.ok) throw new Error(await resError(res, "Error al cargar el cliente."));
      const data: ClientDetail = await res.json();
      setDetail(data);
      hasEdited.current = false;
      setContent(data.draft_content ?? data.production_version?.content ?? "");
      // Default view: the draft editor if there's work in progress, otherwise
      // the latest version (read-only) — so opening a client shows its newest
      // prompt, not production, and every version is one click away.
      setSelectedVersionId(
        data.draft_content?.trim() ? null : (data.versions[0]?.id ?? null),
      );
      setAutosavedAt(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar el cliente.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Debounced autosave of the working draft (3s after the last keystroke).
  useEffect(() => {
    if (!detail || !hasEdited.current) return;
    const timer = setTimeout(async () => {
      // A discard while this timer was pending must not bring the draft back.
      if (!hasEdited.current) return;
      try {
        const res = await fetch(`/api/clients/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ draft_content: content }),
        });
        if (res.ok) setAutosavedAt(new Date());
      } catch {
        // Silent — autosave retries on the next keystroke.
      }
    }, 3000);
    return () => clearTimeout(timer);
  }, [content, detail, id]);

  function showToast(message: string, durationMs = 2500) {
    setToast(message);
    window.setTimeout(() => setToast(null), durationMs);
  }

  async function copyProduction() {
    const text = detail?.production_version?.content;
    if (!text) {
      showToast("Este cliente no tiene versión de producción.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast("Prompt de producción copiado.");
    } catch {
      showToast("No se pudo copiar el prompt.");
    }
  }

  async function copyVersion(v: VersionListItem) {
    if (!v.content?.trim()) {
      showToast("Esta versión no tiene contenido.");
      return;
    }
    try {
      await navigator.clipboard.writeText(v.content);
      showToast(`Versión ${v.version_number} copiada.`);
    } catch {
      showToast("No se pudo copiar el prompt.");
    }
  }

  // Opens an "Editar con IA" session. Defaults to production (header button);
  // the version viewer passes an explicit id to edit from that snapshot.
  async function openEditorSession(versionId?: string) {
    if (!detail) return;
    const baseVersionId =
      versionId ?? detail.production_version?.id ?? detail.versions[0]?.id;
    if (!baseVersionId) {
      showToast("El cliente no tiene ninguna versión base.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/chat-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: id, baseVersionId }),
      });
      if (!res.ok) {
        throw new Error(await resError(res, "No se pudo abrir la edición."));
      }
      const session = await res.json();
      router.push(`/editor/${session.id}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Error inesperado.");
      setBusy(false);
    }
  }

  function editManually(v: VersionListItem) {
    hasEdited.current = true;
    setContent(v.content ?? "");
    setDraftBaseId(v.id);
    setReplaceDraftTarget(null);
    setSelectedVersionId(null);
  }

  // Picked from the draft's version chip: loads that version into the editor,
  // asking first when it would overwrite unsaved draft work.
  function pickDraftBase(versionId: string) {
    const v = detail?.versions.find((x) => x.id === versionId);
    if (!v) return;
    if ((detail?.draft_content?.trim() || hasEdited.current) && content !== v.content) {
      setReplaceDraftTarget(v);
    } else {
      editManually(v);
    }
  }

  async function discardDraft() {
    hasEdited.current = false;
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft_content: null }),
      });
      if (!res.ok) throw new Error(await resError(res, "No se pudo descartar el borrador."));
      setDiscardOpen(false);
      setDraftBaseId("");
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Error inesperado.");
    } finally {
      setBusy(false);
    }
  }

  async function createVersion() {
    setBusy(true);
    try {
      const desired = versionNumberInput.trim();
      const res = await fetch(`/api/clients/${id}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          bumpType: "minor",
          source: "manual",
          changeSummary: changeSummaryInput.trim() || undefined,
          // Send the number only when it differs from the auto minor bump.
          versionNumberOverride: desired && desired !== nextMinor ? desired : undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "No se pudo crear la versión.");
      }
      // Clear the draft now that it's committed as a version.
      await fetch(`/api/clients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft_content: null }),
      });
      setFinalizeOpen(false);
      setPromoteTarget(null);
      setChangeSummaryInput("");
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Error inesperado.");
    } finally {
      setBusy(false);
    }
  }

  // Promotion doesn't create a version: it only moves the "Producción" tag to
  // the chosen version (the one being viewed). The version number is unchanged.
  async function promoteVersion(v: VersionListItem) {
    setBusy(true);
    try {
      const res = await fetch(`/api/versions/${v.id}/promote`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "No se pudo promover la versión.");
      }
      const promoted = await res.json();
      setPromoteTarget(null);
      await load();
      // Keep the just-promoted version in view (load() would default to latest).
      setSelectedVersionId(v.id);
      // A LeadZ client was already sent to its instance by the promote route.
      if (promoted.leadz) {
        showToast(`${v.version_number} marcada como producción. ${leadzSyncMessage(promoted.leadz)}`, 7000);
        return;
      }
      showToast(`${v.version_number} marcada como producción.`);
      // If the client has any n8n bindings (API or manual), offer to deploy now.
      try {
        const bRes = await fetch(`/api/clients/${id}/n8n-bindings`);
        if (bRes.ok) {
          const bindings: { mode: string; sync_enabled: boolean }[] = await bRes.json();
          if (bindings.some((b) => (b.mode === "api" && b.sync_enabled) || b.mode === "manual")) {
            setSyncTarget({ versionId: v.id, versionNumber: v.version_number, versionContent: v.content ?? "" });
          }
        }
      } catch {
        // Non-blocking: promotion already succeeded; sync can be retried later.
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Error inesperado.");
    } finally {
      setBusy(false);
    }
  }

  function startEditSummary(v: VersionListItem) {
    setEditingSummaryId(v.id);
    setSummaryDraft(v.change_summary ?? "");
  }
  function cancelEditSummary() {
    setEditingSummaryId(null);
    setSummaryDraft("");
  }
  // Save the change summary in place — no full reload, so the current version
  // view and selection stay put.
  async function saveSummary(v: VersionListItem) {
    setSavingSummary(true);
    try {
      const res = await fetch(`/api/versions/${v.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changeSummary: summaryDraft.trim() || null }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "No se pudo guardar la descripción.");
      }
      const updated = await res.json();
      setDetail((d) =>
        d
          ? {
              ...d,
              versions: d.versions.map((x) =>
                x.id === v.id ? { ...x, change_summary: updated.change_summary } : x,
              ),
            }
          : d,
      );
      setEditingSummaryId(null);
      setSummaryDraft("");
      showToast("Descripción guardada.");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Error inesperado.");
    } finally {
      setSavingSummary(false);
    }
  }

  function startEditNumber(v: VersionListItem) {
    setEditingNumberId(v.id);
    setNumberDraft(v.version_number);
  }
  function cancelEditNumber() {
    setEditingNumberId(null);
    setNumberDraft("");
  }
  // Renaming a version rewrites the prompt's version markers, so reload to
  // pull the fresh content and label.
  async function saveVersionNumber(v: VersionListItem) {
    const desired = numberDraft.trim();
    if (!/^v\d+\.\d+$/.test(desired)) {
      showToast("Formato inválido. Usa vX.Y (p. ej. v2.5).");
      return;
    }
    if (desired === v.version_number) {
      cancelEditNumber();
      return;
    }
    setSavingNumber(true);
    try {
      const res = await fetch(`/api/versions/${v.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionNumber: desired }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "No se pudo cambiar el número.");
      }
      setEditingNumberId(null);
      setNumberDraft("");
      await load();
      showToast(`Versión renombrada a ${desired}.`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Error inesperado.");
    } finally {
      setSavingNumber(false);
    }
  }

  async function removeVersion(target: VersionListItem) {
    setBusy(true);
    try {
      const res = await fetch(`/api/versions/${target.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "No se pudo eliminar la versión.");
      }
      setDeleteTarget(null);
      await load();
      showToast(`Versión ${target.version_number} eliminada.`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Error inesperado.");
    } finally {
      setBusy(false);
    }
  }

  async function patchClient(patch: Record<string, unknown>) {
    const res = await fetch(`/api/clients/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? "No se pudo guardar el cambio.");
    }
    return res.json();
  }

  async function saveName() {
    if (!detail) return;
    const next = nameDraft.trim();
    setEditingName(false);
    if (!next || next === detail.name) {
      setNameDraft(detail.name);
      return;
    }
    try {
      await patchClient({ name: next });
      setDetail((d) => (d ? { ...d, name: next } : d));
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo guardar el nombre.");
      setNameDraft(detail.name);
    }
  }

  async function commitSegment(value: string) {
    if (!detail) return;
    const next = value.trim() || null;
    if (next === (detail.segment ?? null)) return;
    try {
      await patchClient({ segment: next });
      setDetail((d) => (d ? { ...d, segment: next } : d));
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo guardar el segmento.");
    }
  }

  // Debounce segment saves so free-text typing doesn't fire a request per key.
  function onSegmentChange(value: string) {
    setSegmentDraft(value);
    if (segmentTimer.current) clearTimeout(segmentTimer.current);
    segmentTimer.current = setTimeout(() => commitSegment(value), 700);
  }

  function finishSegment() {
    if (segmentTimer.current) clearTimeout(segmentTimer.current);
    void commitSegment(segmentDraft);
    setEditingSegment(false);
  }

  /** Saved on Enter or on leaving the field: one value, not typing to debounce. */
  async function commitAccount() {
    if (!detail || !editingAccount) return;
    setEditingAccount(false);
    const next = accountDraft.trim() || null;
    if (next === (detail.account ?? null)) return;
    try {
      await patchClient({ account: next });
      setDetail((d) => (d ? { ...d, account: next } : d));
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo guardar la cuenta.");
    }
  }

  /** The CRM decides which template the handoff JSON is built from. */
  async function changeCrm(next: Crm) {
    if (!detail || detail.crm === next) return;
    const previous = detail.crm;
    setDetail((d) => (d ? { ...d, crm: next } : d));
    try {
      await patchClient({ crm: next });
    } catch (e) {
      setDetail((d) => (d ? { ...d, crm: previous } : d));
      showToast(e instanceof Error ? e.message : "No se pudo cambiar el CRM.");
    }
  }

  async function toggleN8nHost() {
    if (!detail) return;
    const next = detail.n8n_host === "zebra" ? "own" : "zebra";
    try {
      await patchClient({ n8n_host: next });
      setDetail((d) => (d ? { ...d, n8n_host: next } : d));
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo cambiar el host de n8n.");
    }
  }

  if (loading) return <p className="empty-hint">Cargando…</p>;
  if (error) return <p className="form-error">{error}</p>;
  if (!detail) return <p className="empty-hint">Cliente no encontrado.</p>;

  const latestVersion = detail.versions[0] ?? null;
  const latestNumber = latestVersion?.version_number ?? "v1.0";
  const nextMinor = computeNextNumber(latestNumber, "minor");
  const versionNumberValid = /^v\d+\.\d+$/.test(versionNumberInput.trim());
  const finalizeLabel = versionNumberValid ? versionNumberInput.trim() : nextMinor;
  const prodLabel = detail.production_version?.version_number ?? "sin producción";
  const hasDraft = Boolean(detail.draft_content?.trim());
  // The version being viewed read-only, if any (null → the draft editor).
  const viewingVersion =
    selectedVersionId != null
      ? (detail.versions.find((v) => v.id === selectedVersionId) ?? null)
      : null;

  return (
    <div>
      <Link href="/library" className="back-link">
        <IconArrowLeft size={15} />
        Volver a la biblioteca
      </Link>

      <div className="detail-header">
        <div>
          {editingName ? (
            <input
              className="title-input"
              value={nameDraft}
              autoFocus
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={saveName}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  saveName();
                } else if (e.key === "Escape") {
                  setNameDraft(detail.name);
                  setEditingName(false);
                }
              }}
            />
          ) : (
            <h1
              className="detail-title editable-text"
              title="Clic para editar el nombre"
              onClick={() => {
                setNameDraft(detail.name);
                setEditingName(true);
              }}
            >
              {detail.name}
            </h1>
          )}
          <div className="detail-sub">
            <span className="section-label">Producción: {prodLabel}</span>
            <span className="muted" style={{ fontSize: 12 }}>
              {relativeTimeEs(detail.updated_at)}
            </span>
          </div>
          {editingSegment ? (
            <div className="segment-edit">
              <SegmentPicker value={segmentDraft} onChange={onSegmentChange} />
              <button type="button" className="segment-save" onClick={finishSegment}>
                Listo
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="segment-chip-display"
              title="Clic para editar el segmento"
              onClick={() => {
                setSegmentDraft(detail.segment ?? "");
                setEditingSegment(true);
              }}
            >
              {detail.segment ? detail.segment : "Añadir segmento"}
            </button>
          )}
          {editingAccount ? (
            <div className="segment-edit">
              <AccountInput
                value={accountDraft}
                autoFocus
                onChange={setAccountDraft}
                onBlur={commitAccount}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void commitAccount();
                  } else if (e.key === "Escape") {
                    setAccountDraft(detail.account ?? "");
                    setEditingAccount(false);
                  }
                }}
              />
            </div>
          ) : (
            <button
              type="button"
              className="segment-chip-display"
              title="Clic para editar la cuenta a la que pertenece"
              onClick={() => {
                setAccountDraft(detail.account ?? "");
                setEditingAccount(true);
              }}
            >
              {detail.account ? `Cuenta: ${detail.account}` : "Añadir cuenta"}
            </button>
          )}
          {/* A LeadZ agent lives inside LeadZ: there is no n8n host to toggle. */}
          {detail.crm === "leadz" ? (
            <Badge variant="n8n">LeadZ</Badge>
          ) : (
            <button
              type="button"
              className="n8n-host-toggle"
              title="Clic para cambiar dónde vive el agente"
              onClick={toggleN8nHost}
            >
              <Badge variant="n8n">{N8N_HOST_LABEL[detail.n8n_host]}</Badge>
            </button>
          )}
        </div>
        <div className="header-actions">
          <Button
            variant="secondary"
            icon={<IconSparkles size={14} />}
            onClick={() => openEditorSession()}
            disabled={busy}
          >
            Editar con IA
          </Button>
          <Button
            variant="secondary"
            icon={<IconCopy size={14} />}
            onClick={copyProduction}
          >
            Copiar versión de producción
          </Button>
        </div>
      </div>

      <div className="detail-layout">
        <aside>
          <p className="section-label" style={{ marginBottom: 12 }}>
            Versiones
          </p>
          <div className="version-list">
            <div
              role="button"
              tabIndex={0}
              className={`version-item version-item-btn${selectedVersionId === null ? " is-active" : ""}`}
              onClick={() => setSelectedVersionId(null)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelectedVersionId(null);
                }
              }}
            >
              <span className="vnum">
                Borrador
                <span className="vnum-tags">
                  {hasDraft && <Badge variant="new-version">Sin guardar</Badge>}
                </span>
              </span>
              <div className="vfoot">
                <span className="vmeta">En edición</span>
              </div>
            </div>

            {detail.versions.map((v, i) => {
              // Versions are newest-first, so the last entry is the original.
              const isFirstVersion = i === detail.versions.length - 1;
              // Non-production versions collapse to just their number pill so the
              // list stays short; production and the one being viewed stay open.
              // Clicking a collapsed version selects it, which expands it.
              const expanded = v.is_production || selectedVersionId === v.id;
              return (
                <div
                  key={v.id}
                  role="button"
                  tabIndex={0}
                  className={`version-item version-item-btn${v.is_production ? " is-prod" : ""}${selectedVersionId === v.id ? " is-active" : ""}${expanded ? "" : " is-collapsed"}`}
                  onClick={() => setSelectedVersionId(v.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedVersionId(v.id);
                    }
                  }}
                >
                  {editingNumberId === v.id ? (
                    <div
                      className="vnum-edit"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <input
                        className="input vnum-input"
                        value={numberDraft}
                        autoFocus
                        onChange={(e) => setNumberDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveVersionNumber(v);
                          if (e.key === "Escape") cancelEditNumber();
                        }}
                        placeholder="v1.5"
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => saveVersionNumber(v)}
                        disabled={savingNumber}
                      >
                        {savingNumber ? "…" : "Guardar"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={cancelEditNumber}
                        disabled={savingNumber}
                      >
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <span className="vnum">
                      <span className="vnum-left">
                        {v.version_number}
                        <button
                          type="button"
                          className="vnum-edit-btn"
                          title="Editar número de versión"
                          aria-label={`Editar número de versión ${v.version_number}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditNumber(v);
                          }}
                        >
                          <IconPencil size={12} />
                        </button>
                      </span>
                      <span className="vnum-tags">
                        {isNewVersion(v.bump_type, v.created_at) && (
                          <Badge variant="new-version">Nueva versión</Badge>
                        )}
                        {v.is_production && <span className="prod-tag">Prod</span>}
                      </span>
                    </span>
                  )}
                  <div className="vfoot">
                    <span className="vmeta">
                      {SOURCE_LABELS[v.source ?? ""] ?? "-"} ·{" "}
                      {new Date(v.created_at).toLocaleDateString("es-MX", {
                        day: "2-digit",
                        month: "short",
                      })}
                      {v.content &&
                        ` · ${v.content.split("\n").length} ${v.content.split("\n").length === 1 ? "línea" : "líneas"}`}
                    </span>
                    {!v.is_production && detail.versions.length > 1 && (
                      <button
                        className="icon-btn danger"
                        title="Eliminar versión"
                        aria-label={`Eliminar versión ${v.version_number}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(v);
                        }}
                      >
                        <IconTrash size={14} />
                      </button>
                    )}
                  </div>

                  {editingSummaryId === v.id ? (
                    <div
                      className="version-changes-edit"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <textarea
                        className="textarea"
                        value={summaryDraft}
                        autoFocus
                        rows={4}
                        onChange={(e) => setSummaryDraft(e.target.value)}
                        placeholder={"Ej:\n- Actualicé el precio mínimo a $15,000"}
                      />
                      <div className="version-changes-actions">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={cancelEditSummary}
                          disabled={savingSummary}
                        >
                          Cancelar
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => saveSummary(v)}
                          disabled={savingSummary}
                        >
                          {savingSummary ? "Guardando…" : "Guardar"}
                        </Button>
                      </div>
                    </div>
                  ) : v.change_summary ? (
                    <div className="version-changes-view">
                      <pre className="version-changes">{v.change_summary}</pre>
                      <button
                        type="button"
                        className="version-changes-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditSummary(v);
                        }}
                      >
                        Editar descripción
                      </button>
                    </div>
                  ) : isFirstVersion ? (
                    <div className="version-changes-view">
                      <p className="version-changes is-first">Primera versión</p>
                      <button
                        type="button"
                        className="version-changes-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditSummary(v);
                        }}
                      >
                        Agregar descripción
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="version-changes-link is-add"
                      onClick={(e) => {
                        e.stopPropagation();
                        startEditSummary(v);
                      }}
                    >
                      + Agregar descripción
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* On our n8n we do the work: duplicate, sync, create the table.
              On the client's we cannot duplicate or create anything, so the
              flow and the table are handed over as a JSON and a SQL they run
              themselves. Deploying the prompt works on both: through their API
              key when they gave one, by hand otherwise, so the deployment card
              shows either way. Herramientas is ours either way, which is why it
              sits last on both branches. */}
          {/* LeadZ (Sprint 19): no n8n and no history table, so the only
              deploy card is the instance the prompt is sent to. */}
          {detail.crm === "leadz" ? (
            <LeadzInstanceCard
              clientId={id}
              instanceId={detail.leadz_instance_id}
              versions={detail.versions}
              productionVersionId={detail.production_version?.id ?? null}
              leadzVersion={detail.leadz_prompt_version}
              onChanged={load}
              onToast={showToast}
            />
          ) : (
            <>
              {detail.n8n_host === "own" && (
                <>
                  <ClientN8nConnection clientId={id} />
                  <OwnN8nHandoff
                    clientId={id}
                    clientName={detail.name}
                    crm={detail.crm}
                    onCrmChange={changeCrm}
                  />
                </>
              )}
              <N8nDeploymentCard
                clientId={id}
                canDuplicate={detail.n8n_host === "zebra"}
                productionVersion={
                  detail.production_version
                    ? {
                        id: detail.production_version.id,
                        version_number: detail.production_version.version_number,
                        content: detail.production_version.content,
                      }
                    : null
                }
                onRequestSync={() => {
                  if (!detail.production_version) return;
                  setSyncTarget({
                    versionId: detail.production_version.id,
                    versionNumber: detail.production_version.version_number,
                    versionContent: detail.production_version.content,
                  });
                }}
              />
              <N8nSyncHistory clientId={id} />
              {detail.n8n_host === "zebra" && (
                <ConversationHistory clientId={id} clientName={detail.name} />
              )}
            </>
          )}
          <ClientToolsCard clientId={id} />
        </aside>

        {viewingVersion ? (
          <section>
            <div className="version-view-head">
              <p className="editor-title" style={{ margin: 0 }}>
                Viendo {viewingVersion.version_number}
                {viewingVersion.is_production ? " · producción" : ""} ·{" "}
                {SOURCE_LABELS[viewingVersion.source ?? ""] ?? "-"}
              </p>
              <div className="version-view-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<IconCopy size={14} />}
                  onClick={() => copyVersion(viewingVersion)}
                >
                  Copiar
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<IconSparkles size={14} />}
                  onClick={() => openEditorSession(viewingVersion.id)}
                  disabled={busy}
                >
                  Editar con IA
                </Button>
                {/* Push any version, not just production: a freshly bound flow
                    needs its prompt pushed once without promoting again. */}
                {detail.crm !== "leadz" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<IconPlugConnected size={14} />}
                    onClick={() =>
                      setSyncTarget({
                        versionId: viewingVersion.id,
                        versionNumber: viewingVersion.version_number,
                        versionContent: viewingVersion.content ?? "",
                      })
                    }
                    disabled={busy || !viewingVersion.content?.trim()}
                  >
                    Sincronizar con n8n
                  </Button>
                )}
                {!viewingVersion.is_production && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setPromoteTarget(viewingVersion)}
                    disabled={busy}
                  >
                    Promover a producción
                  </Button>
                )}
              </div>
            </div>
            <pre className="version-view-content">
              {viewingVersion.content?.trim()
                ? viewingVersion.content
                : "(Esta versión no tiene contenido.)"}
            </pre>
          </section>
        ) : (
          <section>
            <div className="version-view-head">
              <p className="editor-title" style={{ margin: 0 }}>
                Borrador en edición
              </p>
              <div className="version-view-actions">
                <SearchableChip
                  icon={<IconGitBranch size={13} />}
                  placeholder="Partir de una versión"
                  searchPlaceholder="Buscar versión…"
                  items={detail.versions.map((v) => ({
                    id: v.id,
                    label: v.version_number,
                    meta: v.is_production ? "Producción" : undefined,
                  }))}
                  value={draftBaseId}
                  onChange={pickDraftBase}
                  disabled={busy}
                  emptyText="Sin versiones."
                />
                {(hasDraft || hasEdited.current) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<IconTrash size={14} />}
                    onClick={() => setDiscardOpen(true)}
                    disabled={busy}
                  >
                    Descartar cambios
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<IconReplace size={14} />}
                  onClick={() => setFindOpen((v) => !v)}
                >
                  Buscar y reemplazar
                </Button>
              </div>
            </div>
            {findOpen && (
              <FindReplace
                textareaRef={editorTextareaRef}
                value={content}
                onChange={(next) => {
                  hasEdited.current = true;
                  setContent(next);
                }}
                onClose={() => setFindOpen(false)}
                onReplaceAll={(count) =>
                  showToast(`${count} ${count === 1 ? "reemplazo" : "reemplazos"} hechos.`)
                }
              />
            )}
            <textarea
              ref={editorTextareaRef}
              className="editor-textarea"
              value={content}
              onChange={(e) => {
                hasEdited.current = true;
                setContent(e.target.value);
              }}
              placeholder="Escribe o pega aquí el prompt del cliente…"
            />
            <div className="editor-meta">
              {autosavedAt &&
                `Autoguardado ${autosavedAt.toLocaleTimeString("es-MX")}`}
            </div>
            <div className="editor-actions">
              <Button
                variant="primary"
                onClick={() => {
                  setVersionNumberInput(nextMinor);
                  setFinalizeOpen(true);
                }}
              >
                Finalizar edición
              </Button>
            </div>
            <p className="field-hint" style={{ marginTop: 10 }}>
              Para promover una versión a producción, selecciónala en la lista y
              usa el botón «Promover a producción».
            </p>
          </section>
        )}
      </div>

      <Modal
        open={finalizeOpen}
        onClose={() => {
          if (busy) return;
          setFinalizeOpen(false);
          setChangeSummaryInput("");
        }}
        title={`¿Crear nueva versión ${finalizeLabel}?`}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setFinalizeOpen(false);
                setChangeSummaryInput("");
              }}
              disabled={busy}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={createVersion}
              disabled={busy || !versionNumberValid}
            >
              {busy ? "Creando…" : `Crear ${finalizeLabel}`}
            </Button>
          </>
        }
      >
        <p className="modal-body">
          Se guardará el borrador actual como una nueva versión.
        </p>
        <div className="field" style={{ marginTop: 4 }}>
          <label className="field-label">Número de versión</label>
          <input
            className="input"
            value={versionNumberInput}
            onChange={(e) => setVersionNumberInput(e.target.value)}
            placeholder={nextMinor}
          />
          {!versionNumberValid && versionNumberInput.length > 0 && (
            <p className="form-error">Formato inválido. Usa vX.Y (p. ej. v2.5).</p>
          )}
          <p className="field-hint">
            Por defecto sube la versión menor ({nextMinor}). Cámbialo si
            actualizaste el prompt por fuera y quieres fijar otro número.
          </p>
        </div>
        <div className="field" style={{ marginTop: 4 }}>
          <label className="field-label">
            ¿Qué cambios hiciste? <span className="field-optional">(opcional)</span>
          </label>
          <textarea
            className="textarea"
            value={changeSummaryInput}
            onChange={(e) => setChangeSummaryInput(e.target.value)}
            rows={4}
            placeholder={
              "Ej:\n- Actualicé el precio mínimo a $15,000\n- Agregué la objeción sobre tiempos de entrega"
            }
          />
          <p className="field-hint">
            Aparecerá bajo esta versión en la Biblioteca, para saber en qué se
            diferencia de la anterior.
          </p>
        </div>
      </Modal>

      <Modal
        open={Boolean(promoteTarget)}
        onClose={() => !busy && setPromoteTarget(null)}
        title={`¿Marcar ${promoteTarget?.version_number ?? ""} como producción?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPromoteTarget(null)} disabled={busy}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => promoteTarget && promoteVersion(promoteTarget)}
              disabled={busy}
            >
              {busy ? "Promoviendo…" : `Promover ${promoteTarget?.version_number ?? ""}`}
            </Button>
          </>
        }
      >
        <p className="modal-body">
          {promoteTarget?.version_number} recibirá la etiqueta de producción
          {detail.production_version
            ? ` (hoy la tiene ${prodLabel})`
            : ""}
          . El número de versión no cambia.
        </p>
      </Modal>

      <Modal
        open={Boolean(replaceDraftTarget)}
        onClose={() => setReplaceDraftTarget(null)}
        title={`¿Reemplazar el borrador con ${replaceDraftTarget?.version_number ?? ""}?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReplaceDraftTarget(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => replaceDraftTarget && editManually(replaceDraftTarget)}
            >
              Reemplazar
            </Button>
          </>
        }
      >
        <p className="modal-body">
          Ya tienes un borrador sin guardar. Si continúas, se reemplaza por el
          contenido de esta versión y los cambios del borrador se pierden.
        </p>
      </Modal>

      <Modal
        open={discardOpen}
        onClose={() => !busy && setDiscardOpen(false)}
        title="¿Descartar los cambios del borrador?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDiscardOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={discardDraft} disabled={busy}>
              {busy ? "Descartando…" : "Descartar"}
            </Button>
          </>
        }
      >
        <p className="modal-body">
          Se borrará el borrador y todo quedará como antes de editar. Las
          versiones guardadas no cambian. Esta acción no se puede deshacer.
        </p>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !busy && setDeleteTarget(null)}
        title={`¿Eliminar la versión ${deleteTarget?.version_number ?? ""}?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={busy}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => deleteTarget && removeVersion(deleteTarget)}
              disabled={busy}
            >
              {busy ? "Eliminando…" : "Eliminar"}
            </Button>
          </>
        }
      >
        <p className="modal-body">
          Se eliminará esta versión de forma permanente. Esta acción no se puede
          deshacer.
        </p>
      </Modal>

      {syncTarget && (
        <N8nSyncModal
          clientId={id}
          versionId={syncTarget.versionId}
          versionNumber={syncTarget.versionNumber}
          versionContent={syncTarget.versionContent}
          onClose={() => setSyncTarget(null)}
          onDone={({ pushed, failed }) => {
            if (pushed > 0 && failed === 0) showToast(`Sincronizado con n8n (${pushed}).`);
            else if (failed > 0) showToast(`Sincronización con ${failed} error(es).`);
          }}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
