// T-040: the Mailboxes screen (F-018, F-021, F-022 screens: Mailboxes and
// domains) in jsdom: each mailbox's sends today against its cap and its
// warm-up (AC-F021-2), a bounce pause with Resume (AC-F021-3), a signed-out
// mailbox with Reconnect (AC-F018-1), a member's private mailbox known as
// metadata only (AC-F013-1), the sending domains' checks and the main domain
// (AC-F022-1 to AC-F022-3), and empty and error states (CL-UI-04).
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
import { mailbox, sending } from "./fixtures/mailbox-health.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { FAILING } from "./fixtures/sending-domains.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const HEALTH = `GET ${API}/v1/mailboxes/health`;
const DOMAINS = `GET ${API}/v1/domains`;
const ACCESS = `GET ${API}/v1/auth/access`;
const PAUSED_ID = "mbx_01JD0000000000000000000003";
const RESUME = `POST ${API}/v1/mailboxes/${PAUSED_ID}/resume`;

const SIGNED_OUT = mailbox({
  id: "mbx_01JD0000000000000000000002",
  address: "alex@trybrightside.example",
  status: "reconnect_needed",
  sending: sending({ slotsToday: 0 }),
});
const PAUSED = mailbox({
  id: PAUSED_ID,
  address: "hello@getbrightside.example",
  provider: "smtp",
  sending: sending({
    paused: true,
    pauseReason: "bounce_rate",
    pausedAt: 1,
    slotsToday: 6,
    dailyCap: 9,
    warming: true,
    bounces: { sent: 25, bounced: 2, rate: 0.08 },
  }),
});
const PRIVATE = mailbox({
  id: "mbx_01JD0000000000000000000004",
  address: "ravi@trybrightside.example",
  visibility: "personal",
  mine: false,
  access: "metadata",
  sending: sending({ paused: true }),
});

function domains(overrides: Record<string, unknown> = {}) {
  return {
    items: [{ ...FAILING, mailboxes: { addresses: ["sam@trybrightside.example"], max: 3 } }],
    suggestions: [],
    mainDomain: "brightside.com",
    cloudflare: { connected: false, masked: null },
    ...overrides,
  };
}

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [HEALTH]: () => json(200, { items: [mailbox(), SIGNED_OUT, PAUSED, PRIVATE] }),
    [DOMAINS]: () => json(200, domains()),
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

async function table() {
  return screen.findByRole("table", { name: "Mailboxes, their sends today and their health" });
}

describe("the Mailboxes screen", () => {
  it("AC-F021-2 shows each mailbox's sends today against its cap, its warm-up and bounces", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes");
    await screen.findByRole("heading", { level: 1, name: "Mailboxes and domains" });
    const rows = within(await table());
    const healthy = rows.getByRole("row", { name: /sam@trybrightside\.example/ });
    expect(within(healthy).getByText("18 of 30")).toBeTruthy();
    expect(within(healthy).getByText("Complete")).toBeTruthy();
    expect(within(healthy).getByText("0.4%")).toBeTruthy();
    expect(within(healthy).getByText("Healthy")).toBeTruthy();
    expect(within(healthy).getByText("Google, shared")).toBeTruthy();
    expect(
      within(healthy).getByRole("meter", { name: "Sent today from sam@trybrightside.example" }),
    ).toBeTruthy();
    const warming = rows.getByRole("row", { name: /hello@getbrightside\.example/ });
    expect(within(warming).getByText("6 of 9")).toBeTruthy();
    expect(within(warming).getByText("9 a day, adds 2 a day")).toBeTruthy();
    expect(within(warming).getByText("2 of 25 sends")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Connect a mailbox" }).getAttribute("href")).toBe(
      "/mailboxes/connect",
    );
    expect(await violations()).toEqual([]);
  });

  it("CR-139 a mailbox whose domain is not passing says its sends are paused", async () => {
    const onFailing = mailbox({ sending: sending({ domain: "failing" }) });
    installNetwork(routes({ [HEALTH]: () => json(200, { items: [onFailing] }) }));
    renderAppAt("/mailboxes");
    const row = within(await table()).getByRole("row", { name: /sam@trybrightside\.example/ });
    expect(within(row).getByText("Paused until its domain passes")).toBeTruthy();
    expect(within(row).queryByText("Healthy")).toBeNull();
  });

  it("CR-139 a mailbox whose replies keep failing to be read says since when", async () => {
    const failing = mailbox({
      reading: {
        lastReadAt: Date.UTC(2026, 10, 5, 9, 0),
        failingSince: Date.UTC(2026, 10, 5, 9, 5),
        errorCode: "mail.unavailable",
      },
    });
    installNetwork(routes({ [HEALTH]: () => json(200, { items: [failing] }) }));
    renderAppAt("/mailboxes");
    const banner = (
      await screen.findByText("Replies to sam@trybrightside.example are not being read.")
    ).closest("[role='status']");
    expect(banner?.textContent).toContain("(mail.unavailable)");
    expect(banner?.textContent).toContain("reconnect the mailbox");
  });

  it("AC-F021-3 says a mailbox is paused for bounces and resumes it", async () => {
    const network = installNetwork(
      routes({ [RESUME]: () => json(200, { mailbox: { ...PAUSED, sending: sending() } }) }),
    );
    renderAppAt("/mailboxes");
    const banner = await screen.findByText("hello@getbrightside.example is paused for bounces.");
    const status = banner.closest("[role='status']");
    expect(status?.textContent).toContain("2 of its last 25 sends bounced (8%, above 3%)");
    const row = within(await table()).getByRole("row", { name: /hello@getbrightside\.example/ });
    expect(within(row).getByText("Paused for bounces")).toBeTruthy();
    await userEvent.click(
      within(row).getByRole("button", { name: "Resume sending from hello@getbrightside.example" }),
    );
    await waitFor(() => {
      expect(network.sent(RESUME)).toHaveLength(1);
    });
    expect(
      await screen.findByText(
        "Sending resumed from hello@getbrightside.example. Bounces, refusals and spam reports are counted afresh.",
      ),
    ).toBeTruthy();
  });

  it.each([
    ["refusal_rate", { refused: 6 }, "Paused for refusals", "refused 6 of its last 240 sends"],
    [
      "complaint_rate",
      { complaints: 2 },
      "Paused for spam reports",
      "2 of its last 240 sends were reported as spam",
    ],
  ])("CR-169 a mailbox paused by %s says why", async (pauseReason, counts, status, text) => {
    const paused = mailbox({ sending: sending({ paused: true, pauseReason, ...counts }) });
    installNetwork(routes({ [HEALTH]: () => json(200, { items: [paused] }) }));
    renderAppAt("/mailboxes");
    expect(await screen.findByText(status)).toBeTruthy();
    expect(document.body.textContent).toContain(text);
  });

  it("CR-139 only the one who connected a paused mailbox, or an Owner or Admin, may resume it", async () => {
    const teammates = { ...PAUSED, mine: false };
    installNetwork(
      routes({
        [HEALTH]: () => json(200, { items: [teammates] }),
        [ACCESS]: () => json(200, { access: { role: "member", isOwner: false, permissions: [] } }),
      }),
    );
    const first = renderAppAt("/mailboxes");
    const row = within(await table()).getByRole("row", { name: /hello@getbrightside\.example/ });
    expect(within(row).getByText("Paused for bounces")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Resume/ })).toBeNull();
    first.unmount();
    installNetwork(
      routes({
        [HEALTH]: () => json(200, { items: [teammates] }),
        [ACCESS]: () =>
          json(200, {
            access: { role: "admin", isOwner: false, permissions: ["ownership.manage"] },
          }),
      }),
    );
    renderAppAt("/mailboxes");
    expect(
      await screen.findByRole("button", {
        name: "Resume sending from hello@getbrightside.example",
      }),
    ).toBeTruthy();
  });

  it("AC-F018-1 a signed-out mailbox says its sends are paused and offers Reconnect", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes");
    const banner = (await screen.findByText("alex@trybrightside.example was signed out.")).closest(
      "[role='status']",
    );
    expect(banner?.textContent).toContain("Its sends are paused and nothing was lost.");
    await userEvent.click(within(banner as HTMLElement).getByRole("link", { name: "Reconnect" }));
    await waitFor(() => {
      expect(currentPath()).toBe("/mailboxes/connect?provider=google");
    });
  });

  it("AC-F013-1 a member's private mailbox shows its health only, with nothing to act on", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes");
    const row = within(await table()).getByRole("row", { name: /ravi@trybrightside\.example/ });
    expect(within(row).getByText("Google, a member's private mailbox")).toBeTruthy();
    expect(within(row).queryByRole("button")).toBeNull();
    expect(screen.queryByText("ravi@trybrightside.example is paused for bounces.")).toBeNull();
  });

  it("AC-F022-1 AC-F022-3 shows the domains' checks, which one cannot send, and the main domain kept out", async () => {
    installNetwork(routes());
    renderAppAt("/mailboxes");
    const domainsTable = await screen.findByRole("table", {
      name: "Sending domains and their DNS checks",
    });
    const row = within(domainsTable).getByRole("row", { name: /trybrightside\.example/ });
    expect(within(row).getByText("Missing")).toBeTruthy();
    expect(within(row).getByText("Sends paused until its checks pass")).toBeTruthy();
    expect(
      screen.getByText(
        "Your main domain, brightside.com, is blocked for cold campaigns so your everyday email stays safe.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Fix records or add a domain" }).getAttribute("href"),
    ).toBe("/mailboxes/domains");
  });

  it("CL-UI-04 shows the empty states, and a problem the API reports", async () => {
    const network = installNetwork(
      routes({
        [HEALTH]: () => json(200, { items: [] }),
        [DOMAINS]: () => json(200, domains({ items: [], mainDomain: null })),
      }),
    );
    renderAppAt("/mailboxes");
    expect(await screen.findByRole("heading", { name: "No mailboxes yet" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "No sending domains yet" })).toBeTruthy();
    // CR-118: both lead somewhere.
    expect(screen.getByRole("link", { name: "Add a sending domain" }).getAttribute("href")).toBe(
      "/mailboxes/domains",
    );
    expect(
      screen
        .getByRole("link", { name: /Name your main domain on the sending domains screen/ })
        .getAttribute("href"),
    ).toBe("/mailboxes/domains#main-domain");
    expect(await violations()).toEqual([]);

    network.routes[HEALTH] = () =>
      apiError(503, "dependency.unavailable", {}, "BuildBase did not answer.");
    renderAppAt("/mailboxes");
    expect(
      (
        await screen.findAllByText(
          "A service the app relies on is not answering. Try again in a few minutes.",
        )
      ).length,
    ).toBeGreaterThan(0);
  });
});
