// CR-117: a setup action that needs a recent sign-in (403
// auth.recent_sign_in_required) says why BuildBase's sign-in opens, and the
// wizard comes back to the same step afterwards with a note to press again.
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, API, installNetwork } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, sdkActions } from "./fixtures/sdk.ts";
import { adminRoutes } from "./fixtures/setup-page.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const WEBHOOK_SECRET_PUT = `PUT ${API}/v1/webhooks/buildbase/secret`;

beforeEach(() => {
  resetSdk();
  window.sessionStorage.clear();
});

describe("the setup wizard and a fresh sign-in", () => {
  it("CR-117 explains the sign-in a sensitive change asks for and returns to the same step", async () => {
    installNetwork(
      adminRoutes(
        { deployment: { agentClient: { clientId: null, clientSecret: null } } },
        { [WEBHOOK_SECRET_PUT]: () => apiError(403, "auth.recent_sign_in_required") },
      ),
    );
    renderAppAt("/setup");
    // Everything required is done, so the wizard opens at the optional AI agents step.
    await screen.findByRole("heading", { level: 1, name: "Optional: let AI agents connect" });
    await userEvent.click(screen.getByRole("button", { name: "Webhook, done" }));
    await screen.findByRole("heading", { level: 1, name: "Keep workspaces in sync" });
    const form = screen.getByRole("form", { name: "Webhook signing secret" });
    await userEvent.type(within(form).getByLabelText("Webhook signing secret"), "whsec-fake");
    await userEvent.click(within(form).getByRole("button", { name: /Save and check/ }));

    await screen.findByText(
      "This change needs a recent sign-in. BuildBase asks you to sign in again, then you come back to this step.",
    );
    await vi.waitFor(() => {
      expect(sdkActions.signIn).toHaveBeenCalledTimes(1);
    });

    // Back from BuildBase: the page loads again, at the webhook step, not the agents step.
    cleanup();
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Keep workspaces in sync" });
    expect(screen.getByText("You signed in again.")).toBeTruthy();
    // Only once: the next load resumes as usual.
    cleanup();
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Optional: let AI agents connect" });
    expect(screen.queryByText("You signed in again.")).toBeNull();
  });
});
