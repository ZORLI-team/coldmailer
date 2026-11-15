// T-077: the setup page's checklist, vault notice, setup code and app address (D-024).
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
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { checklist, enterToken, publicStatus, status } from "./fixtures/setup-page.ts";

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
    await screen.findByLabelText("Setup code");
    expect(network.sent(`GET ${API}/v1/setup/status`)).toHaveLength(1);
    expect(screen.getByText(/search for “first-run setup code”/).textContent).toContain(
      "SETUP_TOKEN",
    );
    await waitFor(() => {
      expect(checklist()).toEqual([
        "1Enter the setup codeTo do",
        "2Vault key (MASTER_KEY)Done",
        "3Connect BuildBaseTo do",
        "4App addressChecked after the setup code",
        "5Sign in as the first adminTo do",
        "6Add BuildBase's webhook secretChecked after the setup code",
      ]);
    });
    await enterToken("abcde-fghij-klmno-pqrst");
    await screen.findByRole("form", { name: "Connect BuildBase" });
    expect(checklist()).toEqual([
      "1Enter the setup codeDone",
      "2Vault key (MASTER_KEY)Done",
      "3Connect BuildBaseTo do",
      "4App addressDefault: any https address on localhost",
      "5Sign in as the first adminTo do",
      "6Add BuildBase's webhook secretTo do",
    ]);
  });

  it("AC-F008-4 D-024 a missing MASTER_KEY is explained before anything else, with how to set it", async () => {
    installNetwork({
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
    const notice = await screen.findByRole("alert");
    expect(notice.textContent).toContain("MASTER_KEY");
    expect(notice.textContent).toContain("openssl rand -base64 32");
    expect(checklist()[1]).toBe("2Vault key (MASTER_KEY)Fix it in the Cloudflare dashboard");
    await enterToken("abcde-fghij-klmno-pqrst");
    await screen.findByText("The API says: MASTER_KEY is not set.");
  });

  it("AC-F009-3 D-024 with the SETUP_TOKEN override the page asks for the token instead", async () => {
    installNetwork({
      ...setupRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus({ access: "setup_token" }),
    });
    renderAppAt("/setup");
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
    await enterToken("abcde-fghij-klmno-pqrst");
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
    expect(checklist()[3]).toBe(`4App addressSaved: ${window.location.origin}`);
  });

  it("AC-F009-3 D-024 someone signed in without the code becomes admin by entering it", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus({ status: "complete" }),
      [`POST ${API}/v1/setup/verify`]: () => apiError(403, "setup.not_instance_admin"),
    });
    renderAppAt("/setup");
    await screen.findByRole("heading", { name: "Enter the setup code to become the admin" });
    expect(screen.queryByText("Only an instance admin can change setup.")).toBeNull();
    network.routes[`POST ${API}/v1/setup/verify`] = () =>
      json(200, {
        setup: status({ status: "complete", buildbase: BUILDBASE, adminClaimed: true }),
        via: "admin",
      });
    await enterToken("abcde-fghij-klmno-pqrst");
    await screen.findByText("Setup is complete.");
  });
});
