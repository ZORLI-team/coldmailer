// T-091 (CR-114): the first-run setup wizard against a scripted API: the
// welcome, resuming at the first step not done (from the server), done
// steps passed, the copy fields from this deployment's own addresses, the
// webhook's live status and workspaces, the optional AI agents step, the
// finished page's health check, the phone and tablet progress, and axe.
import { BRAND } from "@ce/brand";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_QUERY, TABLET_QUERY } from "../src/components/layout/viewport.ts";
import { BACKFILL, check, result } from "./fixtures/deployment.ts";
import { API, apiError, installNetwork, json, setupRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  adminRoutes,
  AGENTS_SKIPPED,
  checklist,
  enterToken,
  startSetup,
  status,
} from "./fixtures/setup-page.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const standIn = window.matchMedia.bind(window);
const WEBHOOK_SECRET_PUT = `PUT ${API}/v1/webhooks/buildbase/secret`;

/** Stands in a window `width` px wide for the wizard's media queries. */
function useWidth(width: number): void {
  const limits: Record<string, number> = { [PHONE_QUERY]: 834, [TABLET_QUERY]: 1200 };
  window.matchMedia = (query: string) =>
    ({
      matches: width < (limits[query] ?? 0),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList;
}

beforeEach(() => {
  resetSdk();
});

afterEach(() => {
  window.matchMedia = standIn;
});

describe("the setup wizard", () => {
  it("T-091 welcome says what setup does, its six steps and what to have open, then starts at the setup code", async () => {
    installNetwork(setupRoutes());
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: `Let's set up ${BRAND.name}` });
    expect(screen.getByText(/Six steps, about 15 minutes/)).toBeTruthy();
    const need = screen.getByRole("region", { name: "Have these open in other tabs" });
    expect(
      within(need)
        .getByRole("link", { name: "Open Cloudflare (opens in a new tab)" })
        .getAttribute("href"),
    ).toBe("https://dash.cloudflare.com/");
    const next = within(screen.getByRole("region", { name: "What happens next" }));
    expect(next.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "1. Prove you own this serverPaste the setup code from the logs.",
      "2. Check the vault keyMASTER_KEY is set and opens the vault.",
      "3. Connect BuildBaseCreate a sign-in client and paste its values.",
      "4. Become the first adminSign in once. You manage this instance.",
      "5. Add the webhookSo new workspaces appear here by themselves.",
      "6. Optional: AI agentsLet Claude and others connect over MCP.",
    ]);
    await startSetup();
    await screen.findByRole("heading", { level: 1, name: "Prove you own this server" });
    expect(screen.getByText("First-run setup · step 1 of 6")).toBeTruthy();
    // Back returns to the welcome while the code is not checked yet.
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { level: 1, name: `Let's set up ${BRAND.name}` });
  });

  it("T-091 resumes at the first step not done, from the server, and shows done steps as done and passable", async () => {
    const network = installNetwork(
      adminRoutes({ deployment: { agentClient: { clientId: null, clientSecret: null } } }),
    );
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Optional: let AI agents connect" });
    expect(screen.queryByRole("heading", { name: `Let's set up ${BRAND.name}` })).toBeNull();
    expect(checklist()).toEqual([
      "Setup code: done",
      "Vault key: done",
      "Connect BuildBase: done",
      "First admin: done",
      "Webhook: done",
      "6AI agents · optional: current",
    ]);
    expect(screen.getByText("Signed in as Fran Founder · instance admin")).toBeTruthy();
    // A done step opens again, and Continue passes it.
    await userEvent.click(screen.getByRole("button", { name: "Vault key, done" }));
    await screen.findByText("MASTER_KEY opens the vault.");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { level: 1, name: "Connect BuildBase for sign-in" });
    expect(network.sent(`POST ${API}/v1/setup/verify`)[0]?.body).toEqual({});
  });

  it("T-091 the optional AI agents step can be skipped, remembered in this browser, and leads to the finished page", async () => {
    installNetwork(adminRoutes());
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Optional: let AI agents connect" });
    await userEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await screen.findByRole("heading", { level: 1, name: "Your instance is ready" });
    expect(window.localStorage.getItem(AGENTS_SKIPPED)).toBe("1");
  });

  it("T-091 the BuildBase step gives this app's own redirect URL to copy", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    installNetwork({
      ...setupRoutes(),
      [`POST ${API}/v1/setup/verify`]: () => json(200, { setup: status(), via: "token" }),
    });
    renderAppAt("/setup");
    await startSetup();
    await enterToken("abcde-fghij-klmno-pqrst");
    await screen.findByText("Code accepted.");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    const redirect = `${window.location.origin}/sign-in`;
    expect(await screen.findByText(redirect)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Copy Redirect URL" }));
    expect(writeText).toHaveBeenCalledWith(redirect);
    expect(screen.getByText("Continue opens once BuildBase accepts the details")).toBeTruthy();
  });

  it("T-091 CR-117 a refused redirect URL is named in plain words and its copy field is marked", async () => {
    const redirect = `${window.location.origin}/sign-in`;
    const message = `BuildBase does not accept the redirect URL ${redirect} yet. In the BuildBase console, add ${redirect} to the redirect URLs of this app's web auth client (the Connect BuildBase step shows it with a Copy button), then press Test and save again.`;
    installNetwork({
      ...setupRoutes(),
      [`POST ${API}/v1/setup/verify`]: () => json(200, { setup: status(), via: "token" }),
      [`POST ${API}/v1/setup/buildbase`]: () =>
        apiError(422, "setup.return_url_refused", { returnUrl: redirect }, message),
    });
    renderAppAt("/setup");
    await startSetup();
    await enterToken("abcde-fghij-klmno-pqrst");
    await screen.findByText("Code accepted.");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText(redirect);
    const copy = screen.getByRole("button", { name: "Copy Redirect URL" });
    expect(copy.getAttribute("aria-describedby")).toBeNull();
    const form = screen.getByRole("form", { name: "Connect BuildBase" });
    for (const [label, value] of [
      ["Organisation id", "0123456789abcdef01234567"],
      ["Auth client id", "client-id"],
      ["Auth client secret", "client-secret"],
      ["Organisation API token", "0123456789abcdef01234567:token"],
    ] as const)
      await userEvent.type(within(form).getByLabelText(label, { exact: true }), value);
    await userEvent.click(within(form).getByRole("button", { name: "Test and save" }));
    const hint =
      "BuildBase does not accept this redirect URL yet. Copy it, add it to the redirect URLs of this app's web auth client in the BuildBase console, then press Test and save again.";
    // The wizard's own words, beside the field, instead of the API's sentence.
    expect((await screen.findByRole("alert")).textContent).toBe(hint);
    expect(screen.queryByText(message)).toBeNull();
    const described = copy.getAttribute("aria-describedby");
    expect(described === null ? null : document.getElementById(described)?.textContent).toBe(hint);
    expect(copy.closest(".ce-wizard__copy--attention")).not.toBeNull();
  });

  it("T-091 the webhook step saves the secret, sets up BuildBase's workspaces and says when BuildBase last reached us", async () => {
    const network = installNetwork(
      adminRoutes(
        { setup: { webhookSecret: false }, deployment: { webhookSecret: null } },
        {
          [WEBHOOK_SECRET_PUT]: () =>
            json(200, {
              secret: {
                name: "buildbase.webhook_secret",
                masked: "••••c0de",
                updatedAt: 1,
                updatedBy: "u1",
              },
            }),
          [BACKFILL]: () => json(200, { provisioned: 2, skipped: 1 }),
          [check("webhook_secret")]: () => result("webhook_secret", "pass", { masked: "••••c0de" }),
        },
      ),
    );
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Keep workspaces in sync" });
    expect(screen.getByText(`${API}/v1/webhooks/buildbase`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", true);
    const form = screen.getByRole("form", { name: "Webhook signing secret" });
    await userEvent.type(within(form).getByLabelText("Webhook signing secret"), "whsec-fake");
    await userEvent.click(within(form).getByRole("button", { name: "Save and check" }));
    await screen.findByText("Secret saved as ••••c0de.");
    await screen.findByText(
      "Existing workspaces checked: 2 set up now, 1 already here or archived.",
    );
    await screen.findByText(/Waiting for BuildBase's first event/);
    expect(network.sent(BACKFILL)).toHaveLength(1);
    expect(form.textContent).not.toContain("whsec-fake");

    const at = Date.UTC(2026, 10, 21, 9, 30);
    network.routes[check("webhook_secret")] = () =>
      result("webhook_secret", "pass", { masked: "••••c0de", lastDeliveryAt: at });
    await userEvent.click(within(form).getByRole("button", { name: "Check again" }));
    await screen.findByText(/^Last event received /);
    expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", false);
  });

  it("T-091 below 1200 px the steps are a progress bar, with every step under All steps", async () => {
    useWidth(375);
    installNetwork(
      adminRoutes({ setup: { webhookSecret: false }, deployment: { webhookSecret: null } }),
    );
    renderAppAt("/setup");
    await screen.findByRole("heading", { level: 1, name: "Keep workspaces in sync" });
    const bar = screen.getByRole("progressbar", { name: "Setup progress" });
    expect(bar.getAttribute("aria-valuenow")).toBe("5");
    expect(bar.getAttribute("aria-valuemax")).toBe("6");
    expect(screen.getByText("Step 5 of 6: Webhook")).toBeTruthy();
    await userEvent.click(screen.getByText("All steps"));
    expect(checklist()).toHaveLength(6);
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
  });
});
