/** A review request that failed: what the API said, in words where it is known, with the reference. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t, type MessageKey } from "../../../messages/index.ts";

const KNOWN: Readonly<Record<string, MessageKey>> = {
  "auth.forbidden": "review.forbidden",
  "review.not_enrollable": "review.problem.notEnrollable",
  "review.time_zone_needed": "review.problem.timeZone",
  "review.sequence_slots_missing": "review.problem.slots",
  "review.angle_flagged": "review.problem.flagged",
  "review.already_reviewed": "review.problem.decided",
  "sequence.already_enrolled": "review.problem.enrolled",
  "calibration.no_companies": "review.problem.noCompanies",
  "proposal.no_longer_applies": "review.problem.stale",
};

export function Problem({ error }: { error: ApiError | null | undefined }) {
  if (error === null || error === undefined) return null;
  const known = KNOWN[error.code];
  return (
    <Notice tone="caution" title={t("review.problemTitle")} role="alert">
      {known === undefined ? error.message : t(known)}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
