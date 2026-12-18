// CR-124: a company's account on the company page and beside an inbox
// thread: what we told the company (kind, words, to whom, when), notes with
// their versions, people by domain with who introduced whom, and the
// conversations; a person adds what was said and removes it after a
// confirmation.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_COMPANY,
  accountRoutes,
  ADD_COMMITMENT,
  ADD_NOTE,
  account,
  ACCOUNT,
  commitment,
  pendingJames,
  RAJ,
  REMOVE_COMMITMENT,
  REMOVE_JAMES,
} from "./fixtures/account.ts";
import { companyRoutes } from "./fixtures/companies.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

function routes(extra = {}) {
  return companyRoutes(accountRoutes(extra));
}

describe("the account of a company", () => {
  it("CR-124 the company page shows what we told them, notes, people by domain and conversations", async () => {
    installNetwork(routes());
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    const told = within(
      (await screen.findByRole("heading", { name: "What we have told them" })).closest(
        "section",
      ) as HTMLElement,
    );
    expect(told.getByText("Price")).toBeTruthy();
    expect(told.getByText("The Team plan is $49 per user per month.")).toBeTruthy();
    expect(told.getByText(/to Raj Patel · 3 Nov 2026 · from an email/)).toBeTruthy();
    expect(screen.getByText("Ana signs off on new tools.")).toBeTruthy();
    expect(screen.getByText("Earlier versions (1)")).toBeTruthy();
    expect(screen.getByText("Introduced by Raj Patel")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Supplier payments" }).getAttribute("href")).toContain(
      "thread=thr_01JD0000000000000000000001",
    );
  });

  it("CR-124 a person adds what was said, to whom, and removes it after confirming", async () => {
    const network = installNetwork(
      routes({
        [ADD_COMMITMENT]: () => json(201, commitment({ kind: "discount", text: "15% off" })),
        [REMOVE_COMMITMENT]: () => json(200, commitment()),
        [ADD_NOTE]: () =>
          json(201, {
            id: "acn_x",
            text: "x",
            version: 1,
            changedBy: "u1",
            changedAt: 1,
            versions: [],
          }),
      }),
    );
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    await userEvent.click(await screen.findByRole("button", { name: "Add what was said" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(
      dialog.getByRole("textbox", { name: "What was said" }),
      "15% off a yearly plan",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    expect(network.sent(ADD_COMMITMENT)[0]?.body).toEqual({
      kind: "price",
      text: "15% off a yearly plan",
      contactId: null,
    });

    await userEvent.click(
      (await screen.findAllByRole("button", { name: "Remove" }))[0] as HTMLElement,
    );
    const confirm = within(await screen.findByRole("dialog"));
    await userEvent.click(confirm.getByRole("button", { name: "Remove" }));
    expect(network.sent(REMOVE_COMMITMENT)).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Add a note" }));
    const note = within(await screen.findByRole("dialog"));
    await userEvent.type(note.getByRole("textbox", { name: "Note" }), "Raj is the champion.");
    await userEvent.click(note.getByRole("button", { name: "Save" }));
    expect(network.sent(ADD_NOTE)[0]?.body).toEqual({ text: "Raj is the champion." });
    expect(RAJ).toMatch(/^ct_/);
  });

  it("CR-130 a colleague someone named who is not a contact yet shows under People, and can be removed", async () => {
    const network = installNetwork(
      routes({
        [ACCOUNT]: () => json(200, account({ introductions: [pendingJames()] })),
        [REMOVE_JAMES]: () => json(200, pendingJames()),
      }),
    );
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    const people = within(
      (await screen.findByRole("heading", { name: "People" })).closest("section") as HTMLElement,
    );
    expect(people.getByText("Named, not a contact yet")).toBeTruthy();
    const line = "Introduced by Raj Patel: “James” (no contact yet)";
    expect(people.getByText(line)).toBeTruthy();
    await userEvent.click(people.getByRole("button", { name: `Remove: ${line}` }));
    // CR-139: it asks first; nothing is removed until then.
    const dialog = await screen.findByRole("dialog", { name: "Remove this?" });
    expect(network.sent(REMOVE_JAMES)).toEqual([]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(network.sent(REMOVE_JAMES)).toHaveLength(1);
    });
  });

  it("CR-130 with no one named the People section shows no pending list", async () => {
    installNetwork(routes());
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    await screen.findByText("Introduced by Raj Patel");
    expect(screen.queryByText("Named, not a contact yet")).toBeNull();
  });
});
