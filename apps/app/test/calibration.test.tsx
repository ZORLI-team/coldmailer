// Calibration on the persona screen (AC-F041-2) in jsdom: the sample with
// marks, a suggested change applied, research started, and a sample read
// again while its research runs (CR-139).
import { RESEARCH_PROGRESS_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { PERSONA_ID } from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { APPLY, calibration, CALIBRATION, MARK, reviewRoutes, START } from "./fixtures/review.ts";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("calibration on the persona screen", () => {
  it("AC-F041-2 lists the sample with marks, marks a company, and applies a suggested change", async () => {
    const network = installNetwork(
      reviewRoutes({
        [MARK]: () => json(200, calibration()),
        [APPLY]: () => json(200, { version: 4 }),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const panel = within(await screen.findByRole("region", { name: "Check 3 sample companies" }));
    await panel.findByText("1 of 3 rated");
    const lumen = within(panel.getByRole("group", { name: "Your call on Lumen Works" }));
    expect(lumen.getByRole("button", { name: "Not a fit" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    const kiln = within(panel.getByRole("group", { name: "Your call on Kiln and Co" }));
    expect(kiln.getByRole("button", { name: "Fit" })).toHaveProperty("disabled", true);
    const northwind = within(panel.getByRole("group", { name: "Your call on Northwind Studio" }));
    await userEvent.click(northwind.getByRole("button", { name: "Fit" }));
    await waitFor(() => {
      expect(network.sent(MARK)[0]?.body).toEqual({ mark: "fit" });
    });
    panel.getByText("Ask for a closer match: 67 of 100");
    await userEvent.click(panel.getByRole("button", { name: "Apply" }));
    await screen.findByText("Saved version 4");
    expect(network.sent(APPLY)[0]?.body).toEqual({ key: "raise_threshold:67" });
    expect(await violations()).toEqual([]);
  });

  it("CR-139 a sample company still being researched is read again until research ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const done = calibration();
      const sample = done.calibration.sample.map((company) => ({
        ...company,
        research: "completed",
        brief: company.brief ?? "Pottery studio selling wholesale.",
      }));
      let reads = 0;
      installNetwork(
        reviewRoutes({
          [CALIBRATION]: () => {
            reads += 1;
            return json(
              200,
              reads === 1 ? done : { ...done, calibration: { ...done.calibration, sample } },
            );
          },
        }),
      );
      renderAppAt(`/personas/${PERSONA_ID}`);
      const panel = within(await screen.findByRole("region", { name: "Check 3 sample companies" }));
      await panel.findByText("Researching now");
      await vi.advanceTimersByTimeAsync(RESEARCH_PROGRESS_REFRESH_SECONDS * MS_PER_SECOND);
      await panel.findByText("Pottery studio selling wholesale.");
      expect(panel.queryByText("Researching now")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("AC-F041-2 before a calibration, research of the sample can be started", async () => {
    const network = installNetwork(
      reviewRoutes({
        [CALIBRATION]: () => json(200, calibration({ calibration: null, proposals: [] })),
        [START]: () => json(201, calibration()),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const panel = within(await screen.findByRole("region", { name: "Check 10 sample companies" }));
    await userEvent.click(
      await panel.findByRole("button", { name: "Research 10 sample companies" }),
    );
    await waitFor(() => {
      expect(network.sent(START)).toHaveLength(1);
    });
  });
});
