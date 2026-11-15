// T-019: the first-run setup page (F-009) against a scripted API.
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
import { enterToken, publicStatus, status } from "./fixtures/setup-page.ts";
import { resetSdk, sdkActions } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const SECRET = "client-secret-value";
const API_TOKEN = `${BUILDBASE.orgId}:org-token-value`;

async function fillBuildBase() {
  const form = await screen.findByRole("form", { name: "Connect BuildBase" });
  const field = (name: string) => within(form).getByRole("textbox", { name });
  await userEvent.clear(field("BuildBase API address"));
  await userEvent.type(field("BuildBase API address"), BUILDBASE.serverUrl);
  await userEvent.type(field("Organisation id"), BUILDBASE.orgId);
  await userEvent.type(field("Auth client id"), BUILDBASE.clientId);
  await userEvent.type(within(form).getByLabelText("Auth client secret"), SECRET);
  await userEvent.type(within(form).getByLabelText("Organisation API token"), API_TOKEN);
  return form;
}

describe("first-run setup", () => {
  it("AC-F009-2 tests BuildBase's details with the API before saving, and marks only refused fields", async () => {
    const network = installNetwork({
      ...setupRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus(),
      [`POST ${API}/v1/setup/verify`]: () => json(200, { setup: status(), via: "token" }),
      [`POST ${API}/v1/setup/buildbase`]: () =>
        apiError(
          422,
          "setup.credentials_refused",
          { fields: ["clientSecret"] },
          "BuildBase refused these details.",
        ),
    });
    renderAppAt("/setup");
    await enterToken("the-setup-token");
    expect(network.sent(`POST ${API}/v1/setup/verify`)[0]?.body).toEqual({
      token: "the-setup-token",
    });

    const form = await fillBuildBase();
    await userEvent.click(within(form).getByRole("button", { name: "Test and save" }));
    const secretField = within(form).getByLabelText("Auth client secret");
    await waitFor(() => {
      expect(secretField.getAttribute("aria-invalid")).toBe("true");
    });
    expect(within(form).getByLabelText("Organisation id").getAttribute("aria-invalid")).toBeNull();
    expect(within(form).getByRole("alert").textContent).toContain(
      "BuildBase refused these details.",
    );
    expect(form.textContent).not.toContain(SECRET);
    expect(network.sent(`POST ${API}/v1/setup/buildbase`)[0]?.body).toEqual({
      token: "the-setup-token",
      buildbase: { ...BUILDBASE, clientSecret: SECRET, apiToken: API_TOKEN },
    });

    network.routes[`POST ${API}/v1/setup/buildbase`] = () =>
      json(200, { setup: status({ status: "complete", buildbase: BUILDBASE }), via: "token" });
    await userEvent.click(within(form).getByRole("button", { name: "Test and save" }));
    await screen.findByText("BuildBase is connected.");

    network.routes[`GET ${API}/config.json`] = readyRoutes()[
      `GET ${API}/config.json`
    ] as () => Response;
    network.routes[`POST ${API}/v1/setup/verify`] = () => apiError(401, "auth.signed_out");
    await userEvent.click(screen.getByRole("button", { name: "Continue to sign in" }));
    await userEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(sdkActions.signIn).toHaveBeenCalledOnce();
    expect(window.sessionStorage.getItem("ce-sign-in-redirect")).toBe("/setup");
  });

  it("AC-F009-3 a wrong token, or one that stopped working, says what happened", async () => {
    const network = installNetwork({
      ...setupRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus(),
      [`POST ${API}/v1/setup/verify`]: () =>
        apiError(401, "setup.invalid_token", {}, "The setup token is wrong."),
    });
    renderAppAt("/setup");
    await enterToken("wrong");
    expect((await screen.findByRole("alert")).textContent).toContain("The setup token is wrong.");
    network.routes[`POST ${API}/v1/setup/verify`] = () =>
      apiError(403, "setup.token_retired", {}, "The setup token stopped working.");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText(/The setup token stopped working/);
    expect(screen.queryByRole("form", { name: "Connect BuildBase" })).toBeNull();
  });

  it("AC-F009-4 an instance admin reruns setup without the token and saves the webhook secret", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus({
        status: "complete",
        adminClaimed: true,
        access: "admin",
      }),
      [`POST ${API}/v1/setup/verify`]: () =>
        json(200, {
          setup: status({
            status: "complete",
            buildbase: BUILDBASE,
            adminClaimed: true,
            tokenAccepted: false,
          }),
          via: "admin",
        }),
      [`PUT ${API}/v1/webhooks/buildbase/secret`]: () =>
        json(200, {
          secret: {
            name: "buildbase.webhook_secret",
            masked: "••••c0de",
            updatedAt: 1,
            updatedBy: "u1",
          },
        }),
    });
    renderAppAt("/setup");
    await screen.findByText("Setup is complete.");
    expect(network.sent(`POST ${API}/v1/setup/verify`)[0]?.body).toEqual({});
    expect(screen.queryByLabelText("Setup code")).toBeNull();
    const buildbase = screen.getByRole("form", { name: "Connect BuildBase" });
    expect(within(buildbase).getByRole("textbox", { name: "Organisation id" })).toHaveProperty(
      "value",
      BUILDBASE.orgId,
    );

    const webhook = screen.getByRole("form", { name: "Add BuildBase's webhook secret" });
    expect(webhook.textContent).toContain(`${API}/v1/webhooks/buildbase`);
    await userEvent.type(within(webhook).getByLabelText("Webhook signing secret"), "whsec-value");
    await userEvent.click(within(webhook).getByRole("button", { name: "Save secret" }));
    await screen.findByText("Stored as ••••c0de.");
    expect(network.sent(`PUT ${API}/v1/webhooks/buildbase/secret`)[0]?.body).toEqual({
      secret: "whsec-value",
    });
    expect(webhook.textContent).not.toContain("whsec-value");
  });

  it("AC-F009-4 someone signed in who is not an instance admin cannot change setup", async () => {
    installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus({
        status: "complete",
        adminClaimed: true,
        access: "admin",
      }),
      [`POST ${API}/v1/setup/verify`]: () => apiError(403, "setup.not_instance_admin"),
    });
    renderAppAt("/setup");
    await screen.findByText("Only an instance admin can change setup.");
    expect(screen.queryByLabelText("Setup code")).toBeNull();
    expect(screen.queryByRole("form", { name: "Connect BuildBase" })).toBeNull();
  });
});
