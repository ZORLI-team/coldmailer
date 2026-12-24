/**
 * A person's approval of one first email. One that cannot be approved at
 * all, such as for an address that must not be written to, also leaves the
 * group whose sample it is in (CR-185), so another is read in its place.
 */
import { isAppError, toAppError } from "@ce/core/errors";
import { CAMPAIGN_ERRORS } from "../../campaigns/index.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { SEQUENCE_ERRORS } from "../../sequences/index.ts";
import { approveAngle, type ApproveContext, type ApproveInput } from "../approve.ts";
import { REVIEW_ERRORS } from "../errors.ts";
import { finishGroupsOf } from "./finish.ts";
import { leaveGroups } from "./store.ts";

// Read when it is asked, not when this file loads: sequences and review load each other.
const never = (code: string): boolean =>
  [
    REVIEW_ERRORS.notEnrollable,
    REVIEW_ERRORS.offerDiffers,
    REVIEW_ERRORS.alreadyEmailing,
    CAMPAIGN_ERRORS.companyClaimed,
    CAMPAIGN_ERRORS.doNotContact,
    CAMPAIGN_ERRORS.coolingDown,
    SEQUENCE_ERRORS.suppressed,
    SEQUENCE_ERRORS.alreadyEnrolled,
  ].some((error) => error.code === code);

export async function approveOne(
  context: ApproveContext,
  member: PersonaViewer,
  input: ApproveInput,
) {
  const { runtime, logger, correlationId } = context.enrolling;
  try {
    const approved = await approveAngle(context, member, input);
    // The approval stands whatever happens here: starting the next group ends this one too.
    await finishGroupsOf({ runtime, logger, correlationId }, member, input).catch(
      (error: unknown) => {
        const { code, kind } = toAppError(error);
        logger.warn("group not finished", { code, kind });
      },
    );
    return approved;
  } catch (error) {
    if (isAppError(error) && never(error.code))
      await leaveGroups(runtime.db.forWorkspace(member.workspaceId), input, error.code);
    throw error;
  }
}
