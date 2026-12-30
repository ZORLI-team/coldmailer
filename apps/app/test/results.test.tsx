// T-054: the results screens (F-043). Totals, the reply rate by persona,
// and the tables by angle, step, mailbox and writer, measured by replies and
// never opens (AC-F043-1, AC-F043-2); every number opens the threads it
// counts, and each thread opens in the inbox (AC-F043-3). From a scripted
// network.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPAIGN_ID, CAMPAIGNS, campaignSummary } from "./fixtures/campaigns.ts";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { PERSONA_ID } from "./fixtures/personas.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { results, RESULTS, resultRoutes, THREAD_ID } from "./fixtures/results.ts";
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

describe("results", () => {
  it("AC-F043-1 shows sends, replies and rates by persona, angle, step, mailbox and writer, never opens", async () => {
    installNetwork(resultRoutes());
    renderAppAt("/results");
    await screen.findByRole("heading", { level: 1, name: "Results" });
    // The figure, and its series in the day by day charts (CR-206).
    expect((await screen.findAllByText("Positive replies")).length).toBeGreaterThan(1);
    expect(screen.getByRole("link", { name: "1,240 sent: show the threads" }).textContent).toBe(
      "1,240",
    );
    // CR-139: shares are of the 620 people contacted, not the 1,240 emails sent.
    expect(screen.getAllByText("15.5% of 620 people contacted")).toHaveLength(1);
    const chart = screen.getByRole("list", { name: "Reply rate and positive rate by persona" });
    expect(within(chart).getByText("Agency finance lead")).toBeTruthy();
    expect(within(chart).getByText("15.5% replied")).toBeTruthy();
    expect(within(chart).getByText("5% positive")).toBeTruthy();
    const angles = screen.getByRole("table", {
      name: "Sends, replies and positive replies by angle",
    });
    const angle = within(angles).getByRole("row", { name: /Hiring a billing role/ });
    expect(within(angle).getByText("8.3%")).toBeTruthy();
    const steps = screen.getByRole("table", { name: "Sends and replies by step" });
    expect(within(steps).getByText("1, first email")).toBeTruthy();
    expect(within(steps).getByText("53.1%")).toBeTruthy();
    expect(screen.getByRole("table", { name: "Sends and replies by mailbox" })).toBeTruthy();
    const writers = screen.getByRole("table", {
      name: "Drafts and the share sent without edits, by who wrote them",
    });
    expect(within(writers).getByText(/\(replies\)$/)).toBeTruthy();
    // Named for people by the agent, never by its key.
    expect(within(writers).getAllByText(/^Claude \((replies|first emails)\)$/)).toHaveLength(2);
    expect(within(writers).queryByText(/agent\//)).toBeNull();
    expect(within(writers).getByText("52.1%")).toBeTruthy();
    expect(screen.queryByText(/open rate|opened/i)).toBeNull();
    expect(screen.getByText("Measured by replies. Opens are never counted.")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-255 shows what came of it for each goal, and each persona's wins", async () => {
    installNetwork(resultRoutes());
    renderAppAt("/results");
    const wins = within(
      await screen.findByRole("table", { name: "How many people did what your goals ask for" }),
    );
    expect(
      wins.getByRole("row", { name: "Agreed to partner Partnership 3, 5 times in all" }),
    ).toBeTruthy();
    expect(wins.getByRole("row", { name: "The mention is live Mention or link 2" })).toBeTruthy();
    expect(screen.getByText(/of 620 people contacted did at least one of these/)).toBeTruthy();
    expect(screen.getByText("4 wins")).toBeTruthy();
  });

  it("CR-163 shows bounces, and results by the first email's subject line, each opening its threads", async () => {
    installNetwork(resultRoutes());
    renderAppAt("/results");
    const subjects = await screen.findByRole("table", {
      name: "Sends, replies, positive replies and bounces by the first email's subject line",
    });
    const row = within(subjects).getByRole("row", { name: /A quick question, {{first_name}}/ });
    const bounced = within(row).getByRole("link", { name: /3 bounced\. Show the threads$/ });
    const target = new URL(bounced.getAttribute("href") ?? "", "https://app.example").searchParams;
    expect(target.get("dimension")).toBe("subject");
    expect(target.get("key")).toBe("a quick question");
    expect(target.get("measure")).toBe("bounced");
    expect(screen.getByRole("link", { name: "3 bounces: show the threads" })).toBeTruthy();
    await userEvent.click(bounced);
    await screen.findByRole("heading", { level: 1, name: "Emails that bounced" });
  });

  it("CR-206 charts the period day by day, and how far people got", async () => {
    installNetwork(resultRoutes());
    renderAppAt("/results");
    const sent = await screen.findByRole("table", { name: "Emails sent each day" });
    expect(within(sent).getByRole("row", { name: "18 Dec 640" })).toBeTruthy();
    const replies = screen.getByRole("table", {
      name: "Replies, by the day people were first written to",
    });
    // Positive replies, then the other 40 of the day's 60.
    expect(within(replies).getByRole("row", { name: "18 Dec 20 40" })).toBeTruthy();
    const funnel = within(
      screen.getByRole("list", { name: "People contacted, replied, positive and with a meeting" }),
    );
    expect(funnel.getAllByRole("listitem").map((step) => step.textContent)).toEqual([
      "Contacted620",
      "Replied96 (15.5%)",
      "Positive31 (5%)",
      "Meeting booked14 (2.3%)",
    ]);
  });

  it("CR-259 a year is offered, and drawn by week", async () => {
    const first = Date.UTC(2025, 11, 20);
    const byDay = Array.from({ length: 365 }, (_, at) => ({
      day: new Date(first + at * 86_400_000).toISOString().slice(0, 10),
      ...{ sent: 2, replied: 1, positive: 0 },
    }));
    installNetwork(
      resultRoutes({ [`${RESULTS}?days=365`]: () => json(200, results({ days: 365, byDay })) }),
    );
    renderAppAt("/results?days=365");
    const sent = await screen.findByRole("table", { name: "Emails sent each week" });
    // 52 whole weeks, the day before them, and the heading.
    expect(within(sent).getAllByRole("row")).toHaveLength(54);
    expect(within(sent).getByRole("row", { name: "13 Dec 14" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Period" }).textContent).toBe("Last 365 days");
  });

  it("AC-F043-2 the screen offers no opens or clicks to include", async () => {
    installNetwork(resultRoutes());
    renderAppAt("/results");
    await screen.findByRole("table", { name: "Sends and replies by step" });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(/click/i)).toBeNull();
  });

  it("AC-F043-3 every number opens the threads it counts, and a thread opens in the inbox", async () => {
    installNetwork(resultRoutes());
    renderAppAt("/results");
    await screen.findByRole("table", { name: "Sends and replies by step" });
    const links = screen.getAllByRole("link", { name: /show the threads$/i });
    // 6 totals, 2 per persona, 3 for each angle, reason (CR-189) and step row, 4 per subject and mailbox, 2 per writer,
    // 3 steps of the funnel (CR-206).
    expect(links).toHaveLength(6 + 2 + 3 * 5 + 4 * 2 + 2 * 2 + 3);
    await userEvent.click(
      screen.getByRole("link", { name: "Agency finance lead: 5% positive. Show the threads" }),
    );
    await screen.findByRole("heading", { level: 1, name: "Positive replies" });
    expect(currentPath()).toContain("/results/threads");
    expect(currentPath()).toContain(`key=${PERSONA_ID}`);
    const list = await screen.findByRole("region", { name: "Threads" });
    const thread = await within(list).findByRole("link", { name: /Priya Raman/ });
    expect(thread.textContent).toContain("Northwind Studio · Interested");
    expect(await violations()).toEqual([]);
    await userEvent.click(thread);
    expect(currentPath()).toBe(`/inbox?thread=${THREAD_ID}`);
  });

  it("AC-F043-1 the address bar picks the campaign and the period", async () => {
    const network = installNetwork(resultRoutes());
    renderAppAt(`/results?campaign=${CAMPAIGN_ID}&days=90`);
    await screen.findByRole("table", { name: "Sends and replies by step" });
    expect(network.sent(`${RESULTS}?campaignId=${CAMPAIGN_ID}&days=90`)).toHaveLength(1);
    expect(screen.getByRole("combobox", { name: "Period" }).textContent).toBe("Last 90 days");
  });

  it("CL-UI-04 shows the loading, empty and problem states, and a busy sending domain", async () => {
    installNetwork(
      resultRoutes({
        [RESULTS]: () =>
          json(200, {
            ...results({
              byDay: [],
              byPersona: [],
              byAngle: [],
              byWhyNow: [],
              bySubject: [],
              byStep: [],
              byMailbox: [],
              byModel: [],
            }),
            totals: { sent: 0, replied: 0, positive: 0, unsubscribed: 0, meetings: 0 },
            busyDomains: [{ domain: "trybrightside.example", sent: 2000, limit: 2000 }],
          }),
        [CAMPAIGNS]: () =>
          json(200, {
            items: [campaignSummary({ status: "draft" })],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt("/results");
    expect(await screen.findByText("No results yet")).toBeTruthy();
    expect(screen.getByText("trybrightside.example reached its daily volume")).toBeTruthy();
    // CR-118: the empty state's way on.
    expect(screen.getByRole("link", { name: "See your campaigns" }).getAttribute("href")).toBe(
      "/campaigns",
    );
    installNetwork(resultRoutes({ [RESULTS]: () => apiError(500, "internal.error") }));
    renderAppAt("/results");
    expect(await screen.findByText("That did not work.")).toBeTruthy();
  });
});
