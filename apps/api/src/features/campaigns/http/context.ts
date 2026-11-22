/**
 * The campaign routes' context for one request: the signed-in member, the
 * sequences' event runtime and Workflows (so tests' recording Workflows
 * stand in, `setSequenceRunsFactory`), the request's logger and
 * correlation id.
 */
import type { Context } from "hono";
import type { AppEnv } from "../../../http/types.ts";
import { enrolContextOf } from "../../sequences/http/context.ts";
import type { CampaignContext } from "../definitions.ts";

export async function campaignContextOf(c: Context<AppEnv>): Promise<CampaignContext> {
  const enrolling = await enrolContextOf(c);
  return {
    runtime: enrolling.runtime,
    logger: enrolling.logger,
    correlationId: enrolling.correlationId,
    runs: enrolling.runs,
    member: { workspaceId: enrolling.workspaceId, userId: enrolling.userId },
  };
}
