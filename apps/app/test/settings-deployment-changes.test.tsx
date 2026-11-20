// T-087: Settings: deployment's changes (CR-107) in jsdom: BuildBase's
// details with the secrets replace-only (never shown back), the billing mode
// with its loaded version, and the provisioning backfill. Fake values only.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, BUILDBASE, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  BACKFILL,
  FAKE_SECRET,
  openScreen,
  overview,
  routes,
  SAVE_BILLING,
  SAVE_BUILDBASE,
  section,
} from "./fixtures/deployment.ts";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("Settings: deployment changes", () => {
  it("T-087 BuildBase's details are saved without the secrets left empty, and a refused field is named", async () => {
    const network = installNetwork(
      routes({
        [SAVE_BUILDBASE]: () =>
          apiError(422, "setup.credentials_refused", { fields: ["clientSecret"] }),
      }),
    );
    await openScreen();
    const form = within(section("BuildBase connection"));
    const clientId = form.getByRole("textbox", { name: "Auth client id" });
    await userEvent.clear(clientId);
    await userEvent.type(clientId, "client_other");
    await userEvent.type(form.getByLabelText("Auth client secret"), FAKE_SECRET);
    await userEvent.click(form.getByRole("button", { name: "Test and save" }));
    await form.findByText("BuildBase refused this value. Copy it again from the console.");
    expect(network.sent(SAVE_BUILDBASE)[0]?.body).toEqual({
      serverUrl: BUILDBASE.serverUrl,
      orgId: BUILDBASE.orgId,
      clientId: "client_other",
      clientSecret: FAKE_SECRET,
    });

    network.routes[SAVE_BUILDBASE] = () => json(200, overview());
    await userEvent.clear(form.getByLabelText("Auth client secret"));
    await userEvent.click(form.getByRole("button", { name: "Test and save" }));
    await screen.findByText("BuildBase details saved.");
    expect(network.sent(SAVE_BUILDBASE)[1]?.body).toEqual({
      serverUrl: BUILDBASE.serverUrl,
      orgId: BUILDBASE.orgId,
      clientId: "client_other",
    });
    expect(document.body.textContent).not.toContain(FAKE_SECRET);
  });

  it("T-087 the billing mode is saved with the version the screen loaded", async () => {
    const network = installNetwork(
      routes({
        [SAVE_BILLING]: () =>
          json(200, {
            setting: {
              section: "billing",
              scope: "instance",
              layer: "instance",
              value: { mode: "hosted" },
              source: "instance",
              version: 3,
              updatedAt: 1,
              updatedBy: "u1",
              limits: [],
            },
          }),
      }),
    );
    await openScreen();
    const billing = within(section("Billing"));
    await userEvent.click(
      billing.getByRole("radio", { name: "Hosted (BuildBase plans and credits)" }),
    );
    await userEvent.click(billing.getByRole("button", { name: "Save billing mode" }));
    await screen.findByText("Billing mode saved.");
    expect(network.sent(SAVE_BILLING)[0]?.body).toEqual({ value: { mode: "hosted" }, version: 2 });
  });

  it("T-087 the provisioning backfill says how many workspaces it provisioned, or why it could not run", async () => {
    const network = installNetwork(
      routes({ [BACKFILL]: () => json(200, { provisioned: 3, skipped: 1 }) }),
    );
    await openScreen();
    const provisioning = within(section("Workspace provisioning"));
    await userEvent.click(provisioning.getByRole("button", { name: "Run provisioning backfill" }));
    await provisioning.findByText("Workspaces provisioned: 3. Already here or archived: 1.");
    network.routes[BACKFILL] = () => apiError(403, "auth.recent_sign_in_required");
    await userEvent.click(provisioning.getByRole("button", { name: "Run provisioning backfill" }));
    await provisioning.findByText("The backfill could not run.");
  });
});
