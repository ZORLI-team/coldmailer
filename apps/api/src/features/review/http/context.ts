/**
 * The review routes' context for one request: the signed-in member, the
 * event runtime (the sequences' runtime, so enrolment and the decision use
 * one clock), the request's logger and correlation id; for approval, the
 * sequence engine's enrolment context and the contact gate (the
 * workspace's `contact_finding` settings and vault, and the instance's DNS
 * resolver); for calibration, the research Workflows. Tests replace the
 * research Workflows with `setReviewResearchRuns`.
 */
import type { Logger } from "@ce/core/logger";
import type { Context } from "hono";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { workerResearchRuns } from "../../../workflows/research/deps.ts";
import type { ResearchRuns, ResearchStarter } from "../../../workflows/research/index.ts";
import { contactAccountOf, contactsResolver } from "../../contacts/index.ts";
import { runtimeOn } from "../../sequences/deps.ts";
import { enrolContextOf } from "../../sequences/http/context.ts";
import type { ApproveContext } from "../approve.ts";

type RunsFactory = (logger: Logger) => Promise<ResearchRuns>;
let researchRuns: RunsFactory = workerResearchRuns;

/** Replaces how calibration reaches the research Workflows; answers the previous factory. Tests only. */
export function setReviewResearchRuns(next: RunsFactory): RunsFactory {
  const previous = researchRuns;
  researchRuns = next;
  return previous;
}

export async function reviewContextOf(c: Context<AppEnv>) {
  const member = await signedInUser(c);
  return {
    member,
    runtime: runtimeOn(c.env),
    logger: c.get("logger"),
    correlationId: c.get("correlationId"),
  };
}

export async function approveContextOf(c: Context<AppEnv>): Promise<ApproveContext> {
  const enrolling = await enrolContextOf(c);
  const { runtime, logger, workspaceId } = enrolling;
  const { MASTER_KEY } = setupSecretsOf(c.env);
  return {
    enrolling,
    gate: {
      runtime,
      logger,
      account: contactAccountOf(runtime, logger, workspaceId, MASTER_KEY),
      resolver: await contactsResolver(runtime, logger),
    },
  };
}

export async function starterOf(c: Context<AppEnv>): Promise<ResearchStarter> {
  const { runtime, logger } = await reviewContextOf(c);
  return { runtime, logger, runs: await researchRuns(logger) };
}
