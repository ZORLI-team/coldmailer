/**
 * Whether the values an approval gives fill every slot its sequence's emails
 * need (AC-F041-1), and every company and mailbox tag they use has a value
 * in each mailbox they may leave from (CR-164).
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { slotsOf } from "@ce/core/templates";
import { isSenderSlot, missingMergeTags } from "../merge-tags/missing.ts";
import { sequenceDefinition, type EnrolContext } from "../sequences/index.ts";
import { REVIEW_ERRORS } from "./errors.ts";

/** Refuses a sequence whose emails need a slot these values leave empty. */
export async function assertSequenceFilled(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  sequenceId: string,
  mailboxIds: readonly string[],
  values: { data: Record<string, string | null>; ai: Record<string, string> },
  /** The campaign's own subject lines for the first email, if it has any (CR-220). */
  subjects: readonly string[] = [],
) {
  const { steps } = await sequenceDefinition(enrolling.runtime, workspaceId, sequenceId);
  const emails = [...subjects, ...steps.flatMap((step) => [step.subject ?? "", step.body])];
  const needed = slotsOf(...emails).filter(
    (slot) => slot.required && !(slot.kind === "data" && isSenderSlot(slot.name)),
  );
  const missing = needed
    .filter(
      (slot) =>
        ((slot.kind === "ai" ? values.ai[slot.name] : values.data[slot.name]) ?? null) === null,
    )
    .map((slot) => (slot.kind === "ai" ? `ai:${slot.name}` : slot.name));
  for (const { tags } of await missingMergeTags(enrolling.runtime.db.forWorkspace(workspaceId), {
    mailboxIds,
    emails,
    footer: null,
  }))
    missing.push(...tags);
  if (missing.length > 0) throw new AppError(REVIEW_ERRORS.slotsMissing, { details: { missing } });
}
