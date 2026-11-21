/**
 * What one deployment check (T-087) answers: `pass` with what it found,
 * `off` when the section is not set up yet, or `fail` with the reason, as
 * the API's error body says it (code, message and safe details), never a
 * secret. A check never changes anything.
 */
import { toAppError, type AppErrorJson } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { SETUP_ERRORS } from "../setup/index.ts";
import { DEPLOYMENT_ERRORS } from "./errors.ts";

export const DEPLOYMENT_CHECKS = [
  "vault",
  "buildbase",
  "api_token",
  "app_origins",
  "webhook_secret",
  "model_gateway",
  "tracking",
  "billing",
  "mcp",
] as const;
export type DeploymentCheck = (typeof DEPLOYMENT_CHECKS)[number];

export type CheckDetails = Record<string, string | number>;

export interface CheckResult {
  check: DeploymentCheck;
  status: "pass" | "fail" | "off";
  /** When the check ran, in milliseconds since the epoch. */
  checkedAt: number;
  /** What a passing check found, such as the number of workspaces. */
  details: CheckDetails;
  /** Why it failed or is off. */
  problem: AppErrorJson | null;
}

/** Codes that mean "not set up yet" rather than "broken". */
const OFF_CODES: ReadonlySet<string> = new Set([
  SETUP_ERRORS.required.code,
  DEPLOYMENT_ERRORS.webhookSecretMissing.code,
  DEPLOYMENT_ERRORS.gatewayNotSet.code,
]);

/** Runs `probe`; its failure becomes the result's problem, logged by code only. */
export async function runCheck(
  check: DeploymentCheck,
  probe: () => Promise<CheckDetails>,
  context: {
    logger: Logger;
    now: () => number;
    /** A feature's own codes for "not set up yet". */
    offCodes?: readonly string[];
  },
): Promise<CheckResult> {
  try {
    const details = await probe();
    context.logger.info("deployment check passed", { check });
    return { check, status: "pass", checkedAt: context.now(), details, problem: null };
  } catch (error) {
    const failure = toAppError(error);
    const off = OFF_CODES.has(failure.code) || (context.offCodes ?? []).includes(failure.code);
    const status = off ? "off" : "fail";
    context.logger.warn("deployment check did not pass", { check, status, code: failure.code });
    return { check, status, checkedAt: context.now(), details: {}, problem: failure.toJSON() };
  }
}
