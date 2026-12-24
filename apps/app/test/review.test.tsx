// T-052: the review screens (F-041 screens: Review queue) in jsdom: Review in
// the navigation opens the queue, best fit first, with the open contact's
// first email footnoted to its evidence (AC-F015-5); loading, empty and
// error states (CL-UI-04); approve and enrol, edited or not, and reject with
// a reason from the fixed list (AC-F041-1, AC-F041-3). Calibration on
// the persona screen is in calibration.test.tsx (AC-F041-2).
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ownTimeZone, timeZoneName } from "../src/lib/time-zones.ts";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import {
  APPROVE,
  DANIEL,
  ITEM,
  NEXT,
  QUEUE,
  REJECT,
  UNDO_REJECT,
  reviewItem,
  reviewRoutes,
  RUN,
  SLOTS,
} from "./fixtures/review.ts";
import { resetSdk } from "./fixtures/sdk.ts";
import { CAMPAIGN_ID, CAMPAIGNS, campaignSummary } from "./fixtures/campaigns.ts";
import { SEQUENCE_ID } from "./fixtures/sequences.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

const OTHER_CAMPAIGN = "cmp_01JD0000000000000000000002";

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

async function prospect() {
  return within(await screen.findByRole("region", { name: "Prospect" }));
}

describe("the review queue", () => {
  it("AC-F015-5 AC-F041-1 Review opens the queue best fit first, with the first email footnoted to its evidence", async () => {
    installNetwork(reviewRoutes());
    renderAppAt("/inbox");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    await userEvent.click(within(nav).getByRole("link", { name: /Review/ }));
    await screen.findByRole("heading", { level: 1, name: "Review" });
    const list = within(await screen.findByRole("region", { name: "Waiting for review" }));
    const rows = await list.findAllByRole("link");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Northwind Studio"),
      expect.stringContaining("Blue Kettle Marketing"),
    ]);
    expect(rows[0]?.textContent).toContain("Daniel Okafor, Operations Director");
    expect(rows[0]?.textContent).toContain("82");
    const pane = await prospect();
    await pane.findByRole("heading", { level: 2, name: "Northwind Studio" });
    pane.getByText("Match 82 of 100. Retainer agency of about 60 people, hiring billing help.");
    pane.getByText("Subject: Reminders for 120+ retainers");
    const ref = pane.getByRole("link", { name: "Evidence 1" });
    expect(ref.getAttribute("href")).toBe("#evidence-1");
    expect(document.getElementById("evidence-1")?.textContent).toContain(
      "monthly retainers for 120+ brands",
    );
    pane.getByText("Every claim about Northwind Studio matches a saved source");
    expect(pane.getAllByText("Quote matches the saved page")).toHaveLength(2);
    pane.getByText("Verified");
    expect(await violations()).toEqual([]);
  });

  it("CR-186 a sentence no source stands behind is shown to the person before they approve", async () => {
    const item = reviewItem();
    const bridge = `${item.slots["bridge"] ?? ""} It also halves late payments.`;
    const email = {
      ...item.email,
      body: item.email.body.replace(item.slots["bridge"] ?? "", bridge),
    };
    installNetwork(
      reviewRoutes({
        [ITEM]: () => json(200, { ...item, email, slots: { ...item.slots, bridge } }),
      }),
    );
    renderAppAt("/review");
    const pane = await prospect();
    await pane.findByText("One sentence has no source");
    pane.getByText(/“It also halves late payments\.” Nothing we saved shows this\./);
    expect(pane.queryByText(/^Every claim about/)).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it.each([
    ["import", "imported", "Imported, mailbox not checked"],
    ["pattern", "pattern_match", "Mailbox not checked"],
  ])(
    "CR-171 a valid address from %s (%s) is never called verified",
    async (source, reason, words) => {
      const item = reviewItem();
      const email = { ...item.contact.email, source, reason };
      installNetwork(
        reviewRoutes({
          [ITEM]: () => json(200, { ...item, contact: { ...item.contact, email } }),
        }),
      );
      renderAppAt("/review");
      const pane = await prospect();
      await pane.findByText(words);
      expect(pane.queryByText("Verified")).toBeNull();
      expect(await violations()).toEqual([]);
    },
  );

  it("CL-UI-04 CR-118 an empty queue says what fills it and links to both ways of filling it", async () => {
    installNetwork(reviewRoutes({ [QUEUE]: () => json(200, { items: [], next: null }) }));
    renderAppAt("/review");
    await screen.findByText("Nothing to review");
    expect(screen.getByRole("link", { name: "Import companies" }).getAttribute("href")).toBe(
      "/companies/import",
    );
    expect(screen.getByRole("link", { name: "Open personas" }).getAttribute("href")).toBe(
      "/personas",
    );
    expect(await violations()).toEqual([]);
  });

  it("CR-138 Show more prospects stays in place when the next page fails, ready to try again", async () => {
    const first = reviewRoutes()[QUEUE];
    if (first === undefined) throw new Error("the review fixtures answer the queue");
    const page = typeof first === "function" ? first() : first;
    const body = (await page.json()) as Record<string, unknown>;
    installNetwork(
      reviewRoutes({
        [QUEUE]: () => json(200, { ...body, next: 50 }),
        [NEXT]: () => apiError(503, "service.unavailable"),
      }),
    );
    renderAppAt("/review");
    await userEvent.click(await screen.findByRole("button", { name: "Show more prospects" }));
    await waitFor(() => {
      const more = screen.getByRole("button", { name: "Show more prospects" });
      expect(more.getAttribute("aria-busy")).toBeNull();
      expect(more).toHaveProperty("disabled", false);
    });
  });

  it("CL-UI-04 a queue that cannot be read says so", async () => {
    installNetwork(reviewRoutes({ [QUEUE]: () => apiError(403, "auth.forbidden") }));
    renderAppAt("/review");
    await screen.findByText(/Your role cannot do this/);
  });

  it("AC-F041-1 AC-F042-2 approve and enrol sends the angle's run and its persona's campaign", async () => {
    const network = installNetwork(
      reviewRoutes({
        [APPROVE]: () =>
          json(200, {
            decision: "approved",
            reason: null,
            edited: false,
            sequenceId: SEQUENCE_ID,
            enrollmentId: "enr_01JD0000000000000000000009",
            reviewedBy: "u1",
            reviewedAt: 1,
          }),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}`);
    const pane = await prospect();
    await userEvent.click(await pane.findByRole("button", { name: "Approve and enrol" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Approve and enrol Daniel Okafor" }),
    );
    const picked = await dialog.findByRole("radio", { name: "Agency finance leads" });
    expect(picked.getAttribute("aria-checked")).toBe("true");
    expect(dialog.getByRole("combobox", { name: /time zone/ }).textContent).toBe(
      "New York, United States",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Approve and enrol" }));
    await screen.findByText("Enrolled Daniel Okafor");
    expect(network.sent(APPROVE)[0]?.body).toEqual({
      runId: RUN,
      writtenAt: 1_760_000_000_000,
      campaignId: CAMPAIGN_ID,
      timeZone: "America/New_York",
    });
  });

  it("CR-186 when nobody knows the prospect's time zone, one's own is picked and said to be", async () => {
    const item = reviewItem();
    installNetwork(
      reviewRoutes({
        [ITEM]: () => json(200, { ...item, contact: { ...item.contact, timeZone: null } }),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}`);
    const pane = await prospect();
    await userEvent.click(await pane.findByRole("button", { name: "Approve and enrol" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/We do not know theirs, so this is your own/)).toBeTruthy();
    expect(dialog.getByRole("combobox", { name: /time zone/ }).textContent).toBe(
      timeZoneName(ownTimeZone()),
    );
  });

  it("CR-186 the email reads as its campaign sends it, and as another one would before that is picked", async () => {
    const item = reviewItem();
    const other = campaignSummary({ id: OTHER_CAMPAIGN, name: "Shorter words", status: "draft" });
    installNetwork(
      reviewRoutes({
        [ITEM]: () =>
          json(200, {
            ...item,
            sentBy: { ...item.sentBy, otherSubjects: ["Payment reminders at Northwind"] },
          }),
        [CAMPAIGNS]: () => json(200, { items: [campaignSummary(), other], next: null }),
        [`${ITEM}?campaignId=${OTHER_CAMPAIGN}`]: () =>
          json(200, {
            ...item,
            email: { subject: "Late invoices", body: `Hi Daniel,\n\n${SLOTS.ask}` },
            sentBy: { campaignId: OTHER_CAMPAIGN, name: "Shorter words", otherSubjects: [] },
          }),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}`);
    const pane = await prospect();
    await pane.findByText(/^As the campaign “Agency finance leads” sends it\./);
    pane.getByText(/“Payment reminders at Northwind”/);
    await userEvent.click(pane.getByRole("button", { name: "Approve and enrol" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.queryByText(/in its own way/)).toBeNull();
    await userEvent.click(await dialog.findByRole("radio", { name: "Shorter words" }));
    await dialog.findByText(/“Shorter words” words the first email in its own way/);
    dialog.getByText("Subject: Late invoices");
    expect(await violations()).toEqual([]);
  });

  it("CR-186 a change shows in the email once editing is done, and a part the campaign leaves out says so", async () => {
    const item = reviewItem();
    const email = { ...item.email, body: item.email.body.replace(`\n\n${SLOTS.bridge}`, "") };
    installNetwork(reviewRoutes({ [ITEM]: () => json(200, { ...item, email }) }));
    renderAppAt(`/review?contact=${DANIEL}`);
    const pane = await prospect();
    await userEvent.click(await pane.findByRole("button", { name: "Edit draft" }));
    expect(pane.getAllByText("This campaign's first email leaves this part out.")).toHaveLength(1);
    const ask = pane.getByRole("textbox", { name: "Ask" });
    await userEvent.clear(ask);
    await userEvent.type(ask, "Is $5 off worth a look?");
    await userEvent.click(pane.getByRole("button", { name: "Done editing" }));
    pane.getByText("Is $5 off worth a look?");
    expect(pane.queryByText(SLOTS.ask)).toBeNull();
  });

  it("AC-F041-3 an edited draft is approved with its changed slot texts", async () => {
    const network = installNetwork(
      reviewRoutes({
        [APPROVE]: () => apiError(422, "review.sequence_slots_missing", { missing: ["ai:x"] }),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}`);
    const pane = await prospect();
    await userEvent.click(await pane.findByRole("button", { name: "Edit draft" }));
    const opener = pane.getByRole("textbox", { name: "Opener" });
    await userEvent.clear(opener);
    await userEvent.type(opener, "Saw Northwind is hiring billing help.");
    await userEvent.click(pane.getByRole("button", { name: "Approve and enrol" }));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByRole("radio", { name: "Agency finance leads" });
    await userEvent.click(dialog.getByRole("button", { name: "Approve and enrol" }));
    await dialog.findByText(/Pick a sequence whose first email uses the angle's parts/);
    expect(network.sent(APPROVE)[0]?.body).toMatchObject({
      slots: { ...SLOTS, opener: "Saw Northwind is hiring billing help." },
    });
  });

  it("AC-F041-1 CR-123 UI-11 Reject opens a menu of the fixed reasons, and the toast's Undo returns the contact to the queue", async () => {
    const network = installNetwork(
      reviewRoutes({
        [UNDO_REJECT]: () => json(200, { contactId: DANIEL, runId: RUN }),
        [REJECT]: () =>
          json(200, {
            decision: "rejected",
            reason: "wrong_person",
            edited: false,
            sequenceId: null,
            enrollmentId: null,
            reviewedBy: "u1",
            reviewedAt: 1,
          }),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}`);
    const pane = await prospect();
    await userEvent.click(await pane.findByRole("button", { name: "Reject" }));
    const menu = await screen.findByRole("menu", { name: "Reject" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((option) => option.textContent),
    ).toEqual(["Not a fit", "Wrong person", "Already a customer"]);
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Wrong person" }));
    await screen.findByText("Rejected Northwind Studio");
    expect(network.sent(REJECT)[0]?.body).toEqual({ runId: RUN, reason: "wrong_person" });
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await screen.findByText("Northwind Studio is back in the queue");
    expect(network.sent(UNDO_REJECT)[0]?.body).toEqual({ runId: RUN });
  });

  it("AC-F041-1 a flagged angle says what failed and shows no check line", async () => {
    installNetwork(
      reviewRoutes({
        [ITEM]: () =>
          json(
            200,
            reviewItem({
              status: "flagged",
              flagReason: "check_failed",
              failedChecks: [{ check: "quote_not_found", detail: "A quote is not on its page." }],
            }),
          ),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}`);
    const pane = await prospect();
    await pane.findByText("Needs a look");
    pane.getByText("A quote is not on its page.");
    expect(pane.queryByText("Quote matches the saved page")).toBeNull();
  });

  it("CR-173 an email written twice says what the first try failed", async () => {
    const detail = "The opener does not end with a full stop.";
    const attemptChecks = [[{ check: "sentence_incomplete", detail }], []];
    installNetwork(reviewRoutes({ [ITEM]: () => json(200, reviewItem({ attemptChecks })) }));
    renderAppAt(`/review?contact=${DANIEL}`);
    const pane = await prospect();
    await pane.findByText("Written twice: the first try failed a check");
    pane.getByText(detail);
  });

  it("CR-163 an email an agent rewrote says so, and approving names the version shown", async () => {
    const at = Date.UTC(2026, 10, 16, 9, 30);
    const network = installNetwork(
      reviewRoutes({
        [ITEM]: () => json(200, reviewItem({ edit: { by: "u1", byAgent: true, at } })),
        [APPROVE]: () => apiError(409, "review.email_changed"),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}`);
    const pane = await prospect();
    await pane.findByText(/^An agent rewrote this email on 16 Nov/);
    expect(pane.queryByText(/Every claim about/)).toBeNull();
    await userEvent.click(pane.getByRole("button", { name: "Approve and enrol" }));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByRole("radio", { name: "Agency finance leads" });
    await userEvent.click(dialog.getByRole("button", { name: "Approve and enrol" }));
    await dialog.findByText("The email changed since you opened it. Read it again, then approve.");
    expect(network.sent(APPROVE)[0]?.body).toMatchObject({
      runId: RUN,
      editedAt: at,
      writtenAt: 1_760_000_000_000,
    });
  });
});
