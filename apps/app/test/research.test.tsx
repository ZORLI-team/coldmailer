// CR-121: "Research the rest" in jsdom. On the persona screen, under
// calibration, it says how many companies wait for research and researches
// them; while a request runs it shows the progress and can stop it; once it
// ends it says how (finished, or stopped for lack of credits) with the
// companies it skipped and why, and links to Review. The campaign wizard's
// companies step offers the same. Every state passes axe.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPAIGN_ID, FOOTER, MAILBOX_ID, wizardRoutes } from "./fixtures/campaign-wizard.ts";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  PERSONA_ID,
  personaResearch,
  personaRoutes,
  RESEARCH,
  RESEARCH_START,
  RESEARCH_STOP,
} from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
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

const NOW = Date.UTC(2026, 10, 22);
const company = (index: number, outcome: string, reason: string | null = null) => ({
  companyId: `co_01JD00000000000000000000${String(index + 10)}`,
  name: `Company ${String(index)}`,
  domain: `company${String(index)}.example`,
  outcome,
  reason,
});

function batch(
  status: string,
  items: ReturnType<typeof company>[],
  stopReason = null as string | null,
) {
  const counts = {
    queued: 0,
    running: 0,
    researched: 0,
    failed: 0,
    skipped: 0,
    replaced: 0,
    waiting: 0,
  };
  for (const item of items) counts[item.outcome as keyof typeof counts] += 1;
  return {
    id: "evt_01JD0000000000000000000001",
    personaVersion: 3,
    status,
    stopReason,
    requestedAt: NOW,
    finishedAt: status === "running" ? null : NOW,
    counts,
    items,
  };
}

async function panel() {
  return within(await screen.findByRole("region", { name: "Research the rest" }));
}

describe("research the rest on the persona screen", () => {
  it("CR-121 says how many companies wait and researches them", async () => {
    const state = { asked: false };
    const network = installNetwork(
      personaRoutes({
        [RESEARCH]: () =>
          json(
            200,
            state.asked
              ? personaResearch({ batch: batch("running", [company(1, "queued")]) })
              : personaResearch({ waiting: 42 }),
          ),
        [RESEARCH_START]: () => {
          state.asked = true;
          return json(202, personaResearch({ batch: batch("running", [company(1, "queued")]) }));
        },
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const section = await panel();
    await section.findByText("42 companies wait for research with version 3.");
    section.getByText("Each company uses one research run from your plan. Up to 3 run at a time.");
    expect(await violations()).toEqual([]);
    await userEvent.click(section.getByRole("button", { name: "Research 42 companies" }));
    await waitFor(() => {
      expect(network.sent(RESEARCH_START)[0]?.body).toEqual({});
    });
    await screen.findByText("Research started for 1 company");
    await section.findByRole("button", { name: "Stop research" });
  });

  it("CR-121 shows a running request's progress, its companies and Review, and stops it", async () => {
    const running = batch("running", [
      company(1, "researched"),
      company(2, "running"),
      company(3, "queued"),
      company(4, "skipped", "do_not_contact"),
    ]);
    const network = installNetwork(
      personaRoutes({
        [RESEARCH]: () => json(200, personaResearch({ batch: running })),
        [RESEARCH_STOP]: () =>
          json(200, personaResearch({ batch: { ...running, status: "stopped" } })),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const section = await panel();
    await section.findByText("Researching: 1 of 3 done, 1 running, 1 waiting.");
    section.getByText("Skipped:");
    section.getByText("1 on your do-not-contact list");
    expect(section.getByRole("link", { name: "Open Review" }).getAttribute("href")).toBe("/review");
    await userEvent.click(section.getByText("Which companies?"));
    const table = within(section.getByRole("table"));
    table.getByText("Company 2");
    table.getByText("Researching");
    expect(await violations()).toEqual([]);
    await userEvent.click(section.getByRole("button", { name: "Stop research" }));
    await waitFor(() => {
      expect(network.sent(RESEARCH_STOP)).toHaveLength(1);
    });
  });

  it("CR-121 AC-F050-1 a request stopped for lack of credits says so, with what was not researched", async () => {
    installNetwork(
      personaRoutes({
        [RESEARCH]: () =>
          json(
            200,
            personaResearch({
              waiting: 2,
              batch: batch(
                "stopped",
                [
                  company(1, "researched"),
                  company(2, "failed", "no_credits"),
                  company(3, "skipped", "no_credits"),
                  company(4, "skipped", "no_credits"),
                ],
                "no_credits",
              ),
            }),
          ),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const section = await panel();
    await section.findByText("Research stopped: your workspace ran out of credits.");
    section.getByText("2 companies were not researched. Research the rest when you are ready.");
    section.getByText("2 not started: out of credits");
    section.getByRole("button", { name: "Research 2 companies" });
    expect(await violations()).toEqual([]);
  });

  it("CR-121 a finished request says how it went; with nothing waiting there is nothing to press", async () => {
    installNetwork(
      personaRoutes({
        [RESEARCH]: () =>
          json(
            200,
            personaResearch({
              waiting: 0,
              batch: batch("finished", [
                company(1, "researched"),
                company(2, "failed", "unreachable"),
                company(3, "skipped", "researched"),
              ]),
            }),
          ),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const section = await panel();
    await section.findByText("Research finished: 1 researched, 1 could not be read.");
    section.getByText("1 researched for this version already");
    section.getByText(
      "Every company is researched for version 3, being researched, or on your do-not-contact list.",
    );
    expect(section.queryByRole("button", { name: /^Research/ })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("CR-179 a finished request whose companies were researched again since says so, not that they failed", async () => {
    const items = [company(1, "researched"), company(2, "replaced"), company(3, "replaced")];
    installNetwork(
      personaRoutes({
        [RESEARCH]: () => json(200, personaResearch({ batch: batch("finished", items) })),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const section = await panel();
    await section.findByText(
      "Research finished: 1 researched, 0 could not be read. 2 were researched again later.",
    );
    await userEvent.click(section.getByText("Which companies?"));
    expect(section.getAllByText("Researched again later")).toHaveLength(2);
    expect(await violations()).toEqual([]);
  });

  it("CR-185 companies handed to agents are said to be with them", async () => {
    const items = [company(1, "researched"), company(2, "waiting"), company(3, "waiting")];
    installNetwork(
      personaRoutes({
        [RESEARCH]: () => json(200, personaResearch({ batch: batch("finished", items) })),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const section = await panel();
    await section.findByText(
      "Research finished: 1 researched, 0 could not be read. 2 are tasks for your agents.",
    );
    await userEvent.click(section.getByText("Which companies?"));
    expect(section.getAllByText("With your agents")).toHaveLength(2);
    expect(await violations()).toEqual([]);
  });

  it("CR-121 a refused request says why", async () => {
    installNetwork(
      personaRoutes({
        [RESEARCH]: () => json(200, personaResearch({ waiting: 2 })),
        [RESEARCH_START]: () =>
          apiError(409, "research_batch.running", {}, "Server words the app does not show."),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}`);
    const section = await panel();
    await userEvent.click(await section.findByRole("button", { name: "Research 2 companies" }));
    await section.findByText(/This persona's companies are being researched already/);
    expect(await violations()).toEqual([]);
  });
});

describe("research in the campaign wizard", () => {
  it("CR-121 the companies step offers to research the companies with the draft's persona", async () => {
    const fake = wizardRoutes(
      {
        name: "InvoiceBot to Agency finance lead",
        status: "draft",
        mailboxIds: [MAILBOX_ID],
        footer: FOOTER,
      },
      {},
      7,
    );
    const network = installNetwork(fake.routes);
    fake.attach(network);
    renderAppAt(`/campaigns/new?draft=${CAMPAIGN_ID}&step=companies`);
    const region = within(
      await screen.findByRole("region", { name: "Research them with Agency finance lead" }),
    );
    await region.findByText("7 companies wait for research with version 3.");
    region.getByRole("button", { name: "Research 7 companies" });
    expect(await violations()).toEqual([]);
  });
});
