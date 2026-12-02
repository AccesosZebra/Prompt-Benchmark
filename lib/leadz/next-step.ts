import type { LeadzError } from "./client.ts";

/**
 * What to do after a failed PUT. Pure, so it is tested on its own.
 *
 * - 502 and network errors are fast failures: one retry with the same number.
 *   A timeout is not retried here (that would be another 30 s inside the
 *   request), nor 429 (LeadZ asks for 60 s): both end in error, and the
 *   card's "Reintentar" sends again.
 * - version_vieja / version_en_uso mean LeadZ already holds that number (the
 *   instance was linked before, or an answer was lost): jump past it, once.
 * - anything else will not fix itself by repeating.
 */
export function nextStep(
  error: LeadzError,
  sent: number,
  done: { retried: boolean; bumped: boolean },
): { action: "retry" | "bump"; version: number } | { action: "stop" } {
  if (!done.retried && (error.codigo === "red" || error.status === 502)) {
    return { action: "retry", version: sent };
  }
  if (
    !done.bumped &&
    (error.codigo === "version_vieja" || error.codigo === "version_en_uso") &&
    typeof error.version_actual === "number"
  ) {
    return { action: "bump", version: Math.max(error.version_actual, sent) + 1 };
  }
  return { action: "stop" };
}
