// CR-139: lists and pickers read every page of the API's answer, not only
// the first 50 rows.
import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installNetwork, json } from "./fixtures/fake-api.ts";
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
        [LIST]: () => json(200, { items: [summary()], next: "prs_page2" }),
        [`${LIST}?after=prs_page2`]: () =>
          json(200, {
            items: [summary({ id: "prs_01JD0000000000000000000009", name: "Studio owners" })],
            next: null,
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
});
