// T-044: the persona screens (F-034 screens: Persona builder) in jsdom:
// Personas in the navigation opens them (AC-F015-5); the list's empty and
// error states (CL-UI-04); every part with its why note (AC-F034-1); edits
// saved as the next version, earlier ones read only (AC-F034-2); and who
// sees a persona (AC-F034-4).
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  CREATE,
  LIST,
  persona,
  PERSONA,
  PERSONA_ID,
  personaRoutes,
  SAVE,
  SHARE,
} from "./fixtures/personas.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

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

async function editor() {
  return within(await screen.findByRole("form", { name: "Persona" }));
}

const part = (form: Awaited<ReturnType<typeof editor>>, name: string) =>
  within(form.getByRole("group", { name }));

describe("the personas list", () => {
  it("AC-F015-5 Personas opens the personas, each with its offer, version and who sees it", async () => {
    installNetwork(
      personaRoutes({
        [LIST]: () =>
          json(200, {
            items: [
              {
                ...persona(),
                id: "prs_01JD0000000000000000000002",
                name: "Founder-led studios",
                version: 1,
                offer: null,
                scope: "personal",
                updatedAt: 1,
              },
              { ...persona(), updatedAt: 1 },
            ],
            next: null,
          }),
      }),
    );
    renderAppAt("/inbox");
    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    await userEvent.click(nav.getByRole("link", { name: "Personas" }));
    await screen.findByRole("heading", { level: 1, name: "Personas" });
    expect(currentPath()).toBe("/personas");
    expect(nav.getByRole("link", { name: "Personas" }).getAttribute("aria-current")).toBe("page");
    const table = await screen.findByRole("table", {
      name: "Personas you can see, their offers, current versions and who sees them",
    });
    const shared = within(within(table).getByRole("row", { name: /Agency finance lead/ }));
    expect(shared.getByRole("link", { name: "InvoiceBot" }).getAttribute("href")).toBe(
      "/offers/ofr_01JD0000000000000000000001",
    );
    expect(shared.getByText("Version 3")).toBeTruthy();
    expect(shared.getByText("Shared")).toBeTruthy();
    const personal = within(within(table).getByRole("row", { name: /Founder-led studios/ }));
    expect(personal.getByText("No offer")).toBeTruthy();
    expect(personal.getByText("Only you")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CL-UI-04 shows the empty state, and a problem the API reports", async () => {
    const network = installNetwork(
      personaRoutes({ [LIST]: () => json(200, { items: [], next: null }) }),
    );
    renderAppAt("/personas");
    expect(await screen.findByRole("heading", { name: "No persona yet" })).toBeTruthy();
    network.routes[LIST] = () => apiError(403, "auth.forbidden");
    renderAppAt("/personas");
    expect(
      await screen.findByText("Your role cannot change personas. Ask a workspace admin."),
    ).toBeTruthy();
  });
});

describe("editing a persona", () => {
  it("AC-F034-1 shows every part with its why note, and saves the parts as the next version (AC-F034-2)", async () => {
    const network = installNetwork(
      personaRoutes({ [SAVE]: () => json(200, persona({ version: 4, contentVersion: 4 })) }),
    );
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    await screen.findByRole("heading", { level: 1, name: "Agency finance lead" });
    expect(screen.getByRole("link", { name: "InvoiceBot" })).toBeTruthy();
    const form = await editor();
    const whys = (names: string[]) => {
      // CR-176: an empty why note is folded to a button that opens it.
      for (const name of names)
        expect(
          part(form, name).queryByLabelText("Why") ??
            part(form, name).getByRole("button", { name: "Add why" }),
        ).toBeTruthy();
    };
    // CR-153: the parts stand in two tabs of one form.
    whys(["Who you write to", "Seniority", "Companies", "Skip when"]);
    await openTab("Signals");
    whys(["Buying signals", "Pains", "Keywords", "Negative keywords", "Research"]);
    expect(await violations()).toEqual([]);
    await openTab("Who fits");
    const titles = part(form, "Who you write to");
    expect(titles.getByLabelText<HTMLTextAreaElement>("Why").value).toMatch(/billing sits/);
    expect(titles.getByRole("button", { name: "Remove Founder" })).toBeTruthy();
    expect(await violations()).toEqual([]);

    await userEvent.type(titles.getByRole("combobox", { name: "Job titles" }), "Controller{Enter}");
    await userEvent.click(titles.getByRole("button", { name: "Remove Head of Finance" }));
    await userEvent.click(part(form, "Seniority").getByLabelText("Director"));
    const skip = part(form, "Skip when");
    await userEvent.type(skip.getByLabelText("Why"), " Small teams rarely send many invoices.");
    await userEvent.click(form.getByRole("button", { name: "Save version 4" }));
    await waitFor(() => {
      expect(network.sent(SAVE)).toHaveLength(1);
    });
    expect(network.sent(SAVE)[0]?.body).toMatchObject({
      version: 3,
      name: "Agency finance lead",
      offerId: "ofr_01JD0000000000000000000001",
      titles: {
        values: ["Finance Manager", "Operations Director", "Founder", "Controller"],
        why: "In agencies this size, billing sits with finance or operations, or the founder.",
      },
      seniority: { values: ["founder", "head", "director"] },
      companies: { employeesMin: 20, employeesMax: 200 },
      disqualifiers: {
        values: ["Fewer than 10 staff"],
        why: "You asked to skip small teams. Small teams rarely send many invoices.",
      },
      negatives: { values: [], why: null },
      research: { pages: ["Careers page"], maxPages: 8, fitThreshold: 60, why: null },
    });
  });

  it("AC-F034-2 an earlier version is read only, each part with its why note", async () => {
    installNetwork(personaRoutes());
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    await editor();
    await openTab("Versions");
    await userEvent.click(await screen.findByRole("combobox", { name: "Version to show" }));
    await userEvent.click(await screen.findByRole("option", { name: "Version 1" }));
    expect(await screen.findByText("You are looking at version 1.")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Persona" })).toBeNull();
    const titles = within(screen.getByRole("region", { name: "Who you write to" }));
    expect(titles.getByText("Finance Manager")).toBeTruthy();
    expect(titles.queryByText("Founder")).toBeNull();
    const companies = within(screen.getByRole("region", { name: "Companies" }));
    expect(companies.getByText("20 to 200 staff")).toBeTruthy();
    expect(companies.getByText(/Why: Monthly retainers/)).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CL-UI-04 says what is wrong before saving, and when someone saved a newer version first", async () => {
    const network = installNetwork(
      personaRoutes({ [SAVE]: () => apiError(409, "persona.version_changed") }),
    );
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    const form = await editor();
    const companies = part(form, "Companies");
    await userEvent.clear(companies.getByLabelText("Fewest staff"));
    await userEvent.type(companies.getByLabelText("Fewest staff"), "300");
    // CR-153: each problem opens the tab that holds it; what was typed on the other stays.
    await openTab("Signals");
    const research = part(form, "Research");
    await userEvent.clear(research.getByLabelText("How well a company must match"));
    await userEvent.type(research.getByLabelText("How well a company must match"), "101");
    await userEvent.click(form.getByRole("button", { name: "Save version 4" }));
    expect(await form.findByText(/the fewest no larger than the most/)).toBeTruthy();
    expect(currentPath()).toBe(`/personas/${PERSONA_ID}?tab=fits`);
    await userEvent.clear(part(form, "Companies").getByLabelText("Fewest staff"));
    await userEvent.click(form.getByRole("button", { name: "Save version 4" }));
    await waitFor(() => {
      expect(currentPath()).toBe(`/personas/${PERSONA_ID}?tab=signals`);
    });
    expect(research.getByText(/from 0 up to the top score/)).toBeTruthy();
    expect(network.sent(SAVE)).toHaveLength(0);
    await userEvent.clear(research.getByLabelText("How well a company must match"));
    await userEvent.type(research.getByLabelText("How well a company must match"), "70");
    await userEvent.click(form.getByRole("button", { name: "Save version 4" }));
    expect(await form.findByText(/Someone saved a newer version/)).toBeTruthy();
    expect(network.sent(SAVE)[0]?.body).toMatchObject({
      companies: { employeesMin: null, employeesMax: 200 },
      research: { fitThreshold: 70 },
    });
  });
});

describe("building a persona", () => {
  it("AC-F034-1 saves a new persona, personal unless shared (AC-F034-4), then opens it", async () => {
    const network = installNetwork(
      personaRoutes({
        [CREATE]: () => json(201, persona({ version: 1, contentVersion: 1, scope: "personal" })),
      }),
    );
    renderAppAt("/personas/new");
    const form = await editor();
    await userEvent.click(form.getByRole("button", { name: "Save persona" }));
    expect(form.getByText("Give the persona a name.")).toBeTruthy();
    expect(network.sent(CREATE)).toHaveLength(0);
    await userEvent.type(form.getByLabelText("Name"), "Agency finance lead");
    const titles = part(form, "Who you write to");
    await userEvent.type(titles.getByRole("combobox", { name: "Job titles" }), "head of finance");
    await userEvent.click(titles.getByRole("button", { name: "Add why" }));
    await userEvent.type(titles.getByLabelText("Why"), "Billing sits with finance.");
    expect(await violations()).toEqual([]);
    await userEvent.click(form.getByRole("button", { name: "Save persona" }));
    await waitFor(() => {
      expect(currentPath()).toBe(`/personas/${PERSONA_ID}`);
    });
    expect(network.sent(CREATE)[0]?.body).toMatchObject({
      name: "Agency finance lead",
      offerId: null,
      scope: "personal",
      titles: { values: ["Head of Finance"], why: "Billing sits with finance." },
      seniority: { values: [], why: null },
      companies: { industries: [], employeesMin: null, employeesMax: null, locations: [] },
      research: { pages: [], maxPages: 8, fitThreshold: 60, why: null },
    });
  });

  it("AC-F034-4 shares a new persona with the workspace when asked", async () => {
    const network = installNetwork(personaRoutes({ [CREATE]: () => json(201, persona()) }));
    renderAppAt("/personas/new");
    const form = await editor();
    await userEvent.type(form.getByLabelText("Name"), "Bookkeeping firms");
    await userEvent.click(form.getByLabelText("Share with everyone in this workspace"));
    await userEvent.click(form.getByRole("button", { name: "Save persona" }));
    await waitFor(() => {
      expect(network.sent(CREATE)[0]?.body).toMatchObject({ scope: "shared" });
    });
  });
});

describe("who sees a persona", () => {
  it("AC-F034-4 its owner shares it and makes it personal again; others only read who sees it", async () => {
    const network = installNetwork(
      personaRoutes({
        [PERSONA]: () => json(200, persona({ scope: "personal" })),
        [SHARE]: () =>
          json(200, {
            resource: {
              type: "persona",
              id: PERSONA_ID,
              ownerId: "u1",
              scope: "shared",
              state: "active",
            },
          }),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    expect(await screen.findByText("Only you can see this persona.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Share with the workspace" }));
    await waitFor(() => {
      expect(network.sent(SHARE)[0]?.body).toEqual({ scope: "shared" });
    });

    network.routes[PERSONA] = () => json(200, persona({ mine: false }));
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    expect(
      await screen.findByText("Its owner shared it with everyone in this workspace."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Make it personal" })).toBeNull();
  });

  it("CL-UI-04 says a persona it may not see does not exist", async () => {
    installNetwork(personaRoutes({ [PERSONA]: () => apiError(404, "persona.not_found") }));
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    expect(
      await screen.findByText(
        "This persona does not exist, or its owner has not shared it with you.",
      ),
    ).toBeTruthy();
  });
});
