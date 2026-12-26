// CR-225 in jsdom: nothing typed is lost to a change that lands meanwhile, a
// failed second read keeps what the screen shows, and controls a role may not
// use are not offered. Fake values only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT, ACCOUNT_COMPANY, account, accountRoutes, ADD_NOTE } from "./fixtures/account.ts";
import { companyRoutes, CSV, PREVIEW } from "./fixtures/companies.ts";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { draft, inboxRoutes, installSockets, PRIYA, THREAD_DRAFT } from "./fixtures/inbox.ts";
import { PERSONA_ID } from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { calibration, CALIBRATION, reviewRoutes } from "./fixtures/review.ts";
import { resetSdk } from "./fixtures/sdk.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

const REVIEWER = {
  [`GET ${API}/v1/auth/access`]: () =>
    json(200, { access: { role: "reviewer", isOwner: false, permissions: ["drafts.approve"] } }),
};
const NOTE = "acn_01JD0000000000000000000001";
const SAVE_NOTE = `PATCH ${API}/v1/companies/${ACCOUNT_COMPANY}/account/notes/${NOTE}`;

beforeEach(() => {
  resetSdk();
  installSockets();
});

const buttons = (name: RegExp) => screen.queryAllByRole("button", { name });

describe("what a role may not do", () => {
  it("CR-225 a Reviewer reads a company's account without buttons to change it", async () => {
    installNetwork(companyRoutes(accountRoutes(REVIEWER)));
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    await screen.findByRole("heading", { name: "What we have told them" });
    await waitFor(() => {
      expect(buttons(/^(Add a note|Add what was said|Edit|Remove)/)).toEqual([]);
    });
  });

  it("CR-225 a Reviewer is told at once that importing and personas are not theirs to change", async () => {
    installNetwork(companyRoutes(REVIEWER));
    renderAppAt("/companies/import");
    await screen.findByText(/Your role cannot add or change companies/);
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it("CR-225 a Reviewer reads a persona whole instead of a form that cannot be saved", async () => {
    installNetwork(reviewRoutes(REVIEWER));
    renderAppAt(`/personas/${PERSONA_ID}`);
    await screen.findByRole("heading", { level: 1, name: "Agency finance lead" });
    await openTab("Who fits");
    await screen.findByText(/Your role cannot change personas/);
    expect(buttons(/^Save as version/)).toEqual([]);
    expect(screen.queryByRole("tab", { name: "Signals" })).toBeNull();
  });
});

describe("what a person typed", () => {
  it("CR-225 a note a teammate saved meanwhile is shown, and saving replaces it knowingly", async () => {
    const [first] = account().notes;
    const theirs = { ...first, version: (first?.version ?? 0) + 1, text: "Ana left in May." };
    const network = installNetwork(
      companyRoutes(accountRoutes({ [SAVE_NOTE]: () => apiError(409, "account.note_changed") })),
    );
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    const notes = within(
      (await screen.findByRole("heading", { name: "Notes" })).closest("section") as HTMLElement,
    );
    await userEvent.click(notes.getByRole("button", { name: "Edit" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Note" }));
    const words = dialog.getByRole<HTMLTextAreaElement>("textbox");
    await userEvent.clear(words);
    await userEvent.type(words, "Mine");
    network.routes[ACCOUNT] = () => json(200, account({ notes: [theirs] }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await dialog.findByText(/Someone else saved this note while you were writing/);
    expect(dialog.getByText("Ana left in May.")).toBeTruthy();
    expect(words.value).toBe("Mine");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(network.sent(SAVE_NOTE)[1]?.body).toEqual({ text: "Mine", version: theirs.version });
    });
  });

  it("CR-225 the column form and the choices stay when a check of them fails", async () => {
    const network = installNetwork(companyRoutes());
    renderAppAt("/companies/import");
    await screen.findByRole("heading", { level: 1, name: "Import companies" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    await userEvent.upload(input as HTMLInputElement, new File([CSV], "a.csv"));
    const mapping = await screen.findByRole("group", { name: "Match the columns" });
    network.routes[PREVIEW] = () => apiError(500, "internal.unexpected");
    await userEvent.click(within(mapping).getByRole("combobox", { name: "Company name" }));
    await userEvent.click(await screen.findByRole("option", { name: "Not imported" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("group", { name: "Match the columns" })).toBe(mapping);
  });

  it("CR-225 a suggestion is not applied around persona changes that are not saved", async () => {
    installNetwork(reviewRoutes({ [CALIBRATION]: () => json(200, calibration()) }));
    renderAppAt(`/personas/${PERSONA_ID}`);
    const [apply] = await screen.findAllByRole<HTMLButtonElement>("button", { name: "Apply" });
    expect(apply?.disabled).toBe(false);
    await openTab("Who fits");
    await userEvent.type(screen.getByLabelText("Name"), " two");
    await openTab("Calibrate and research");
    expect(apply?.disabled).toBe(true);
    expect(screen.getByText(/Save or discard your changes to this persona first/)).toBeTruthy();
  });

  it("CR-225 a newer draft asks before it replaces the reply being written", async () => {
    const network = installNetwork(
      inboxRoutes({
        [THREAD_DRAFT]: () => json(200, { draft: draft({ status: "needs_approval", version: 2 }) }),
      }),
    );
    const sockets = installSockets();
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const form = await screen.findByRole("form", { name: "Reply" });
    const box = within(form).getByRole<HTMLTextAreaElement>("textbox");
    await userEvent.type(box, " And mine.");
    const typed = box.value;
    network.routes[THREAD_DRAFT] = () =>
      json(200, { draft: draft({ status: "needs_approval", version: 3, body: "The new one." }) });
    sockets.opened[0]?.receive({ type: "thread.changed", threadId: PRIYA, mailboxId: "mbx" });
    await screen.findByText("This draft changed while you were writing.");
    const kept = within(screen.getByRole("form", { name: "Reply" }));
    expect(kept.getByRole<HTMLTextAreaElement>("textbox").value).toBe(typed);
    await userEvent.click(screen.getByRole("button", { name: "Use the new one" }));
    await screen.findByDisplayValue("The new one.");
  });
});

describe("a second read that fails", () => {
  it("CR-225 keeps the company on the screen and says it may be out of date", async () => {
    const network = installNetwork(
      companyRoutes(accountRoutes({ [ADD_NOTE]: () => json(201, account().notes[0]) })),
    );
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    await screen.findByRole("heading", { name: "What we have told them" });
    network.routes[ACCOUNT] = () => apiError(500, "internal.unexpected");
    await userEvent.click(screen.getByRole("button", { name: "Add a note" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Note" }));
    await userEvent.type(dialog.getByRole("textbox"), "Hello");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await screen.findByText("Could not refresh. What you see may be out of date.");
    expect(screen.getByRole("heading", { name: "What we have told them" })).toBeTruthy();
  });
});
