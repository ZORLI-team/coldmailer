// T-090: the redesigned shell (CR-114) in jsdom: the desktop navigation with
// Connect an agent and Pause all sending, the phone's top bar, bottom tabs
// and menu sheet, the tablet's rail, Pause all sending against a scripted
// network, and the page header and page-with-help pieces. Widths are stood in
// through matchMedia; the real layouts run in Chromium in e2e/shell.e2e.ts.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isFocusScreen } from "../src/components/layout/focus-screen.ts";
import { PageHeader } from "../src/components/layout/page-header.tsx";
import { PageWithHelp } from "../src/components/layout/page-with-help.tsx";
import { PHONE_QUERY, TABLET_QUERY } from "../src/components/layout/viewport.ts";
import { campaignSummary, CAMPAIGNS } from "./fixtures/campaigns.ts";
import { API, apiError, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

const standIn = window.matchMedia.bind(window);

/** Stands in a window `width` px wide for the shell's media queries. */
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

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

const SECOND_ID = "cmp_01JD0000000000000000000002";
const DRAFT_ID = "cmp_01JD0000000000000000000003";
const PAUSE_FIRST = `POST ${API}/v1/campaigns/cmp_01JD0000000000000000000001/pause`;
const PAUSE_SECOND = `POST ${API}/v1/campaigns/${SECOND_ID}/pause`;

/** Two pages of campaigns: two running, one draft. */
function campaignPages() {
  return {
    ...readyRoutes(),
    [CAMPAIGNS]: () =>
      json(200, {
        items: [campaignSummary(), campaignSummary({ id: DRAFT_ID, status: "draft" })],
        next: DRAFT_ID,
      }),
    [`${CAMPAIGNS}?before=${DRAFT_ID}`]: () =>
      json(200, { items: [campaignSummary({ id: SECOND_ID, name: "Bookkeepers" })], next: null }),
    [PAUSE_FIRST]: () => json(200, campaignSummary({ status: "paused" })),
    [PAUSE_SECOND]: () => json(200, campaignSummary({ id: SECOND_ID, status: "paused" })),
  };
}

describe("the shell on a desktop", () => {
  it("T-090 keeps the 232 px navigation, with Connect an agent and Pause all sending at its foot", async () => {
    installNetwork(readyRoutes());
    const { container } = renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    expect(container.querySelector(".ce-app")?.getAttribute("data-shape")).toBe("desktop");
    const account = screen.getByRole("navigation", { name: "Settings and account" });
    expect(
      within(account)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Connect an agent", "/settings/connect-agent"],
      ["Settings and billing", "/settings"],
    ]);
    expect(screen.getByRole("button", { name: "Pause all sending" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    expect(within(screen.getByRole("banner")).getByRole("button", { name: /Search/ })).toBeTruthy();
  });

  it("T-090 T-095 Connect an agent is the current page on its own screen, not Settings", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/settings/connect-agent");
    await screen.findByRole("heading", { level: 1, name: "Connect an agent" });
    expect(
      screen.getByRole("link", { name: "Connect an agent" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(
      screen.getByRole("link", { name: "Settings and billing" }).getAttribute("aria-current"),
    ).toBeNull();
  });
  it("T-090 Settings stays the current page on its other screens", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/settings/discovery");
    await screen.findByRole("heading", { level: 1, name: "Discovery" });
    expect(
      screen.getByRole("link", { name: "Settings and billing" }).getAttribute("aria-current"),
    ).toBe("page");
  });
});

describe("the shell on a tablet", () => {
  it("T-090 draws the same navigation as an icon rail, every item still named", async () => {
    useWidth(1000);
    installNetwork(readyRoutes());
    const { container } = renderAppAt("/review");
    await screen.findByRole("heading", { level: 1, name: "Review" });
    expect(container.querySelector(".ce-app")?.getAttribute("data-shape")).toBe("tablet");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link")).toHaveLength(8);
    expect(within(nav).getByRole("link", { name: "Review" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByRole("button", { name: "Pause all sending" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });
});

describe("the shell on a phone", () => {
  it("T-090 has a top bar and five bottom tabs instead of the side navigation", async () => {
    useWidth(375);
    installNetwork(readyRoutes());
    const { container } = renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    expect(container.querySelector(".ce-app")?.getAttribute("data-shape")).toBe("phone");
    expect(container.querySelector(".ce-app__side")).toBeNull();
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("button", { name: /Switch workspace/ })).toBeTruthy();
    expect(within(banner).getByRole("button", { name: "Search" })).toBeTruthy();
    expect(within(banner).getByRole("button", { name: "Menu" })).toBeTruthy();
    const tabs = screen.getByRole("navigation", { name: "Main" });
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      // Home takes the first tab in T-092 (CR-114); Results is in the menu sheet.
      ["Home", "/"],
      ["Inbox", "/inbox"],
      ["Review", "/review"],
      ["Campaigns", "/campaigns"],
    ]);
    expect(within(tabs).getByRole("link", { name: "Inbox" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(within(tabs).getByRole("button", { name: "More" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pause all sending" })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("CR-118 an open inbox thread hides the tabs so its approve bar has the bottom; the menu stays", async () => {
    useWidth(375);
    installNetwork(readyRoutes());
    const { container } = renderAppAt("/inbox?thread=thr_01JD0000000000000000000001");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(container.querySelector(".ce-app")?.hasAttribute("data-tabs")).toBe(false);
    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Menu" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("CR-118 only an open thread is a focus screen", () => {
    expect(isFocusScreen({ pathname: "/inbox", search: { thread: "thr_1" } })).toBe(true);
    expect(isFocusScreen({ pathname: "/inbox", search: {} })).toBe(false);
    expect(isFocusScreen({ pathname: "/inbox", search: { thread: "" } })).toBe(false);
    expect(isFocusScreen({ pathname: "/review", search: { thread: "thr_1" } })).toBe(false);
  });

  it("T-090 More and Menu open one menu sheet with Pause all sending first, then every section", async () => {
    useWidth(375);
    installNetwork(readyRoutes());
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    let sheet = await screen.findByRole("dialog", { name: "Menu" });
    const first = sheet.querySelector(".ce-drawer__body :is(a, button)");
    expect(first?.textContent).toBe("Pause all sending");
    const sections = within(sheet).getByRole("navigation", { name: "Main" });
    expect(
      within(sections)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual("Home Inbox Review Companies Campaigns Personas Mailboxes Results".split(" "));
    expect(within(sheet).getByRole("link", { name: "Connect an agent" })).toBeTruthy();
    expect(within(sheet).getByRole("link", { name: "Settings and billing" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: /founder@example.com/ })).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(within(sections).getByRole("link", { name: "Companies" }));
    await screen.findByRole("heading", { level: 1, name: "Companies" });
    expect(currentPath()).toBe("/companies");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
    });
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    sheet = await screen.findByRole("dialog", { name: "Menu" });
    expect(within(sheet).getByRole("button", { name: "Pause all sending" })).toBeTruthy();
  });
});

describe("Pause all sending", () => {
  it("T-090 after a confirmation, pauses every running campaign on every page, and no draft", async () => {
    const network = installNetwork(campaignPages());
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    await userEvent.click(screen.getByRole("button", { name: "Pause all sending" }));
    const dialog = await screen.findByRole("dialog", { name: "Pause all sending?" });
    expect(network.sent(PAUSE_FIRST)).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Pause all" }));
    await screen.findByText("Paused 2 running campaigns.");
    expect(network.sent(PAUSE_FIRST)).toHaveLength(1);
    expect(network.sent(PAUSE_SECOND)).toHaveLength(1);
    expect(network.sent(`POST ${API}/v1/campaigns/${DRAFT_ID}/pause`)).toHaveLength(0);
    expect(screen.queryByRole("dialog", { name: "Pause all sending?" })).toBeNull();
  });

  it("T-090 Cancel changes nothing; with nothing running it says so", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [CAMPAIGNS]: () => json(200, { items: [], next: null }),
    });
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    await userEvent.click(screen.getByRole("button", { name: "Pause all sending" }));
    let dialog = await screen.findByRole("dialog", { name: "Pause all sending?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(network.sent(CAMPAIGNS)).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Pause all sending" }));
    dialog = await screen.findByRole("dialog", { name: "Pause all sending?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Pause all" }));
    await screen.findByText("Nothing was sending, so nothing changed.");
  });

  it("CL-UI-03 T-090 a refusal says what happened and what to do", async () => {
    installNetwork({
      ...campaignPages(),
      [PAUSE_FIRST]: () =>
        apiError(403, "auth.forbidden", {}, "You do not have permission to do this."),
    });
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    await userEvent.click(screen.getByRole("button", { name: "Pause all sending" }));
    const dialog = await screen.findByRole("dialog", { name: "Pause all sending?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Pause all" }));
    await screen.findByText(
      "Some campaigns could not be paused: You do not have permission to do this. Try again, or pause them from Campaigns.",
    );
  });
});

describe("layout pieces", () => {
  it("T-090 the page header shows the title, one line why and the actions", () => {
    render(
      <PageHeader
        title="Campaigns"
        text="Who you write to, and when."
        actions={<a href="/x">New</a>}
      />,
    );
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("heading", { level: 1, name: "Campaigns" })).toBeTruthy();
    expect(within(header).getByText("Who you write to, and when.")).toBeTruthy();
    expect(within(header).getByRole("link", { name: "New" })).toBeTruthy();
  });

  it("T-090 on a desktop, help is a side column a person can hide, remembered", async () => {
    const { unmount } = render(
      <PageWithHelp id="test" help={<p>What this page is for</p>}>
        <p>The task</p>
      </PageWithHelp>,
    );
    const help = screen.getByRole("complementary", { name: "Help" });
    expect(within(help).getByText("What this page is for")).toBeTruthy();
    await userEvent.click(within(help).getByRole("button", { name: "Hide help" }));
    expect(screen.queryByText("What this page is for")).toBeNull();
    unmount();
    render(
      <PageWithHelp id="test" help={<p>What this page is for</p>}>
        <p>The task</p>
      </PageWithHelp>,
    );
    expect(screen.queryByText("What this page is for")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show help" }));
    expect(screen.getByText("What this page is for")).toBeTruthy();
  });

  it("T-090 below 1200 px, help is one Help row that opens a sheet", async () => {
    useWidth(900);
    render(
      <PageWithHelp id="test" help={<p>What this page is for</p>}>
        <p>The task</p>
      </PageWithHelp>,
    );
    expect(screen.getByText("The task")).toBeTruthy();
    expect(screen.queryByText("What this page is for")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Help" }));
    const sheet = await screen.findByRole("dialog", { name: "Help" });
    expect(within(sheet).getByText("What this page is for")).toBeTruthy();
  });
});
