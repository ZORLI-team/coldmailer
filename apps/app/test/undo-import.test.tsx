// CR-247: the latest imports under the import form, the companies one added,
// and undoing it part by part.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { company, companyRoutes, importResult } from "./fixtures/companies.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { violations } from "./fixtures/home-page.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const IMPORTS = `GET ${API}/v1/imports`;
const ID = importResult().id;
const UNDO = `POST ${API}/v1/imports/${ID}/undo`;

describe("the latest imports", () => {
  it("CR-247 undoes one after asking, and says what stays because it is in use", async () => {
    const network = installNetwork(
      companyRoutes({
        [IMPORTS]: () => json(200, { items: [importResult({ companiesAdded: 1500 })] }),
        [UNDO]: () =>
          json(
            200,
            network.sent(UNDO).length === 1
              ? { archived: 1000, left: 498, inUse: 2 }
              : { archived: 498, left: 0, inUse: 2 },
          ),
      }),
    );
    renderAppAt("/companies/import");
    const latest = within(await screen.findByRole("region", { name: "Latest imports" }));
    latest.getByText("agencies.csv");
    latest.getByText("Companies added: 1,500. People: 1.");
    expect(await violations()).toEqual([]);
    await userEvent.click(latest.getByRole("button", { name: "Undo import" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Undo this import?" }));
    expect(network.sent(UNDO)).toHaveLength(0);
    await userEvent.click(dialog.getByRole("button", { name: "Archive them" }));
    await screen.findByText("1,498 companies archived.");
    screen.getByText("2 stay: a campaign or a sequence uses them.");
    expect(network.sent(UNDO)).toHaveLength(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("CR-247 shows only the companies one import added, and the way back to all", async () => {
    installNetwork(
      companyRoutes({
        [`GET ${API}/v1/companies?importId=${ID}`]: () =>
          json(200, { items: [company({ name: "Kiln and Co" })], next: null, nextCursor: null }),
      }),
    );
    renderAppAt(`/companies?import=${ID}`);
    await screen.findByRole("link", { name: "Kiln and Co" });
    await userEvent.click(screen.getByRole("link", { name: "Show all companies" }));
    await screen.findByRole("link", { name: "Copperleaf Digital" });
  });
});
