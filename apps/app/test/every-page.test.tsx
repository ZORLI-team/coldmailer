// CR-139: lists and pickers read every page of the API's answer, not only
// the first 50 rows. CR-161: screens that keep a list under one query key
// read it in one shape, whichever screen opens first.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { campaignRoutes } from "./fixtures/campaigns.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { emptyWorkspace, readyWorkspace, TITLE } from "./fixtures/home-page.ts";
import { LIST, personaRoutes, summary } from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("every page", () => {
  it("CR-139 lists personas past the first page of 50", async () => {
    installNetwork(
      personaRoutes({
        [LIST]: () => json(200, { items: [summary()], next: "prs_page2", nextCursor: "prs_page2" }),
        [`${LIST}?cursor=prs_page2`]: () =>
          json(200, {
            items: [summary({ id: "prs_01JD0000000000000000000009", name: "Studio owners" })],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt("/personas");
    const table = await screen.findByRole("table", {
      name: "Personas you can see, their offers, current versions and who sees them",
    });
    expect(within(table).getByRole("row", { name: /Agency finance lead/ })).toBeTruthy();
    expect(within(table).getByRole("row", { name: /Studio owners/ })).toBeTruthy();
  });

  const openFromNav = async (name: string) => {
    const nav = await screen.findByRole("navigation", { name: "Main" });
    await userEvent.click(within(nav).getByRole("link", { name }));
  };

  it("CR-161 Campaigns opens after Home, with none yet", async () => {
    installNetwork(emptyWorkspace());
    renderAppAt("/");
    await screen.findByRole("region", { name: "Setup" });
    await openFromNav("Campaigns");
    expect(await screen.findByText("No campaigns yet")).toBeTruthy();
  });

  it("CR-161 Campaigns opens after Home, with campaigns", async () => {
    installNetwork({ ...campaignRoutes(), ...readyWorkspace() });
    renderAppAt("/");
    await screen.findByRole("heading", { level: 1, name: TITLE });
    await openFromNav("Campaigns");
    const table = await screen.findByRole("table", { name: "Campaigns, newest first" });
    expect(within(table).getByRole("row", { name: /Agency finance leads/ })).toBeTruthy();
  });

  it("CR-161 Home opens after Campaigns", async () => {
    installNetwork(emptyWorkspace());
    renderAppAt("/campaigns");
    await screen.findByText("No campaigns yet");
    await openFromNav("Home");
    const setup = await screen.findByRole("region", { name: "Setup" });
    expect(within(setup).getByText("0 of 10 done")).toBeTruthy();
  });
});
