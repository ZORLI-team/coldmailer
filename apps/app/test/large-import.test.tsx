// CR-232: a large import goes on in the background: its screen says how far
// it is and shows the end, or that it stopped, on its own.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { companyRoutes, CSV, importResult, RUN } from "./fixtures/companies.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const ONE_IMPORT = `GET ${API}/v1/imports/cor_01JD0000000000000000000009`;
const running = { status: "running", rows: 3000, rowsDone: 1000, skipped: [], skippedCount: 0 };

beforeEach(() => {
  resetSdk();
});

async function importFile() {
  renderAppAt("/companies/import");
  await screen.findByRole("heading", { level: 1, name: "Import companies" });
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error("no file input");
  await userEvent.upload(input, new File([CSV], "agencies.csv", { type: "text/csv" }));
  await userEvent.click(await screen.findByRole("button", { name: /^Import 1 / }));
}

describe("a large import", () => {
  it("CR-232 shows how far it is, then what it added", async () => {
    const network = installNetwork(
      companyRoutes({
        [RUN]: () => json(201, importResult({ ...running, rowsDone: 0 })),
        [ONE_IMPORT]: () => json(200, importResult(running)),
      }),
    );
    await importFile();
    expect(await screen.findByText(/^1,000 of 3,000 rows done\./)).toBeTruthy();
    network.routes[ONE_IMPORT] = () =>
      json(
        200,
        importResult({ rows: 3000, rowsDone: 3000, companiesAdded: 2990, skippedCount: 9 }),
      );
    expect(await screen.findAllByText(/2990/, undefined, { timeout: 8000 })).not.toHaveLength(0);
    expect(screen.getByText("The first 1 are listed.")).toBeTruthy();
  }, 15_000);

  it("CR-232 says when it stopped part way", async () => {
    installNetwork(
      companyRoutes({
        [RUN]: () => json(201, importResult({ ...running, rowsDone: 0 })),
        [ONE_IMPORT]: () =>
          json(
            200,
            importResult({ ...running, status: "failed", failureCode: "import.part_missing" }),
          ),
      }),
    );
    await importFile();
    expect(await screen.findByText("The import stopped")).toBeTruthy();
  });
});
