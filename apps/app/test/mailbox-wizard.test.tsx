// T-093: the connect a mailbox wizard (F-018; CR-114, board MailboxWizard)
// in jsdom, from a scripted network: three steps (provider, sign-in or the
// SMTP and IMAP form, sending limits); the provider's return opens the last
// step from what the server saved; a copied sign-in link waits until the
// new mailbox is listed; Other ways switches provider; below 1200 px the
// steps are a progress bar; every step passes axe. The T-023 tests in
// mailbox-connect.test.tsx walk the same wizard.
import { DAILY_CAP_WARMED, RAMP_START_PER_DAY, RAMP_STEP_PER_DAY } from "@ce/core/constants";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_QUERY, TABLET_QUERY } from "../src/components/layout/viewport.ts";
import { API, installNetwork, json, readyRoutes, type Routes } from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);
const opened = vi.hoisted(() => [] as string[]);
vi.mock("../src/routes/mailboxes/connect/components/open-sign-in.ts", () => ({
  openSignIn: (url: string) => opened.push(url),
}));

const standIn = window.matchMedia.bind(window);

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
  opened.length = 0;
});

afterEach(() => {
  window.matchMedia = standIn;
});

const LIST = `GET ${API}/v1/mailboxes`;
const OPTIONS = `GET ${API}/v1/mailboxes/connect-options`;
const START = `POST ${API}/v1/mailboxes/oauth/start`;
const NEW_ID = "mbx_01JD0000000000000000000009";

function mailbox(overrides: Record<string, unknown> = {}) {
  return {
    id: "mbx_01JD0000000000000000000001",
    address: "sam@trybrightside.example",
    displayName: "Sam Rivera",
    provider: "google",
    providerAppId: "app_01JD0000000000000000000001",
    visibility: "shared",
    mine: true,
    status: "connected",
    connectedAt: 1,
    ...overrides,
  };
}

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [LIST]: () => json(200, { items: [mailbox()] }),
    [OPTIONS]: () =>
      json(200, {
        apps: [
          {
            id: "app_01JD0000000000000000000001",
            name: "Brightside Google",
            provider: "google",
            scope: "workspace",
          },
        ],
        available: { google: true, smtp: true },
        smtpPorts: [465, 587],
        imapPorts: [993],
      }),
    [START]: () =>
      json(200, { authorizationUrl: "https://accounts.example.test/authorize?state=w" }),
    ...extra,
  };
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

const title = (name: string) => screen.findByRole("heading", { level: 1, name });

describe("the connect a mailbox wizard", () => {
  it("CL-UI-05 T-093 has three steps: provider, sign-in and sending limits, each without axe violations", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes/connect");
    await title("Where is the mailbox you send from?");
    const steps = screen.getByRole("navigation", { name: "Steps" });
    expect(
      within(steps)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["1Provider", "2Sign in", "3Sending limits"]);
    expect(await violations()).toEqual([]);

    await userEvent.click(screen.getByRole("radio", { name: /^Google Workspace or Gmail/ }));
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await title("Sign in to the mailbox you send from");
    expect(screen.getByText("Step 2 of 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect with Google" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy sign-in link" })).toBeTruthy();
    // Continuing waits for the mailbox; Back returns to the provider.
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Continue to sending limits" })
        .disabled,
    ).toBe(true);
    expect(await violations()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await title("Where is the mailbox you send from?");
  });

  it("T-093 the provider's return opens the last step: the mailbox the server saved and how its sending ramps up", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes/connect?connected=mbx_01JD0000000000000000000001");
    await title("sam@trybrightside.example is connected");
    expect(screen.getByText(/Mailbox connected/)).toBeTruthy();
    expect(
      await screen.findByText(
        `A new mailbox warms up: it sends ${String(RAMP_START_PER_DAY)} emails on its first day and ${String(RAMP_STEP_PER_DAY)} more each day after, up to ${String(DAILY_CAP_WARMED)} a day. Slow growth keeps its domain out of spam folders.`,
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Use it in a campaign" }).getAttribute("href")).toBe(
      "/campaigns/new",
    );
    const steps = screen.getByRole("navigation", { name: "Steps" });
    expect(within(steps).getByRole("button", { name: "Provider, done" })).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Connect another" }));
    await title("Where is the mailbox you send from?");
    expect(currentPath()).toBe("/mailboxes/connect");
  });

  it("CR-156 the sending limits are the workspace's own rules, not the defaults", async () => {
    const value = {
      dailyCap: 12,
      rampStartPerDay: 3,
      rampStepPerDay: 1,
      spacingMinSeconds: 240,
      spacingMaxSeconds: 540,
      bouncePauseRate: 0.03,
      bouncePauseMin: 3,
      firstEmailMaxWords: 120,
      firstEmailMaxLinks: 0,
    };
    installNetwork(
      routes({
        [`GET ${API}/v1/settings/sending`]: () =>
          json(200, {
            setting: { section: "sending", value, version: 1, updatedAt: null, updatedBy: null },
          }),
      }),
    );
    renderAppAt("/mailboxes/connect?connected=mbx_01JD0000000000000000000001");
    expect(
      await screen.findByText(
        /sends 3 emails on its first day and 1 more each day after, up to 12 a day/,
      ),
    ).toBeTruthy();
  });

  it("AC-F018-1 T-093 a copied sign-in link waits, and the page moves on once the new mailbox is listed", async () => {
    const network = installNetwork(routes());
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderAppAt("/mailboxes/connect?provider=google");
    await title("Sign in to the mailbox you send from");
    await userEvent.click(screen.getByRole("button", { name: "Copy sign-in link" }));
    await screen.findByRole("textbox", { name: "Sign-in link" });
    expect(screen.getByText(/Waiting for Google/)).toBeTruthy();
    expect(opened).toEqual([]);

    // The mailbox owner signs in elsewhere; the server now lists the new mailbox.
    network.routes[LIST] = () =>
      json(200, {
        items: [mailbox(), mailbox({ id: NEW_ID, address: "ops@trybrightside.example" })],
      });
    await userEvent.click(screen.getByRole("button", { name: "Check now" }));
    await title("ops@trybrightside.example is connected");
    expect(currentPath()).toBe(`/mailboxes/connect?provider=google&connected=${NEW_ID}`);
  });

  it("T-093 Other ways switches provider, and the guide says SMTP passwords are typed here only", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes/connect?provider=google");
    await title("Sign in to the mailbox you send from");
    const help = screen.getByRole("complementary", { name: "Help" });
    expect(within(help).getByText(/SMTP passwords are only typed here/)).toBeTruthy();
    expect(within(help).getByText(/start connecting my Google mailbox/)).toBeTruthy();
    await userEvent.click(
      within(help).getByRole("link", { name: "Any mailbox with SMTP and IMAP" }),
    );
    await title("Enter the server details");
    expect(screen.getByRole("form", { name: "Connect with SMTP and IMAP" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("T-093 below 834 px the steps are a progress bar and the footer holds Back and the primary action", async () => {
    useWidth(375);
    installNetwork(routes());
    renderAppAt("/mailboxes/connect?provider=smtp");
    await title("Enter the server details");
    expect(screen.getByText("Step 2 of 3 · Server details")).toBeTruthy();
    expect(
      screen.getByRole("progressbar", { name: "Wizard progress" }).getAttribute("aria-valuenow"),
    ).toBe("2");
    const footer = screen.getByRole("button", { name: "Test and connect" }).closest("footer");
    expect(footer).toBeTruthy();
    expect(within(footer as HTMLElement).getByRole("button", { name: "Back" })).toBeTruthy();
  });
});
