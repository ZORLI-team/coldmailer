// CR-202: which approved emails wait to be sent, why, and about when they
// should go: the list on Mailboxes, and beside a running contact.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { SEND_QUEUE_SHOWN } from "@ce/core/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatMoment } from "../src/lib/format.ts";
import { API, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { mailbox } from "./fixtures/mailbox-health.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { SEQUENCE_ID, sequenceRoutes } from "./fixtures/sequences.ts";
import { WAITING, waitingEmail } from "./fixtures/waiting.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const TIME = formatMoment(Date.UTC(2026, 10, 17, 8, 7));

function mailboxesWith(items: unknown[], complete = true) {
  installNetwork({
    ...readyRoutes(),
    [`GET ${API}/v1/mailboxes/health`]: json(200, { items: [mailbox({})] }),
    [WAITING]: () => json(200, { items, complete }),
  });
  renderAppAt("/mailboxes");
}

describe("emails waiting to be sent (CR-202)", () => {
  it("CR-202 Mailboxes lists each waiting email with why it waits and when it should go", async () => {
    mailboxesWith([
      waitingEmail(),
      waitingEmail({
        enrollmentId: "enr_2",
        name: "Lena Fischer",
        step: 3,
        waitsFor: "paused",
        expectedAt: null,
        campaignId: null,
        campaignName: null,
      }),
    ]);
    const table = await screen.findByRole("table", { name: /Emails waiting to be sent/ });
    const tom = within(within(table).getByRole("row", { name: /Tom Becker/ }));
    expect(tom.getByText("First email")).toBeTruthy();
    expect(tom.getByText("The daily limit")).toBeTruthy();
    expect(tom.getByText(TIME)).toBeTruthy();
    expect(tom.getByRole("link", { name: "Studios in Texas" })).toBeTruthy();
    const lena = within(within(table).getByRole("row", { name: /Lena Fischer/ }));
    expect(lena.getByText("Follow-up 2")).toBeTruthy();
    expect(lena.getByText("Sending is paused")).toBeTruthy();
    expect(lena.getByText("When sending is resumed")).toBeTruthy();
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((each) => each.id)).toEqual([]);
  });

  it("CR-202 a long list shows its start, and all of it when asked", async () => {
    const many = Array.from({ length: SEND_QUEUE_SHOWN + 5 }, (_, index) =>
      waitingEmail({ enrollmentId: `enr_${String(index)}`, name: `Person ${String(index)}` }),
    );
    mailboxesWith(many, false);
    const table = await screen.findByRole("table", { name: /Emails waiting to be sent/ });
    expect(within(table).getAllByRole("row")).toHaveLength(SEND_QUEUE_SHOWN + 1);
    expect(screen.getByText(/some waiting emails may be missing/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: `Show all ${String(many.length)}` }));
    expect(within(table).getAllByRole("row")).toHaveLength(many.length + 1);
  });

  it("CR-202 says so when nothing waits", async () => {
    mailboxesWith([]);
    expect(await screen.findByText(/Nothing is waiting/)).toBeTruthy();
  });

  it("CR-202 a running contact says what its next email waits for", async () => {
    installNetwork({
      ...sequenceRoutes(),
      [WAITING]: () => json(200, { items: [waitingEmail()], complete: true }),
    });
    renderAppAt(`/sequences/${SEQUENCE_ID}`);
    expect(await screen.findByText(`Waits for the daily limit, about ${TIME}`)).toBeTruthy();
  });
});
