// T-053 (CR-057, CR-049): the inbox names its rows from contacts and
// companies, its context pane shows the company with the campaign holding
// it, and a reply stuck in sending in the open thread needs a look; the
// pane shows the company's account too (CR-124), and the attributes of the
// company and the contact (CR-127).
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  account,
  ACCOUNT,
  accountRoutes,
  attributeValuesOf,
  pendingJames,
} from "./fixtures/account.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  DANIEL_THREAD,
  inboxRoutes,
  installSockets,
  LIST,
  PRIYA,
  THREAD,
  thread,
  threadView,
} from "./fixtures/inbox.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

beforeEach(() => {
  resetSdk();
  installSockets();
});

const CONTACT = "ct_01JD0000000000000000000001";
const COMPANY = "co_01JD0000000000000000000001";
const CAMPAIGN = "cmp_01JD0000000000000000000001";
const MESSAGE = "msg_01JD0000000000000000000009";
const KNOWN = thread({ contactId: CONTACT, companyId: COMPANY });
const DIRECTORY = `GET ${API}/v1/campaigns/directory?contactIds=${CONTACT}&companyIds=${COMPANY}`;
const STUCK = `GET ${API}/v1/sends/stuck?threadId=${PRIYA}`;
const SETTLE = `POST ${API}/v1/sends/${MESSAGE}/settle`;

function routes() {
  return inboxRoutes({
    ...accountRoutes(),
    [LIST]: () => json(200, { items: [KNOWN, DANIEL_THREAD], next: null, nextCursor: null }),
    [THREAD]: () => json(200, threadView({ thread: KNOWN })),
    [DIRECTORY]: () =>
      json(200, {
        contacts: [
          {
            id: CONTACT,
            companyId: COMPANY,
            name: "Priya Raman",
            title: "Head of Finance",
            timeZone: "Europe/London",
          },
        ],
        companies: [
          {
            id: COMPANY,
            name: "Copperleaf Digital",
            domain: "copperleafdigital.example",
            employees: 42,
            location: "London",
            campaign: { id: CAMPAIGN, name: "Agency finance leads", status: "active" },
          },
        ],
      }),
    [STUCK]: () =>
      json(200, {
        items: [
          {
            id: MESSAGE,
            mailboxAddress: "sam@trybrightside.example",
            to: ["priya@copperleafdigital.example"],
            mailboxId: "mbx_01JD0000000000000000000001",
            threadId: PRIYA,
            purpose: "reply",
            idempotencyKey: "drf_01JD0000000000000000000001:2",
            status: "sending",
            createdAt: 1,
          },
        ],
      }),
    [SETTLE]: () => json(200, { id: MESSAGE, status: "failed" }),
  });
}

describe("the inbox with contacts, companies and campaigns", () => {
  it("CR-057 names rows by contact and company, and shows the company with its campaign", async () => {
    installNetwork(routes());
    renderAppAt(`/inbox?thread=${PRIYA}`);
    await screen.findByText("Priya Raman, Copperleaf Digital");
    expect(screen.getByText("daniel@northwind.example")).toBeTruthy();
    const pane = within(await screen.findByRole("complementary", { name: "Company" }));
    await pane.findByRole("heading", { name: "Copperleaf Digital" });
    expect(pane.getByText("Priya Raman, Head of Finance")).toBeTruthy();
    // CR-238: what time it is for them, before anyone answers.
    expect(pane.getByText(/^\d+:\d\d, London, United Kingdom$/)).toBeTruthy();
    expect(pane.getByText("42")).toBeTruthy();
    expect(pane.getByText("London")).toBeTruthy();
    expect(pane.getByRole("link", { name: "Agency finance leads" }).getAttribute("href")).toBe(
      `/campaigns/${CAMPAIGN}`,
    );
  });

  it("CR-124 the pane shows what anyone told the company, and who introduced whom", async () => {
    installNetwork(routes());
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const pane = within(await screen.findByRole("complementary", { name: "Company" }));
    await pane.findByRole("heading", { name: "Account" });
    await pane.findByText("The Team plan is $49 per user per month.");
    expect(pane.getByText("Introduced by Raj Patel")).toBeTruthy();
    expect(pane.queryByRole("heading", { name: "Conversations" })).toBeNull();
  });

  it("CR-130 the pane shows a colleague named who is not a contact yet", async () => {
    installNetwork({
      ...routes(),
      [ACCOUNT]: () => json(200, account({ introductions: [pendingJames()] })),
    });
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const pane = within(await screen.findByRole("complementary", { name: "Company" }));
    await pane.findByText("Introduced by Raj Patel: “James” (no contact yet)");
    expect(
      pane.getByRole("button", {
        name: "Remove: Introduced by Raj Patel: “James” (no contact yet)",
      }),
    ).toBeTruthy();
  });

  it("CR-127 the pane shows the attributes of the company and of the person written to", async () => {
    installNetwork({
      ...routes(),
      [attributeValuesOf("contact", CONTACT)]: () =>
        json(200, {
          target: "contact",
          entityId: CONTACT,
          items: [
            {
              attributeId: "atr_01JD0000000000000000000003",
              key: "preferred_meeting_length_minutes",
              title: "Meeting length",
              description: "Propose meetings of this many minutes.",
              valueType: "number",
              choices: null,
              value: 30,
              setBy: "u1",
              setAt: 1,
            },
          ],
        }),
    });
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const pane = within(await screen.findByRole("complementary", { name: "Company" }));
    await pane.findByRole("heading", { name: "About this company" });
    const person = within(
      (await pane.findByRole("heading", { name: "About Priya Raman" })).closest(
        "section",
      ) as HTMLElement,
    );
    expect(await person.findByText("Meeting length")).toBeTruthy();
    expect(person.getByText("30")).toBeTruthy();
    expect(person.getByRole("button", { name: "Change Meeting length" })).toBeTruthy();
  });

  it("CR-049 a message of the thread stuck in sending needs a look, and is marked not sent", async () => {
    const network = installNetwork(routes());
    renderAppAt(`/inbox?thread=${PRIYA}`);
    await screen.findByText("Needs a look: this email may not have gone.");
    await userEvent.click(screen.getByRole("button", { name: "Mark as not sent" }));
    await screen.findByText("Marked as not sent");
    expect(network.sent(SETTLE)[0]?.body).toEqual({ outcome: "failed" });
  });
});
