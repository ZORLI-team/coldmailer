// CR-151: which setup step a screen belongs to, and what comes after it.
import { describe, expect, it } from "vitest";
import { stepAfter, stepOfScreen } from "../src/routes/home/components/setup-path-steps.ts";
import type { HomeStep, StepId, StepStatus } from "../src/routes/home/components/steps.ts";

const IDS: readonly StepId[] = [
  "mailbox",
  "domain",
  "offer",
  "persona",
  "sequence",
  "companies",
  "calibrate",
  "campaign",
];
const steps = (status: Partial<Record<StepId, StepStatus>>) =>
  IDS.map((id, index) => ({ id, number: index + 1, status: status[id] ?? "todo" }) as HomeStep);
const at = (path: string, all: readonly HomeStep[]) => stepOfScreen(path, all)?.id ?? null;
const after = (id: StepId, all: readonly HomeStep[]) => {
  const current = all.find((step) => step.id === id);
  return current === undefined ? null : (stepAfter(current, all)?.id ?? null);
};

describe("the setup path", () => {
  it("CR-151 names the step of each screen; a persona's screens calibrate once companies are in", () => {
    const fresh = steps({});
    expect(at("/mailboxes/connect", fresh)).toBe("mailbox");
    expect(at("/mailboxes/domains", fresh)).toBe("domain");
    expect(at("/personas/new", fresh)).toBe("persona");
    expect(at("/personas/per_1", steps({ persona: "done", companies: "done" }))).toBe("calibrate");
    for (const elsewhere of ["/", "/inbox", "/settings/people", "/offersx"])
      expect(at(elsewhere, fresh)).toBeNull();
  });

  it("CR-151 goes on past what is done or waiting, comes back for what was skipped, and ends", () => {
    expect(after("mailbox", steps({ offer: "done", domain: "waiting" }))).toBe("persona");
    const done = Object.fromEntries(IDS.map((id) => [id, "done"])) as Record<StepId, StepStatus>;
    expect(after("campaign", steps({ ...done, domain: "todo" }))).toBe("domain");
    expect(after("campaign", steps({ ...done, domain: "waiting" }))).toBe("domain");
    expect(after("campaign", steps(done))).toBeNull();
  });
});
