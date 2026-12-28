// CR-163: what a mailbox's menu does on the Mailboxes screen, in jsdom:
// editing its signature and your own, sending yourself a test email, and
// reading its new mail now. From a scripted network.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  type Routes,
} from "./fixtures/fake-api.ts";
import { mailbox } from "./fixtures/mailbox-health.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { SEQUENCE_ID } from "./fixtures/sequences.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

const SAM = mailbox();
const SIGNATURES = `GET ${API}/v1/mailboxes/signatures`;
const SAVE = `PUT ${API}/v1/mailboxes/signatures`;
const TEST = `POST ${API}/v1/mailboxes/${SAM.id}/test-email`;
const SYNC = `POST ${API}/v1/mailboxes/${SAM.id}/sync`;

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [`GET ${API}/v1/mailboxes/health`]: () => json(200, { items: [SAM] }),
    [`GET ${API}/v1/domains`]: () =>
      json(200, {
        items: [],
        suggestions: [],
        mainDomain: null,
        cloudflare: { connected: false, masked: null },
      }),
    [`GET ${API}/v1/sequences`]: () =>
      json(200, {
        items: [{ id: SEQUENCE_ID, name: "Agency finance leads", version: 1, updatedAt: 1 }],
        next: null,
        nextCursor: null,
      }),
    [SIGNATURES]: () =>
      json(200, {
        items: [
          { mailboxId: null, address: null, text: "", editable: true },
          { mailboxId: SAM.id, address: SAM.address, text: "Sam Patel", editable: true },
        ],
      }),
    ...extra,
  };
}

async function choose(item: string) {
  await userEvent.click(
    await screen.findByRole("button", { name: "Actions for sam@trybrightside.example" }),
  );
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("signatures", () => {
  it("CR-163 a mailbox's signature is shown, changed and saved", async () => {
    const network = installNetwork(
      routes({ [SAVE]: () => json(200, { mailboxId: SAM.id, text: "Sam Patel\nBrightside" }) }),
    );
    renderAppAt("/mailboxes");
    await choose("Edit its signature");
    const dialog = within(
      await screen.findByRole("dialog", { name: "Signature of sam@trybrightside.example" }),
    );
    const text = await dialog.findByRole<HTMLTextAreaElement>("textbox", { name: "Signature" });
    expect(text.value).toBe("Sam Patel");
    expect(await violations()).toEqual([]);
    await userEvent.type(text, "{enter}Brightside");
    await userEvent.click(dialog.getByRole("button", { name: "Save signature" }));
    await screen.findByText("Signature saved.");
    expect(network.sent(SAVE)[0]?.body).toEqual({
      mailboxId: SAM.id,
      text: "Sam Patel\nBrightside",
    });
  });

  it("CR-163 your own signature is saved for no mailbox in particular", async () => {
    const network = installNetwork(
      routes({ [SAVE]: () => json(200, { mailboxId: null, text: "Sam" }) }),
    );
    renderAppAt("/mailboxes");
    await userEvent.click(await screen.findByRole("button", { name: "Your signature" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Your signature" }));
    await userEvent.type(await dialog.findByRole("textbox", { name: "Signature" }), "Sam");
    await userEvent.click(dialog.getByRole("button", { name: "Save signature" }));
    await screen.findByText("Signature saved.");
    expect(network.sent(SAVE)[0]?.body).toEqual({ mailboxId: null, text: "Sam" });
  });

  it("CR-163 a signature someone may not change is shown without a way to save it", async () => {
    installNetwork(
      routes({
        [SIGNATURES]: () =>
          json(200, {
            items: [
              { mailboxId: SAM.id, address: SAM.address, text: "Sam Patel", editable: false },
            ],
          }),
      }),
    );
    renderAppAt("/mailboxes");
    await choose("Edit its signature");
    const dialog = within(await screen.findByRole("dialog"));
    const text = await dialog.findByRole<HTMLTextAreaElement>("textbox", { name: "Signature" });
    expect(text.readOnly).toBe(true);
    expect(dialog.queryByRole("button", { name: "Save signature" })).toBeNull();
  });
});

describe("a test email to yourself", () => {
  it("CR-163 sends one of a sequence's emails, with nowhere to type an address", async () => {
    const retryAt = Date.now();
    const network = installNetwork(
      routes({ [TEST]: () => apiError(409, "test_email.wait", { retryAt }) }),
    );
    renderAppAt("/mailboxes");
    await choose("Send me a test");
    const dialog = within(
      await screen.findByRole("dialog", {
        name: "Send yourself a test from sam@trybrightside.example",
      }),
    );
    expect(dialog.queryByRole("textbox")).toBeNull();
    await userEvent.click(await dialog.findByRole("radio", { name: "Agency finance leads" }));
    const position = dialog.getByRole("spinbutton", { name: "Which of its emails" });
    await userEvent.clear(position);
    await userEvent.type(position, "2");
    expect(await violations()).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Send test" }));
    await dialog.findByText(/It can send again from \d+ \w+, \d+:\d+\./);
    network.routes[TEST] = () =>
      json(200, { to: "me@brightside.example", from: SAM.address, subject: "[Test] Hi", text: "" });
    await userEvent.click(dialog.getByRole("button", { name: "Send test" }));
    await screen.findByText("Test sent to me@brightside.example: [Test] Hi");
    expect(network.sent(TEST)[1]?.body).toEqual({ sequenceId: SEQUENCE_ID, position: 2 });
  });

  it("CR-163 the short message needs no choice", async () => {
    const network = installNetwork(
      routes({
        [TEST]: () =>
          json(200, { to: "me@brightside.example", from: SAM.address, subject: "Hi", text: "" }),
      }),
    );
    renderAppAt("/mailboxes");
    await choose("Send me a test");
    await userEvent.click(await screen.findByRole("button", { name: "Send test" }));
    await screen.findByText("Test sent to me@brightside.example: Hi");
    expect(network.sent(TEST)[0]?.body).toEqual({});
  });
});

describe("a placement test", () => {
  const PLACEMENT = `${API}/v1/mailboxes/${SAM.id}/placement-tests`;
  const copy = (address: string, result: string, sameDomain = false) => ({
    mailboxId: `mbx_${address}`,
    address,
    sameDomain,
    result,
    resultAt: result === "waiting" ? null : 2,
  });
  const placement = (copies: ReturnType<typeof copy>[]) => ({
    id: "plt_01JD0000000000000000000001",
    mailboxId: SAM.id,
    subject: "A question about invoices",
    sentAt: 1,
    finished: copies.every((each) => each.result !== "waiting"),
    copies,
  });

  it("CR-252 sends one, then shows where each copy landed and what to do about spam", async () => {
    const network = installNetwork(
      routes({
        [`GET ${PLACEMENT}`]: () => json(200, { items: [] }),
        [`POST ${PLACEMENT}`]: () => apiError(409, "placement.no_mailbox"),
      }),
    );
    renderAppAt("/mailboxes");
    await choose("Test inbox placement");
    const dialog = within(
      await screen.findByRole("dialog", {
        name: "Where does email from sam@trybrightside.example land?",
      }),
    );
    expect(dialog.queryByRole("textbox")).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Send placement test" }));
    await dialog.findByText(/Connect another mailbox first\./);
    const landed = placement([
      copy("me@gmail.example", "spam"),
      copy("alex@trybrightside.example", "inbox", true),
    ]);
    network.routes[`POST ${PLACEMENT}`] = () => json(201, landed);
    network.routes[`GET ${PLACEMENT}`] = () => json(200, { items: [landed] });
    await userEvent.click(await dialog.findByRole("radio", { name: "Agency finance leads" }));
    await userEvent.click(dialog.getByRole("button", { name: "Send placement test" }));
    const spam = within(await dialog.findByRole("row", { name: /me@gmail\.example/ }));
    expect(spam.getByText("Spam")).toBeTruthy();
    const own = within(dialog.getByRole("row", { name: /alex@trybrightside\.example/ }));
    expect(own.getByText("Inbox")).toBeTruthy();
    expect(own.getByText(/^Same domain/)).toBeTruthy();
    expect(dialog.getByText(/At least one copy went to spam/)).toBeTruthy();
    expect(await violations()).toEqual([]);
    expect(network.sent(`POST ${PLACEMENT}`)[1]?.body).toEqual({
      sequenceId: SEQUENCE_ID,
      position: 1,
    });
  });
});

describe("checking for new mail now", () => {
  it("CR-163 reads the mailbox, and says when it could not", async () => {
    const network = installNetwork(routes({ [SYNC]: () => json(200, { mailbox: SAM }) }));
    renderAppAt("/mailboxes");
    await choose("Check for new mail now");
    await screen.findByText("sam@trybrightside.example is up to date.");
    network.routes[SYNC] = () => apiError(409, "mailbox.not_readable");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull();
    });
    await choose("Check for new mail now");
    await screen.findByText("This mailbox cannot be read now. Reconnect it first.");
    expect(network.sent(SYNC)).toHaveLength(2);
  });
});
