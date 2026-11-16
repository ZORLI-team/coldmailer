// @ts-check
/**
 * One stage of the round trip becomes one check in the report; a thrown
 * error fails it with the error's code. Stages that wait poll until their
 * verdict or E2E_WAIT_MINUTES.
 */
import { problemOf } from "./preconditions.mjs";
import { waitUntil } from "./wait.mjs";

/**
 * @typedef {import("./preconditions.mjs").Context & {
 *   mailbox: import("./preconditions.mjs").SenderMailbox,
 *   subject: string,
 * }} FlowContext
 */

/**
 * Runs one stage; its outcome is a check. Answers the stage's value, or null when it failed.
 * @template T
 * @param {FlowContext} ctx
 * @param {{ id: string, label: string, stage?: "flow" | "delivery" }} check
 * @param {() => Promise<{ ok: boolean, detail: string, value: T }>} run
 * @returns {Promise<T | null>}
 */
export async function stage(ctx, check, run) {
  const where = check.stage ?? "flow";
  try {
    const { ok, detail, value } = await run();
    ctx.report[ok ? "pass" : "fail"]({ id: check.id, label: check.label, stage: where, detail });
    return ok ? value : null;
  } catch (error) {
    ctx.report.fail({ id: check.id, label: check.label, stage: where, detail: problemOf(error) });
    return null;
  }
}

/**
 * @template T
 * @param {FlowContext} ctx
 * @param {() => Promise<T>} read
 * @param {(value: T) => "done" | "failed" | "waiting"} settled
 */
export function waitFor(ctx, read, settled) {
  return waitUntil({ clock: ctx.clock, minutes: ctx.config.waitMinutes, read, settled });
}
