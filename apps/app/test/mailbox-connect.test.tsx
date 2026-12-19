// T-023: the Connect a mailbox screen (F-018 screens) in jsdom: loading,
// error and listed states; connecting through Google with the app picked by
// name and the visibility chosen; SMTP and IMAP with the ports the API
// accepts and its refusal shown; the outcome the OAuth callback reports; and
// removing a mailbox after saying yes. Since T-093 the screen is a wizard
// (provider, sign-in or the SMTP and IMAP form, sending limits): the tests
// walk its steps.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  type Routes,
} from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);
const opened = vi.hoisted(() => [] as string[]);
vi.mock("../src/routes/mailboxes/connect/components/open-sign-in.ts", () => ({
  openSignIn: (url: string) => opened.push(url),
}));

beforeEach(() => {
  resetSdk();
  opened.length = 0;
});

const LIST = `GET ${API}/v1/mailboxes`;
const OPTIONS = `GET ${API}/v1/mailboxes/connect-options`;
const START = `POST ${API}/v1/mailboxes/oauth/start`;
const SMTP = `POST ${API}/v1/mailboxes/smtp`;

const OPTIONS_BODY = {
  apps: [
    {
      id: "app_01JD0000000000000000000001",
      name: "Brightside Google",
      provider: "google",
      scope: "workspace",
    },
    {
      id: "app_01JD0000000000000000000002",
      name: "Client X Google",
      provider: "google",
      scope: "instance",
    },
  ],
  available: { google: true, smtp: true },
  smtpPorts: [465, 587],
  imapPorts: [993],
};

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

const MAILBOXES = [
  mailbox(),
  mailbox({
    id: "mbx_01JD0000000000000000000002",
    address: "ada@trybrightside.example",
    provider: "smtp",
    providerAppId: null,
    mine: false,
    status: "reconnect_needed",
  }),
];

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [LIST]: () => json(200, { items: MAILBOXES }),
    [OPTIONS]: () => json(200, OPTIONS_BODY),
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

const PROVIDER_TITLE = "Where is the mailbox you send from?";
const SIGN_IN_TITLE = "Sign in to the mailbox you send from";

/** Picks the provider on the wizard's first step and continues to its sign-in. */
async function pickProvider(name: RegExp): Promise<void> {
  await screen.findByRole("heading", { level: 1, name: PROVIDER_TITLE });
  await userEvent.click(screen.getByRole("radio", { name }));
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
}

describe("the connect a mailbox screen", () => {
  it("AC-F017-3 AC-F018-1 connects through the Google app picked by name, as a shared mailbox", async () => {
    const network = installNetwork(
      routes({
        [START]: () =>
          json(200, { authorizationUrl: "https://accounts.example.test/authorize?state=s" }),
      }),
    );
    renderAppAt("/mailboxes/connect");
    await screen.findByRole("heading", { level: 1, name: PROVIDER_TITLE });
    const list = await screen.findByRole("region", { name: "Connected mailboxes" });
    expect(within(list).getByText("sam@trybrightside.example")).toBeTruthy();
    expect(within(list).getByText("Reconnect needed")).toBeTruthy();
    expect(within(list).getByText("SMTP and IMAP, shared, connected by a teammate")).toBeTruthy();
    expect(
      within(list).queryByRole("button", { name: "Remove ada@trybrightside.example" }),
    ).toBeNull();
    expect(await violations()).toEqual([]);
    // CR-146: Google and SMTP with IMAP are the only ways to connect.
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.queryByText(/Microsoft/)).toBeNull();

    await pickProvider(/^Google Workspace or Gmail/);
    await screen.findByRole("heading", { level: 1, name: SIGN_IN_TITLE });
    await userEvent.click(screen.getByRole("radio", { name: "Everyone in this workspace" }));
    await userEvent.click(screen.getByRole("radio", { name: "Client X Google (every workspace)" }));
    await userEvent.click(screen.getByRole("button", { name: "Connect with Google" }));
    await waitFor(() => {
      expect(opened).toEqual(["https://accounts.example.test/authorize?state=s"]);
    });
    expect(network.sent(START)[0]?.body).toEqual({
      providerAppId: "app_01JD0000000000000000000002",
      visibility: "shared",
    });
  });

  it("AC-F017-3 without a Google app, Google cannot be picked and the way to add one is shown", async () => {
    installNetwork(
      routes({
        [OPTIONS]: () => json(200, { ...OPTIONS_BODY, apps: [] }),
        [LIST]: () =>
          json(200, { items: [mailbox({ provider: "microsoft", status: "degraded" })] }),
      }),
    );
    renderAppAt("/mailboxes/connect");
    await screen.findByText(/No Google app is set up yet/);
    expect(screen.getByRole("link", { name: "Open provider apps" })).toBeTruthy();
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: /^Google Workspace or Gmail/ }).disabled,
    ).toBe(true);
    // CR-146: a mailbox connected while Microsoft was supported can still be removed.
    expect(await screen.findByText(/^Microsoft, no longer supported/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove sam@trybrightside.example" })).toBeTruthy();
  });

  it("AC-F018-1 gives a one-time sign-in link to open in another browser, without leaving the page", async () => {
    const network = installNetwork(
      routes({
        [START]: () =>
          json(200, { authorizationUrl: "https://accounts.example.test/authorize?state=t" }),
      }),
    );
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderAppAt("/mailboxes/connect");
    await pickProvider(/^Google Workspace or Gmail/);
    await userEvent.click(await screen.findByRole("button", { name: "Copy sign-in link" }));
    const field = await screen.findByRole<HTMLInputElement>("textbox", { name: "Sign-in link" });
    expect(field.value).toBe("https://accounts.example.test/authorize?state=t");
    expect(writeText).toHaveBeenCalledWith("https://accounts.example.test/authorize?state=t");
    expect(opened).toEqual([]);
    expect(network.sent(START)).toHaveLength(1);
    expect(screen.getByText(/It works once, for 10 minutes/)).toBeTruthy();
  });

  it("AC-F018-3 connects with SMTP and IMAP on an accepted port, and shows what the API refused", async () => {
    const network = installNetwork(
      routes({
        [SMTP]: () =>
          apiError(
            422,
            "mailbox.credentials_refused",
            { server: "imap" },
            "Server words the app does not show.",
          ),
      }),
    );
    renderAppAt("/mailboxes/connect");
    await pickProvider(/^Any mailbox with SMTP and IMAP/);
    const form = await screen.findByRole("form", { name: "Connect with SMTP and IMAP" });
    await userEvent.type(within(form).getByLabelText("Email address"), "sam@trybrightside.example");
    await userEvent.type(within(form).getByLabelText("App password"), "fake-app-password");
    await userEvent.type(within(form).getByLabelText("SMTP server"), "smtp.fastmail.com");
    await userEvent.click(within(form).getByRole("radio", { name: "587 (STARTTLS)" }));
    await userEvent.type(within(form).getByLabelText("IMAP server"), "imap.fastmail.com");
    expect(within(form).getByText(/Port 25 and other ports are not supported/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Test and connect" }));
    expect(await within(form).findByRole("alert")).toBeTruthy();
    expect(
      within(form).getByText(/The mail server refused this address and password/),
    ).toBeTruthy();
    expect(network.sent(SMTP)[0]?.body).toEqual({
      address: "sam@trybrightside.example",
      password: "fake-app-password",
      smtp: { host: "smtp.fastmail.com", port: 587 },
      imap: { host: "imap.fastmail.com", port: 993 },
      visibility: "personal",
    });

    network.routes[SMTP] = () => json(201, { mailbox: MAILBOXES[0], reconnected: false });
    await userEvent.click(screen.getByRole("button", { name: "Test and connect" }));
    await waitFor(() => {
      expect(screen.queryByRole("form", { name: "Connect with SMTP and IMAP" })).toBeNull();
    });
    await screen.findByRole("heading", {
      level: 1,
      name: "sam@trybrightside.example is connected",
    });
  });

  it("AC-F018-2 shows the outcome the provider's return reports", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes/connect?problem=mailbox.address_taken");
    expect(await screen.findByText(/already connected in another workspace/)).toBeTruthy();
    installNetwork(routes());
    renderAppAt("/mailboxes/connect?connected=mbx_01JD0000000000000000000001");
    expect(await screen.findByText(/Mailbox connected/)).toBeTruthy();
    installNetwork(routes());
    renderAppAt("/mailboxes/connect?connected=mbx_01JD0000000000000000000001&reconnected=1");
    expect(await screen.findByText(/Mailbox reconnected/)).toBeTruthy();
  });

  it("AC-F018-4 removes your own mailbox after you confirm what removal does", async () => {
    const id = "mbx_01JD0000000000000000000001";
    const network = installNetwork(
      routes({
        [`DELETE ${API}/v1/mailboxes/${id}`]: () =>
          json(200, { removed: { id, revokedAtProvider: true } }),
      }),
    );
    renderAppAt("/mailboxes/connect");
    await userEvent.click(
      await screen.findByRole("button", { name: "Remove sam@trybrightside.example" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Remove sam@trybrightside.example?" });
    expect(within(dialog).getByText(/its sign-in is revoked/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(network.sent(`DELETE ${API}/v1/mailboxes/${id}`)).toHaveLength(1);
    });
    expect(await screen.findByText("sam@trybrightside.example is removed.")).toBeTruthy();
  });

  it("CL-UI-04 shows loading, then the empty list, and a problem when the options fail", async () => {
    const network = installNetwork(
      routes({
        [LIST]: () => json(200, { items: [] }),
        [OPTIONS]: () => apiError(403, "auth.forbidden"),
      }),
    );
    renderAppAt("/mailboxes/connect");
    expect(await screen.findByText(/No mailbox is connected yet/)).toBeTruthy();
    expect(await screen.findByText(/Your role cannot connect or remove mailboxes/)).toBeTruthy();
    network.routes[LIST] = () => apiError(500, "core.unexpected");
    renderAppAt("/mailboxes/connect");
    expect(await screen.findByText(/Your mailboxes could not be loaded/)).toBeTruthy();
  });
});
