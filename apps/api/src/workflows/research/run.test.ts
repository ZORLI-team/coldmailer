// T-048: the loop of one research run's Workflow, driven by a fake runner.
import { describe, expect, it } from "vitest";
import { EMPTY_STATE, FAIL_STEP, runResearch, type ResearchStep, type StepRunner } from "./run.ts";

function recordingRunner() {
  const log: string[] = [];
  const runner: StepRunner = {
    step: (name, run) => {
      log.push(name);
      return run();
    },
    close: (name, run) => {
      log.push(name);
      return run();
    },
  };
  return { log, runner };
}

const next = (name: string): ResearchStep<null> => ({
  name,
  run: (_context, state) => Promise.resolve({ kind: "continue", state }),
});

describe("the research loop", () => {
  it("runs each step durably in order, handing on the state, until one ends the run", async () => {
    const { log, runner } = recordingRunner();
    const seen: unknown[] = [];
    const steps: ResearchStep<null>[] = [
      {
        name: "read pages",
        run: () =>
          Promise.resolve({ kind: "continue", state: { ...EMPTY_STATE, siteThin: "blocked" } }),
      },
      {
        name: "save",
        run: (_context, state) => {
          seen.push(state.siteThin);
          return Promise.resolve({ kind: "end", outcome: { status: "thin", reason: "blocked" } });
        },
      },
      next("never"),
    ];
    const outcome = await runResearch(runner, steps, null, () =>
      Promise.resolve({ status: "failed", reason: "error" }),
    );
    expect(outcome).toEqual({ status: "thin", reason: "blocked" });
    expect(log).toEqual(["read pages", "save"]);
    expect(seen).toEqual(["blocked"]);
  });

  it("ends the run as failed in one more step when a step still throws after its retries", async () => {
    const { log, runner } = recordingRunner();
    const outcome = await runResearch(
      runner,
      [next("read pages"), { name: "extract", run: () => Promise.reject(new Error("D1 down")) }],
      null,
      () => Promise.resolve({ status: "failed", reason: "error" }),
    );
    expect(outcome).toEqual({ status: "failed", reason: "error" });
    expect(log).toEqual(["read pages", "extract", FAIL_STEP]);
  });
});
