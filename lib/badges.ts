/**
 * Shared badge-derivation rules for the Library (docs/DESIGN-SYSTEM.md §Badges).
 * Single source of truth for the recency thresholds so cards and version lists
 * stay consistent.
 */
import { daysBetween } from "./format";
import type { BumpType } from "./version-utils";
import type { N8nHost } from "./db/clients";
import type { Crm } from "./crm";

export const NEW_CLIENT_MAX_DAYS = 15;
export const NEW_VERSION_MAX_DAYS = 5;

/** Label for the "where does this agent live" tag shown on every client. */
export const N8N_HOST_LABEL: Record<N8nHost, string> = {
  zebra: "n8n Zebra",
  own: "n8n propio",
};

/** The tag a client shows: a LeadZ agent has no n8n host, it lives in LeadZ. */
export function hostLabel(client: { crm: Crm; n8n_host: N8nHost }): string {
  return client.crm === "leadz" ? "LeadZ" : N8N_HOST_LABEL[client.n8n_host];
}

/** NEW: a non-legacy client created within the last 15 days. */
export function isNewClient(
  createdAt: string,
  isLegacy: boolean,
  now: number = Date.now(),
): boolean {
  return !isLegacy && daysBetween(createdAt, now) <= NEW_CLIENT_MAX_DAYS;
}

/** NEW VERSION: a recent major bump (production promotion) within 5 days. */
export function isNewVersion(
  bumpType: BumpType | null,
  createdAt: string | null,
  now: number = Date.now(),
): boolean {
  return (
    bumpType === "major" &&
    createdAt !== null &&
    daysBetween(createdAt, now) <= NEW_VERSION_MAX_DAYS
  );
}
