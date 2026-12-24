// CR-186: the first email in Review as its campaign sends it, in jsdom: its
// own words around the agent's texts, what no source stands behind, and when
// it goes out. Fake values only.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ownTimeZone, timeZoneName } from "../src/lib/time-zones.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { violations } from "./fixtures/home-page.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { DANIEL, ITEM, reviewItem, reviewRoutes, SLOTS } from "./fixtures/review.ts";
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
});
