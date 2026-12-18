/**
 * What one unit of work used, for hosted credits (CR-051, CR-069, CR-072):
 * the tokens of its model calls the instance paid for (its own AI, D-016,
 * or a provider key of the instance's; a call on a workspace's own provider
 * key is paid by that key and not counted)
 * and the time its Browser Run reads took. `meteredRunner` and
 * `meteredBrowser` wrap the model runner and the `BROWSER` binding of the
 * work; `creditsOf` turns the total into credits, rounded up.
 */
import { BILLING_BROWSER_SECONDS_PER_CREDIT, BILLING_TOKENS_PER_CREDIT } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { MODEL_ERRORS, type ModelTokens } from "@ce/core/models";
import type { BrowserQuickActions } from "../../agents/persona-builder/tools/read-pages.ts";
import type { Answered, ModelRunner } from "../../features/models/index.ts";

const MS_PER_SECOND = 1000;
/** The provider of the instance's own AI (the Workers AI binding or the instance's account). */
export const HOSTED_MODEL_PROVIDER = "workers-ai";

export interface Meter {
  /** Tokens the instance paid for, input and output. */
  tokens: number;
  /** Browser Run time, in milliseconds. */
  browserMs: number;
}

export function newMeter(): Meter {
  return { tokens: 0, browserMs: 0 };
}

/** The credits the work used, each part rounded up. */
export function creditsOf(meter: Meter): number {
  const tokens = Math.ceil(meter.tokens / BILLING_TOKENS_PER_CREDIT);
  const seconds = meter.browserMs / MS_PER_SECOND;
  return tokens + Math.ceil(seconds / BILLING_BROWSER_SECONDS_PER_CREDIT);
}

/**
 * Counts what the instance paid for: every call not on the workspace's own
 * key, whichever provider answered (CR-139). An answer that does not say
 * whose key paid counts when the instance's own AI answered.
 */
function count(meter: Meter, answer: Answered & { tokens: ModelTokens }): void {
  const paidByInstance =
    answer.keySource === undefined
      ? answer.provider === HOSTED_MODEL_PROVIDER
      : answer.keySource !== "workspace";
  if (paidByInstance) meter.tokens += answer.tokens.input + answer.tokens.output;
}

/** The runner, counting the tokens of each answer the instance paid for on `meter`. */
export function meteredRunner(runner: ModelRunner, meter: Meter): ModelRunner {
  return Object.freeze({
    async chat(call, input) {
      const answer = await runner.chat(call, input);
      count(meter, answer);
      return answer;
    },
    async structured(call, input) {
      const answer = await runner.structured(call, input);
      count(meter, answer);
      return answer;
    },
    async embed(call, input) {
      const answer = await runner.embed(call, input);
      count(meter, answer);
      return answer;
    },
  } satisfies ModelRunner);
}

/** The Browser Run binding, adding the time of each read to `meter`, answered or not. */
export function meteredBrowser(
  browser: BrowserQuickActions,
  meter: Meter,
  now: () => number,
): BrowserQuickActions {
  return Object.freeze({
    async quickAction(action, options) {
      const started = now();
      try {
        return await browser.quickAction(action, options);
      } finally {
        meter.browserMs += Math.max(0, now() - started);
      }
    },
  } satisfies BrowserQuickActions);
}

/**
 * A runner for work the workspace has no credits for: every call is refused
 * as the workspace's AI spending limit (`model.spend_cap_reached`, details
 * `reason: insufficient_credits`), so work that lands for a person when
 * the spend cap is reached (a reply draft: Needs your input) waits the
 * same way until credits are bought.
 */
export function creditsRefusedRunner(): ModelRunner {
  const refuse = () =>
    Promise.reject(
      new AppError(MODEL_ERRORS.spendCapReached, { details: { reason: "insufficient_credits" } }),
    );
  return Object.freeze({ chat: refuse, structured: refuse, embed: refuse } satisfies ModelRunner);
}
