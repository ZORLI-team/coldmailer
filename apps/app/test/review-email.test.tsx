// CR-186: the first email in Review as its campaign sends it, in jsdom: its
// own words around the agent's texts, what no source stands behind, and when
// it goes out. Fake values only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ownTimeZone, timeZoneName } from "../src/lib/time-zones.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { violations } from "./fixtures/home-page.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import {
  APPROVE,
  DANIEL,
  ITEM,
  QUEUE,
  queueItem,
  reviewItem,
  reviewRoutes,
  RUN,
  SLOTS,
} from "./fixtures/review.ts";
import { resetSdk } from "./fixtures/sdk.ts";
import { CAMPAIGNS, campaignSummary } from "./fixtures/campaigns.ts";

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

async function prospect() {
  return within(await screen.findByRole("region", { name: "Prospect" }));
}

describe("the email in Review", () => {
  it("CR-262 an email that sells nothing says why it matters to them, not what problem they have", async () => {
    installNetwork(reviewRoutes({ [ITEM]: () => json(200, { ...reviewItem(), sells: false }) }));
    renderAppAt("/review");
    const pane = await prospect();
    expect(await pane.findByText("Why we think it matters to them")).toBeTruthy();
    expect(pane.getByText("Something changed lately that makes it fit now.")).toBeTruthy();
    expect(pane.queryByText("The problem we think they have")).toBeNull();
  });

  it("CR-186 a sentence no source stands behind is shown to the person before they approve", async () => {
    const item = reviewItem();
    const was = item.slots["bridge"];
    const bridge = `${was} It also halves late payments.`;
    const email = {
      ...item.email,
      body: item.email.body.replace(was, bridge),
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

  it("CR-243 a person confirms an address an agent gave", async () => {
    const item = reviewItem();
    const { email } = item.contact;
    const PERSON = `PATCH ${API}/v1/contacts/${DANIEL}`;
    const given = (source: string, reason: string) =>
      json(200, {
        ...item,
        contact: {
          ...item.contact,
          email: {
            ...email,
            status: "valid",
            source,
            reason,
            foundWith: source === "agent" ? "Hunter" : null,
          },
        },
      });
    const network = installNetwork(
      reviewRoutes({
        [ITEM]: () =>
          network.sent(PERSON).length === 0
            ? given("agent", "given_by_agent")
            : given("import", "imported"),
        [PERSON]: () => json(200, { contact: { email: email.address }, email: null }),
      }),
    );
    renderAppAt("/review");
    await screen.findByText("Given by an agent, not confirmed");
    // CR-250: with the tool the agent says it used.
    expect(screen.getByText(/^Found by your agent with Hunter, checked/)).toBeDefined();
    expect(await violations()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Confirm address" }));
    await screen.findByText("Imported, mailbox not checked");
    expect(network.sent(PERSON)[0]?.body).toEqual({ email: email.address });
    expect(screen.queryByRole("button", { name: "Confirm address" })).toBeNull();
  });

  it("CR-197 the follow-ups are read under it, and change as the person edits them", async () => {
    const item = reviewItem();
    const text = "Who sends the reminders until then?";
    installNetwork(
      reviewRoutes({
        [ITEM]: () =>
          json(200, {
            ...item,
            aiSlots: [...item.aiSlots, "follow_up_1"],
            slots: { ...item.slots, follow_up_1: text },
            followUps: [
              { position: 2, delayDays: 3, subject: null, body: `Hi Daniel,\n\n${text}` },
              { position: 3, delayDays: 1, subject: null, body: "Last one from me." },
            ],
          }),
      }),
    );
    renderAppAt("/review");
    const pane = await prospect();
    const first = within(await pane.findByRole("region", { name: "Follow-up 1" }));
    first.getByText("Follow-up 1, sent 3 days after the email before it if nobody answers.");
    first.getByText(text);
    pane.getByText("Follow-up 2, sent a day after the email before it if nobody answers.");
    expect(await violations()).toEqual([]);
    await userEvent.click(pane.getByRole("button", { name: "Edit draft" }));
    const field = pane.getByLabelText("Follow up 1");
    await userEvent.clear(field);
    await userEvent.type(field, "Is this yours to decide?");
    await userEvent.click(pane.getByRole("button", { name: "Done editing" }));
    within(pane.getByRole("region", { name: "Follow-up 1" })).getByText("Is this yours to decide?");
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

  it("CR-186 when nobody knows the prospect's time zone, one's own is picked and said to be", async () => {
    const item = reviewItem();
    const network = installNetwork(
      reviewRoutes({
        [ITEM]: () => json(200, { ...item, contact: { ...item.contact, timeZone: null } }),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}&run=${RUN}`);
    const pane = await prospect();
    await userEvent.click(await pane.findByRole("button", { name: "Approve and enrol" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/We do not know theirs, so this is your own/)).toBeTruthy();
    expect(dialog.getByRole("combobox", { name: /time zone/ }).textContent).toBe(
      timeZoneName(ownTimeZone()),
    );
    // CR-245: a guess is not kept on them; it is once the person says it is right.
    const keep = dialog.getByRole("checkbox", { name: /^This is where .+ works: remember it$/ });
    expect(keep.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(keep);
    await userEvent.click(dialog.getByRole("button", { name: "Approve and close" }));
    await waitFor(() => {
      expect(network.sent(APPROVE)[0]?.body).toMatchObject({
        timeZone: ownTimeZone(),
        keepTimeZone: true,
      });
    });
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
        [CAMPAIGNS]: () =>
          json(200, { items: [campaignSummary(), other], next: null, nextCursor: null }),
        [`${ITEM}&campaignId=${OTHER_CAMPAIGN}`]: () =>
          json(200, {
            ...item,
            email: { subject: "Late invoices", body: `Hi Daniel,\n\n${SLOTS.ask}` },
            sentBy: { campaignId: OTHER_CAMPAIGN, name: "Shorter words", otherSubjects: [] },
          }),
      }),
    );
    renderAppAt(`/review?contact=${DANIEL}&run=${RUN}`);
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
    renderAppAt(`/review?contact=${DANIEL}&run=${RUN}`);
    const pane = await prospect();
    await userEvent.click(await pane.findByRole("button", { name: "Edit draft" }));
    expect(pane.getAllByText("This campaign's emails leave this part out.")).toHaveLength(1);
    const ask = pane.getByRole("textbox", { name: "Ask" });
    await userEvent.clear(ask);
    await userEvent.type(ask, "Is $5 off worth a look?");
    await userEvent.click(pane.getByRole("button", { name: "Done editing" }));
    pane.getByText("Is $5 off worth a look?");
    expect(pane.queryByText(SLOTS.ask)).toBeNull();
  });

  it("CR-222 each of the two emails one person has opens on its own row, and says why agents left it", async () => {
    const other = "cor_01JD0000000000000000000002";
    const second = {
      ...{ runId: other, company: { ...reviewItem().company, name: "Northwind for owners" } },
      skipped: "Daniel has left.",
    };
    installNetwork(
      reviewRoutes({
        [QUEUE]: () =>
          json(200, {
            items: [queueItem(), queueItem({ runId: other, score: 70 })],
            next: null,
            nextCursor: null,
          }),
        [ITEM.replace(RUN, other)]: () => json(200, reviewItem(second)),
      }),
    );
    renderAppAt("/review");
    const pane = await prospect();
    await pane.findByRole("heading", { level: 2, name: "Northwind Studio" });
    const rows = within(screen.getByRole("region", { name: "Waiting for review" }));
    await userEvent.click(rows.getAllByRole("link")[1] ?? document.body);
    await screen.findByRole("heading", { level: 2, name: "Northwind for owners" });
    (await prospect()).getByText(/^They said: Daniel has left\./);
    expect(rows.getAllByRole("link").map((row) => row.getAttribute("aria-current"))).toEqual([
      null,
      "page",
    ]);
  });
});
