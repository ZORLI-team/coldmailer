// T-077: the setup page's progress, vault check, setup code and app address
// (D-024); since T-091 the page is the setup wizard, whose step list shows
// what is done and what is left.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  apiError,
  BUILDBASE,
  installNetwork,
  json,
  readyRoutes,
  setupRoutes,
} from "./fixtures/fake-api.ts";
import { overview } from "./fixtures/deployment.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  checklist,
  continueSetup,
  enterToken,
  publicStatus,
  startSetup,
  status,
} from "./fixtures/setup-page.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("the setup checklist", () => {
  it("AC-F009-3 D-024 a checklist shows what is done and what is left, and where the setup code is", async () => {
    const network = installNetwork({
      ...setupRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus(),
      [`POST ${API}/v1/setup/verify`]: () => json(200, { setup: status(), via: "token" }),
    });
    renderAppAt("/setup");
    await startSetup();
    await screen.findByLabelText("Setup code");
    expect(network.sent(`GET ${API}/v1/setup/status`)).toHaveLength(1);
    expect(screen.getByText(/Search for “first-run setup code”/)).toBeTruthy();
    expect(screen.getByText("There is no code in the logs")).toBeTruthy();
    expect(screen.getByText(/Add a secret named SETUP_TOKEN/).textContent).toContain("SETUP_TOKEN");
    await waitFor(() => {
      expect(checklist()).toEqual([
        "1Setup code: current",
        "Vault key: done",
        "3Connect BuildBase: todo",
        "4First admin: todo",
        "5Webhook: todo",
        "6AI agents · optional: todo",
      ]);
    });
    await enterToken("abcde-fghij-klmno-pqrst");
    await screen.findByText("Code accepted.");
    await continueSetup();
    await continueSetup();
    await screen.findByRole("form", { name: "Connect BuildBase" });
    expect(checklist()).toEqual([
      "Setup code: done",
      "Vault key: done",
      "3Connect BuildBase: current",
      "4First admin: todo",
      "5Webhook: todo",
      "6AI agents · optional: todo",
    ]);
  });

  it("AC-F008-4 D-024 a missing MASTER_KEY is explained before anything else, with how to set it", async () => {
    const network = installNetwork({
      ...setupRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus({ vaultReady: false }),
      [`POST ${API}/v1/setup/verify`]: () =>
        json(200, {
          setup: status({
            vault: {
              status: "error",
              code: "vault.master_key_missing",
              message: "MASTER_KEY is not set.",
            },
          }),
          via: "token",
        }),
    });
    renderAppAt("/setup");
    await startSetup();
    expect(checklist()[1]).toBe("2Vault key: todo");
    await enterToken("abcde-fghij-klmno-pqrst");
    await continueSetup();
    const notice = await screen.findByRole("alert");
    expect(notice.textContent).toContain("The vault key is missing or wrong.");
    expect(notice.textContent).toContain("The API says: MASTER_KEY is not set.");
    const how = screen.getByRole("region", { name: "Set MASTER_KEY as a secret" });
    expect(how.textContent).toContain("openssl rand -base64 32");
    expect(how.textContent).toContain("Type: Secret, never a plain-text variable.");
    expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", true);

    // Set in Cloudflare, then checked again with the same code.
    network.routes[`POST ${API}/v1/setup/verify`] = () =>
      json(200, { setup: status(), via: "token" });
    await userEvent.click(within(how).getByRole("button", { name: "Check again" }));
    await screen.findByText("MASTER_KEY opens the vault.");
    expect(network.sent(`POST ${API}/v1/setup/verify`)[1]?.body).toEqual({
      token: "abcde-fghij-klmno-pqrst",
    });
    expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", false);
  });

  it("AC-F009-3 D-024 with the SETUP_TOKEN override the page asks for the token instead", async () => {
    installNetwork({
      ...setupRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus({ access: "setup_token" }),
    });
    renderAppAt("/setup");
    await startSetup();
    await screen.findByLabelText("Setup token");
    expect(screen.queryByText(/first-run setup code/)).toBeNull();
  });

  it("AC-F007-4 D-024 the app's address can be narrowed to exact origins", async () => {
    const network = installNetwork({
      ...setupRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus(),
      [`POST ${API}/v1/setup/verify`]: () => json(200, { setup: status(), via: "token" }),
      [`PUT ${API}/v1/setup/app-origins`]: () =>
        json(200, {
          setup: status({
            appOrigins: { source: "settings", origins: [window.location.origin], site: null },
          }),
          via: "token",
        }),
    });
    renderAppAt("/setup");
    await startSetup();
    await enterToken("abcde-fghij-klmno-pqrst");
    await screen.findByText("Code accepted.");
    await continueSetup();
    await continueSetup();
    await userEvent.click(
      await screen.findByText("Optional: limit which addresses may use the API"),
    );
    const form = await screen.findByRole("form", { name: "Confirm the app's address" });
    expect(form.textContent).toContain("any https address on localhost");
    const field = within(form).getByRole("textbox", { name: "App addresses" });
    expect(field).toHaveProperty("value", window.location.origin);
    await userEvent.click(within(form).getByRole("button", { name: "Save addresses" }));
    await screen.findByText("Addresses saved.");
    expect(network.sent(`PUT ${API}/v1/setup/app-origins`)[0]?.body).toEqual({
      token: "abcde-fghij-klmno-pqrst",
      origins: [window.location.origin],
    });
    // The saved origins are what the API now answers.
    expect(form.textContent).toContain(
      "The API answers only browsers on the addresses saved here.",
    );
  });

  it("AC-F009-3 D-024 someone signed in without the code becomes admin by entering it", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus({ status: "complete" }),
      [`POST ${API}/v1/setup/verify`]: () => apiError(403, "setup.not_instance_admin"),
      [`GET ${API}/v1/deployment`]: () => apiError(403, "auth.forbidden"),
    });
    renderAppAt("/setup");
    await screen.findByRole("heading", { name: "Enter the setup code to become the admin" });
    expect(screen.queryByText("Only an instance admin can change setup.")).toBeNull();
    network.routes[`POST ${API}/v1/setup/verify`] = () =>
      json(200, {
        setup: status({ status: "complete", buildbase: BUILDBASE, adminClaimed: true }),
        via: "admin",
      });
    network.routes[`GET ${API}/v1/deployment`] = () => json(200, overview());
    await enterToken("abcde-fghij-klmno-pqrst");
    await screen.findByText("You are this instance's admin.");
  });
});
