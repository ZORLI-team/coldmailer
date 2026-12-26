// CR-145 (audit finding R7): in a thread, a message we sent folds its opens
// and clicks (F-047), people only unless asked, and the draft folds its
// earlier versions (F-012). Each is read only once opened. Fake ids only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { DRAFT, FIRST_EMAIL, inboxRoutes, installSockets, PRIYA } from "./fixtures/inbox.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
  installSockets();
});

const ACTIVITY = `GET ${API}/v1/tracking/messages/${FIRST_EMAIL}/activity`;
const ACTIVITY_ALL = `${ACTIVITY}?include=all`;
const VERSIONS = `GET ${API}/v1/drafts/${DRAFT}/versions`;

function activity(include: "people" | "all") {
  const person = {
    id: "trk_1",
    kind: "click",
    linkPosition: 1,
    label: "person",
    reason: null,
    occurredAt: Date.UTC(2026, 11, 17, 9, 30),
  };
  const scanner = {
    id: "trk_2",
    kind: "open",
    linkPosition: null,
    label: "machine",
    reason: "scanner_user_agent",
    occurredAt: Date.UTC(2026, 11, 17, 9, 1),
  };
  return {
    messageId: FIRST_EMAIL,
    include,
    opens: include === "all" ? 1 : 0,
    clicks: 1,
    events: include === "all" ? [person, scanner] : [person],
    more: false,
  };
}

function version(number: number, overrides: Record<string, unknown> = {}) {
  return {
    version: number,
    attempt: 1,
    status: "passed",
    body: `Version ${String(number)} of the reply.`,
    details: { claims: [], sources: {}, nextStep: "Book a call", unanswerable: [] },
    failedChecks: [],
    instruction: null,
    provider: "workers-ai",
    model: "Claude",
    promptVersion: "drafting@3",
    requestedBy: "system",
    createdAt: Date.UTC(2026, 11, 17, 10, number),
    ...overrides,
  };
}

async function openThread(): Promise<HTMLElement> {
  renderAppAt(`/inbox?thread=${PRIYA}`);
  return screen.findByRole("region", {
    name: "Conversation: Chasing 40+ retainer invoices each month",
  });
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("a thread's history", () => {
  it("CR-145 a sent message shows its opens and clicks once opened, people only unless asked", async () => {
    const network = installNetwork(
      inboxRoutes({
        [ACTIVITY]: () => json(200, activity("people")),
        [ACTIVITY_ALL]: () => json(200, activity("all")),
      }),
    );
    const thread = await openThread();
    const summary = (await within(thread).findAllByText("Opens and clicks"))[0];
    if (summary === undefined) throw new Error("no activity disclosure");
    expect(network.sent(ACTIVITY)).toHaveLength(0);
    await userEvent.click(summary);
    expect(await within(thread).findByText("0 opens, 1 clicks")).toBeTruthy();
    expect(within(thread).getByText(/Clicked link 1, .*A person/)).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(
      within(thread).getByRole("button", { name: "Include machines and scanners" }),
    );
    expect(await within(thread).findByText(/Opened, .*Machine/)).toBeTruthy();
    expect(network.sent(ACTIVITY_ALL)).toHaveLength(1);
  });

  it("CR-145 the draft folds its earlier versions, with a rewrite's instruction", async () => {
    const network = installNetwork(
      inboxRoutes({
        [VERSIONS]: () =>
          json(200, {
            items: [
              version(2, { instruction: "Shorter, and mention the pilot." }),
              version(1, { status: "failed", failedChecks: ["unsupported_figure"] }),
            ],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    const thread = await openThread();
    const form = await within(thread).findByRole("form", { name: "Reply" });
    expect(network.sent(VERSIONS)).toHaveLength(0);
    await userEvent.click(within(form).getByText("Earlier versions"));
    await waitFor(() => {
      expect(network.sent(VERSIONS)).toHaveLength(1);
    });
    expect(
      await within(form).findByText(/when asked: Shorter, and mention the pilot\./),
    ).toBeTruthy();
    expect(within(form).getByText("Did not pass: It uses a number no source gives.")).toBeTruthy();
    expect(within(form).getByText("Version 1 of the reply.")).toBeTruthy();
  });
});
