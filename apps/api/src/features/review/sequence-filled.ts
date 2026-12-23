/** Whether the values an approval gives fill every slot its sequence's emails need (AC-F041-1). */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { slotsOf } from "@ce/core/templates";
import { sequenceDefinition, type EnrolContext } from "../sequences/index.ts";
import { REVIEW_ERRORS } from "./errors.ts";

/** Refuses a sequence whose emails need a slot these values leave empty. */
export async function assertSequenceFilled(
  enrolling: EnrolContext,
  workspaceId: Id<"ws">,
  sequenceId: string,
  values: { data: Record<string, string | null>; ai: Record<string, string> },
) {
  const { steps } = await sequenceDefinition(enrolling.runtime, workspaceId, sequenceId);
  const needed = slotsOf(...steps.flatMap((step) => [step.subject ?? "", step.body])).filter(
    (slot) => slot.required,
  );
  const missing = needed
    .filter(
      (slot) =>
        ((slot.kind === "ai" ? values.ai[slot.name] : values.data[slot.name]) ?? null) === null,
    )
    .map((slot) => (slot.kind === "ai" ? `ai:${slot.name}` : slot.name));
  if (missing.length > 0) throw new AppError(REVIEW_ERRORS.slotsMissing, { details: { missing } });
}
