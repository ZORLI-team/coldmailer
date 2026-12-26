/**
 * Whether the values an approval gives fill every slot its sequence's emails
 * need (AC-F041-1), and every company and mailbox tag they use has a value
 * in each mailbox they may leave from (CR-164); and whether the first email
 * keeps to the limits it is sent with (CR-222).
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { assertFirstEmailLint, renderTemplate, slotsOf } from "@ce/core/templates";
import { isSenderSlot, missingMergeTags } from "../merge-tags/missing.ts";
import { mergeTagValues, overlaid } from "../merge-tags/values.ts";
import { sendingPolicy } from "../send/index.ts";
import { sequenceDefinition, type EnrolContext } from "../sequences/index.ts";
import { REVIEW_ERRORS } from "./errors.ts";

/** Refuses a sequence whose emails need a slot these values leave empty, or make the first too long. */
export async function assertSequenceFilled(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  {
    sequenceId,
    mailboxIds,
    subjects,
  }: {
    readonly sequenceId: string;
    readonly mailboxIds: readonly string[];
    /** The campaign's own subject lines for the first email, if it has any (CR-220). */
    readonly subjects: readonly string[];
  },
  values: { data: Record<string, string | null>; ai: Record<string, string> },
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
  const workspace = enrolling.runtime.db.forWorkspace(workspaceId);
  for (const { tags } of await missingMergeTags(workspace, {
    mailboxIds,
    emails,
    footer: null,
  }))
    missing.push(...tags);
  if (missing.length > 0) throw new AppError(REVIEW_ERRORS.slotsMissing, { details: { missing } });
  // Sending holds the first email to these limits too, and there it would end the sequence (CR-222).
  const [first] = steps;
  const [mailboxId] = mailboxIds;
  if (first === undefined || mailboxId === undefined) return;
  const tags = await mergeTagValues(workspace, mailboxId as Id<"mbx">, [first.body]);
  const { text } = renderTemplate(
    { subject: "", body: first.body },
    { data: overlaid(values.data, tags), ai: values.ai },
  );
  const { runtime, logger } = enrolling;
  assertFirstEmailLint(text, (await sendingPolicy(runtime, logger, workspaceId)).lint);
}
