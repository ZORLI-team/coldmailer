// CR-117: the first-admin step in a browser that never entered the setup code
// (BuildBase saved from another browser) says to sign in and then enter the
// code, not that this browser holds it.
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { publicStatus } from "./fixtures/setup-page.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("the first admin step in a fresh browser", () => {
  it("CR-117 says to sign in, then enter the setup code, when this page never took the code", async () => {
    installNetwork({
      ...readyRoutes(),
      [`GET ${API}/v1/setup/status`]: publicStatus({ status: "complete", adminClaimed: false }),
      [`POST ${API}/v1/setup/verify`]: () => apiError(401, "auth.signed_out"),
    });
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Become the first admin" });
    expect(
      screen.getByText(
        "Sign in with BuildBase. This page then asks for the setup code from the API Worker's logs (unless this browser already entered it): enter it and you become this instance's admin, and the setup code stops working. You come back here after signing in.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/it holds the setup code you entered/)).toBeNull();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
  });
});
