/** Who a member value may be set on (CR-128): a member of the workspace. */
import { AppError } from "@ce/core/errors";
import type { Context } from "hono";
import type { AppEnv } from "../../../http/types.ts";
import { isMember } from "../../../platform/ownership/http/members.ts";
import { ATTRIBUTE_ERRORS } from "../errors.ts";

/** Refuses a member id that is not a member of the workspace (`attribute.member_not_found`, 404). */
export async function checkMember(
  c: Context<AppEnv>,
  memberId: string,
  callerId: string,
): Promise<void> {
  if (!(await isMember(c, memberId, callerId)))
    throw new AppError(ATTRIBUTE_ERRORS.memberNotFound, { details: { memberId } });
}
