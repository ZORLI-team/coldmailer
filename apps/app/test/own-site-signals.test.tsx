// CR-180: signals people define for their own product, in jsdom. On a
// persona, one is added, tried on researched companies with the words that
// matched, saved, checked at every stored company and used in a rule; the
// companies list filters by it, and a company says found, not found or not
// checked.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { company, companyRoutes, COMPANY_ID, LIST, ONE } from "./fixtures/companies.ts";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { persona, personaRoutes, PERSONA_ID, SAVE } from "./fixtures/personas.ts";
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

const ID = "sgn_01JD0000000000000000000001";
const SIGNALS = `${API}/v1/site-signals`;
const IMPLANTS = {
  id: ID,
  name: "Offers implants",
  words: ["dental implants"],
  addresses: [],
  inFirstEmails: false,
  version: 1,
  changedBy: "u1",
  changedAt: Date.UTC(2026, 11, 24),
};
const TAB = `/personas/${PERSONA_ID}?tab=signals`;

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

async function choose(combobox: string, option: string) {
  (await screen.findByRole("combobox", { name: combobox })).focus();
  await userEvent.keyboard("{Enter}");
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("own site signals", () => {
  it("CR-180 a person tries a signal, saves it, checks stored pages, and requires it on the persona", async () => {
    let made = false;
    let calls = 0;
    const network = installNetwork(
      personaRoutes({
        [`GET ${SIGNALS}`]: () =>
          json(200, { items: made ? [IMPLANTS] : [], next: null, nextCursor: null }),
        [`POST ${SIGNALS}/try`]: () =>
          json(200, {
            checked: 4,
            matches: [
              {
                companyId: COMPANY_ID,
                name: "Brightside Dental",
                quote: "Dental implants and whitening",
                sourceUrl: "https://brightside.example/care",
              },
            ],
          }),
        [`POST ${SIGNALS}`]: () => {
          made = true;
          return json(201, IMPLANTS);
        },
        [`POST ${SIGNALS}/${ID}/check`]: () =>
          json(
            200,
            (calls += 1) === 1
              ? { checked: 9, found: 3, notKept: 1, next: "co_next" }
              : { checked: 2, found: 1, notKept: 0, next: null, nextCursor: null },
          ),
        [SAVE]: () => json(200, persona({ version: 4, contentVersion: 4 })),
      }),
    );
    renderAppAt(TAB);
    await userEvent.click(await screen.findByRole("button", { name: "Add your own signal" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add your own signal" }));
    const save = dialog.getByRole("button", { name: "Save signal" });
    expect(save).toHaveProperty("disabled", true);
    await userEvent.type(dialog.getByLabelText("Name"), "Offers implants");
    await userEvent.type(dialog.getByLabelText("Words to look for"), "dental implants");
    await userEvent.click(dialog.getByRole("button", { name: "Try it" }));
    expect(
      await dialog.findByText("Found at 1 of the 4 newest researched companies."),
    ).toBeTruthy();
    expect(dialog.getByText("Dental implants and whitening")).toBeTruthy();
    expect(await violations()).toEqual([]);
    // A result of other words is not shown as these words'.
    await userEvent.type(dialog.getByLabelText("Words to look for"), "x");
    expect(dialog.queryByText("Dental implants and whitening")).toBeNull();
    await userEvent.type(dialog.getByLabelText("Words to look for"), "{Backspace}");

    await userEvent.click(save);
    const after = within(await screen.findByRole("dialog", { name: "Saved Offers implants." }));
    expect(network.sent(`POST ${SIGNALS}`)[0]?.body).toEqual({
      name: "Offers implants",
      words: ["dental implants"],
      addresses: [],
      inFirstEmails: false,
    });
    // The persona's own form, around the dialog, was not saved with it.
    expect(network.sent(SAVE)).toHaveLength(0);
    await userEvent.click(
      after.getByRole("button", { name: "Check companies already researched" }),
    );
    expect(await after.findByText(/11 companies checked, found at 4\./)).toBeTruthy();
    expect(network.sent(`POST ${SIGNALS}/${ID}/check`).map((each) => each.body)).toEqual([
      {},
      { before: "co_next" },
    ]);
    await userEvent.click(after.getByRole("button", { name: "Done" }));

    await choose("Offers implants", "Required");
    await userEvent.click(screen.getByRole("button", { name: "Save version 4" }));
    await waitFor(() => {
      expect(network.sent(SAVE)[0]?.body).toMatchObject({ siteSignals: { required: [ID] } });
    });
  });

  it("CR-180 a signal a persona uses is not removed, in plain words; a rule on a removed one can be taken out", async () => {
    const gone = "sgn_01JD0000000000000000000002";
    const network = installNetwork(
      personaRoutes({
        [`GET ${API}/v1/personas/${PERSONA_ID}`]: () =>
          json(
            200,
            persona({ siteSignals: { required: [gone], excluded: [], boosted: [], why: null } }),
          ),
        [`GET ${SIGNALS}`]: () => json(200, { items: [IMPLANTS], next: null, nextCursor: null }),
        [`POST ${SIGNALS}/${ID}/archive`]: () => apiError(409, "site_signal.in_use"),
        [SAVE]: () => json(200, persona({ version: 4, contentVersion: 4 })),
      }),
    );
    renderAppAt(TAB);
    await userEvent.click(await screen.findByRole("button", { name: "Edit Offers implants" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit Offers implants" }));
    await userEvent.click(dialog.getByRole("button", { name: "Remove" }));
    expect(await dialog.findByText(/A persona still has a rule on this signal/)).toBeTruthy();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));

    await choose("Removed signal", "Not used");
    await userEvent.click(screen.getByRole("button", { name: "Save version 4" }));
    await waitFor(() => {
      expect(network.sent(SAVE)[0]?.body).toMatchObject({ siteSignals: { required: [] } });
    });
  });

  it("CR-180 the companies list names and filters by an own signal", async () => {
    const network = installNetwork(
      companyRoutes({
        [`GET ${SIGNALS}`]: () => json(200, { items: [IMPLANTS], next: null, nextCursor: null }),
        [LIST]: () =>
          json(200, {
            items: [company({ ownSignals: [{ id: ID, name: "Offers implants" }] })],
            next: null,
            nextCursor: null,
          }),
        [`${LIST}?signal=${ID}`]: () => json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/companies");
    const table = await screen.findByRole("table", { name: /Companies in this workspace/ });
    expect(within(table).getByText("Offers implants")).toBeTruthy();
    await choose("Their site shows", "Offers implants");
    await screen.findByRole("heading", { name: "No companies match these signals" });
    expect(network.sent(`${LIST}?signal=${ID}`)).not.toHaveLength(0);
  });

  it("CR-180 a company says what was found with its words, what was not, and what is not checked", async () => {
    const seen = (name: string, status: string, quote: string | null = null) => ({
      id: `sgn_${name}`,
      name,
      status,
      inFirstEmails: false,
      quote,
      sourceUrl: quote === null ? null : "https://brightside.example/care",
      pageTitle: quote === null ? null : "Care",
      pagesChecked: 3,
      observedAt: quote === null ? null : Date.UTC(2026, 11, 24),
    });
    installNetwork(
      companyRoutes({
        [ONE]: () =>
          json(200, {
            ...company(),
            people: [],
            meeting: null,
            siteSignals: [],
            ownSignals: [
              seen("Offers implants", "found", "Dental implants and whitening"),
              seen("Offers braces", "not_found"),
              seen("Open on Sundays", "not_checked"),
            ],
          }),
      }),
    );
    renderAppAt(`/companies/${COMPANY_ID}`);
    expect(await screen.findByText("Dental implants and whitening")).toBeTruthy();
    expect(screen.getByText("Looked for and not found: Offers braces.")).toBeTruthy();
    expect(screen.getByText(/Not checked here yet: Open on Sundays\./)).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});
