/**
 * The loop of one research run's Workflow (F-037): each step of
 * `steps.ts` runs as a durable step (its answer is kept, so a replay never
 * reads a site or asks a model twice) and hands the next one its state,
 * until a step ends the run. A step that still throws after the Workflow's
 * retries ends the run as failed (`error`) in one more step. The loop
 * knows nothing of Workflows: tests drive it with a fake runner.
 */
import type { SignalReading } from "@ce/core/site-signals";
import type { ResearchPage } from "@ce/db";
import type { Extraction } from "./extract/extract.ts";
import type { SiteThinReason } from "./fetch/fetcher.ts";
import type { ExtractFocus } from "./prompts/extract-v2.ts";

/** What the steps hand on: small, plain data (a Workflow keeps each step's answer). */
export interface ResearchState {
  readonly pages: readonly ResearchPage[];
  /** Why the site could not be read, or null. */
  readonly siteThin: SiteThinReason | null;
  /** What the persona looks for, from the version the run reads for. */
  readonly focus: ExtractFocus | null;
  readonly extraction: Extraction | null;
  /** The site signals the stored pages show (CR-141); null or missing before `detect signals`, or when no page was read. */
  readonly signals?: SignalReading | null;
}

export const EMPTY_STATE: ResearchState = Object.freeze({
  pages: [],
  siteThin: null,
  focus: null,
  extraction: null,
});

export interface RunOutcome {
  readonly status: "completed" | "thin" | "failed" | "stopped";
  /** The thin, failure or stop reason, or null. */
  readonly reason: string | null;
}

export type StepAnswer =
  | { readonly kind: "continue"; readonly state: ResearchState }
  | { readonly kind: "end"; readonly outcome: RunOutcome };

export interface ResearchStep<Context> {
  /** The durable step's name; unique within a run. */
  readonly name: string;
  run(context: Context, state: ResearchState): Promise<StepAnswer>;
}

export interface StepRunner {
  /** Runs one step durably, retried as the Workflow is configured. */
  step(name: string, run: () => Promise<StepAnswer>): Promise<StepAnswer>;
  /** Runs the closing step of a run that failed. */
  close(name: string, run: () => Promise<RunOutcome>): Promise<RunOutcome>;
}

export const FAIL_STEP = "fail";

export async function runResearch<Context>(
  runner: StepRunner,
  steps: readonly ResearchStep<Context>[],
  context: Context,
  fail: (context: Context) => Promise<RunOutcome>,
): Promise<RunOutcome> {
  let state = EMPTY_STATE;
  try {
    for (const step of steps) {
      const answer = await runner.step(step.name, () => step.run(context, state));
      if (answer.kind === "end") return answer.outcome;
      state = answer.state;
    }
  } catch {
    return await runner.close(FAIL_STEP, () => fail(context));
  }
  return { status: "stopped", reason: "no_save_step" };
}
