// CR-117: a return from BuildBase whose code the API refuses is explained on
// the sign-in page and never starts another sign-in by itself; a refused
// client secret says how an admin fixes it (the SETUP_TOKEN recovery page).
import { BRAND } from "@ce/brand";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signInFailure } from "../src/lib/sign-in-failure.ts";
import { requestReauth } from "../src/lib/reauth.ts";
import { API, apiError, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { providerProps, resetSdk, sdkActions, setSdk } from "./fixtures/sdk.ts";
import { adminRoutes } from "./fixtures/setup-page.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const VERIFY = `POST ${API}/v1/auth/verify`;
const CLIENT_REFUSED = "buildbase.client_secret_refused";

beforeEach(() => {
  resetSdk();
  signInFailure.clear();
});

afterEach(() => {
  signInFailure.clear();
});

function signedOut() {
  setSdk({ isAuthenticated: false, user: undefined });
}

async function returnWithRefusedCode(refusal: Response) {
  installNetwork({
    ...readyRoutes(),
    [`GET ${API}/v1/auth/session`]: () => new Response(null, { status: 401 }),
    [VERIFY]: () => refusal,
  });
  signedOut();
  renderAppAt("/sign-in?code=abc");
  await screen.findByRole("heading", { name: `Sign in to ${BRAND.name}` });
  const auth = providerProps.at(-1)?.["auth"] as {
    callbacks: { handleAuthentication: (code: string) => Promise<unknown> };
  };
  // What the SDK does with the code BuildBase sent back.
  await expect(auth.callbacks.handleAuthentication("abc")).rejects.toThrow();
}

describe("a sign-in that did not finish", () => {
  it("CR-117 a refused client secret is explained, with the recovery link, and nothing signs in again by itself", async () => {
    await returnWithRefusedCode(apiError(503, CLIENT_REFUSED));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("This instance's sign-in client is refused.")).toBeTruthy();
    expect(alert.textContent).toContain("SETUP_TOKEN");
    expect(
      within(alert).getByRole("link", { name: "Open setup recovery" }).getAttribute("href"),
    ).toBe("/setup?recover=1");
    // A recent-sign-in request does not start BuildBase's sign-in on top of it either.
    requestReauth();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sdkActions.signIn).not.toHaveBeenCalled();
    // Only the button retries.
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(sdkActions.signIn).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("CR-117 a refused code says sign-in did not finish and offers Try again", async () => {
    await returnWithRefusedCode(apiError(401, "auth.sign_in_failed"));
    expect((await screen.findByRole("alert")).textContent).toContain("Sign-in did not finish.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(sdkActions.signIn).not.toHaveBeenCalled();
  });
});

describe("setup recovery with SETUP_TOKEN", () => {
  it("CR-117 /setup?recover=1 replaces BuildBase's details with the SETUP_TOKEN, asking for recover", async () => {
    const network = installNetwork(
      adminRoutes(
        {},
        {
          [`POST ${API}/v1/setup/buildbase`]: () =>
            json(200, { setup: { status: "complete" }, via: "token" }),
        },
      ),
    );
    signedOut();
    renderAppAt("/setup?recover=1");
    await screen.findByRole("heading", { level: 1, name: "Replace BuildBase's details" });
    expect(screen.queryByRole("form", { name: "Connect BuildBase" })).toBeNull();
    await userEvent.type(screen.getByLabelText("SETUP_TOKEN"), "break-glass-token");
    const form = await screen.findByRole("form", { name: "Connect BuildBase" });
    for (const [label, value] of [
      ["Organisation id", "0123456789abcdef01234567"],
      ["Auth client id", "client-id"],
      ["Auth client secret", "new-client-secret"],
      ["Organisation API token", "0123456789abcdef01234567:token"],
    ] as const)
      await userEvent.type(within(form).getByLabelText(label, { exact: true }), value);
    await userEvent.click(within(form).getByRole("button", { name: "Test and save" }));
    await screen.findByText("BuildBase's details are replaced.");
    expect(network.sent(`POST ${API}/v1/setup/buildbase`)[0]?.body).toMatchObject({
      token: "break-glass-token",
      recover: true,
    });
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe(
      "/sign-in",
    );
  });
});
