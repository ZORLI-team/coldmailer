// CR-233: "Research the rest" when more companies wait than one request
// takes: a second button goes on until none waits, and the progress says so.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import {
  PERSONA_ID,
  personaResearch,
  personaRoutes,
  RESEARCH,
  RESEARCH_START,
} from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const NOW = Date.UTC(2026, 11, 26);
const running = {
  id: "evt_01JD0000000000000000000001",
  personaVersion: 3,
  status: "running",
  stopReason: null,
  requestedAt: NOW,
  finishedAt: null,
  counts: {
    queued: 0,
    running: 1,
    researched: 0,
    failed: 0,
    skipped: 0,
    replaced: 0,
    waiting: 0,
  },
  items: [
    {
      companyId: "co_01JD0000000000000000000011",
      name: "Company 1",
      domain: "company1.example",
      outcome: "running",
      reason: null,
    },
  ],
};

describe("research all of a persona's companies", () => {
  it("CR-233 more than one request's worth can be researched to the end", async () => {
    const going = {
      ...running,
      untilDone: true,
      startedBefore: 190,
      skippedBefore: 10,
    };
    const state = { asked: false };
    const network = installNetwork(
      personaRoutes({
        [RESEARCH]: () =>
          json(
            200,
            personaResearch({
              waiting: 100,
              waitingMore: true,
              batch: state.asked ? going : null,
            }),
          ),
        [RESEARCH_START]: () => {
          state.asked = true;
          return json(202, personaResearch({ batch: going }));
        },
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const section = within(await screen.findByRole("region", { name: "Research the rest" }));
    await userEvent.click(
      await section.findByRole("button", { name: "Research all, one after another" }),
    );
    await waitFor(() => {
      expect(network.sent(RESEARCH_START)[0]?.body).toEqual({ untilDone: true });
    });
    await section.findByText(/It goes on until no company waits: 200 went before these\./);
    const checked = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false } },
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    expect(checked.violations).toEqual([]);
  });
});
