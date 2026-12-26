// T-090: the redesigned shell (CR-114) in jsdom: the desktop navigation with
// Connect an agent and Pause all sending, the phone's top bar, bottom tabs
// and menu sheet, the tablet's rail, Pause all sending against a scripted
// network, and the page header and page-with-help pieces. Widths are stood in
// through matchMedia; the real layouts run in Chromium in e2e/shell.e2e.ts.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageHeader } from "../src/components/layout/page-header.tsx";
import { PageWithHelp } from "../src/components/layout/page-with-help.tsx";
import { PHONE_QUERY, TABLET_QUERY } from "../src/components/layout/viewport.ts";
import { apiError, installNetwork, readyRoutes } from "./fixtures/fake-api.ts";
import { pauseRoutes, SAVE_PAUSE } from "./fixtures/pause.ts";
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
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("the shell on a desktop", () => {
  it("T-090 keeps the 232 px navigation, with Connect an agent and Pause all sending at its foot", async () => {
    installNetwork(readyRoutes());
    const { container } = renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    expect(container.querySelector(".ce-app")?.getAttribute("data-shape")).toBe("desktop");
    // CR-205: they scroll with the sections, so only Pause all sending and the account stay put.
    const links = ["Connect an agent", "Settings and billing"].map((name) =>
      screen.getByRole("link", { name }),
    );
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/settings/connect-agent",
      "/settings",
    ]);
    const foot = container.querySelector(".ce-app-nav__foot");
    for (const link of links) expect(foot?.contains(link)).toBe(false);
    expect(foot?.contains(screen.getByRole("button", { name: "Pause all sending" }))).toBe(true);
    expect(screen.getByRole("button", { name: "Pause all sending" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    // CR-205: search leads the navigation, so no empty bar stands over the page.
    expect(container.querySelector(".ce-app-nav__top .ce-app-nav__search")).toBeTruthy();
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
    renderAppAt("/settings/contact-finding");
    await screen.findByRole("heading", { level: 1, name: "Contact finding" });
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
    expect(within(nav).getAllByRole("link")).toHaveLength(15);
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
    // CR-123 UI-23: More in the tab bar is the one way to the menu while it shows.
    expect(within(banner).queryByRole("button", { name: "Menu" })).toBeNull();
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

  it("T-090 More opens the menu sheet with Pause all sending first, then every section", async () => {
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
    ).toEqual([
      "Home",
      "Inbox",
      "Review",
      "Tasks",
      "Campaigns",
      "Schedule",
      "Results",
      "Companies",
      "People",
      "Personas",
      "Offers",
      "Sequences",
      "Mailboxes",
      "Sending domains",
      "Do not contact",
    ]);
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
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    sheet = await screen.findByRole("dialog", { name: "Menu" });
    expect(within(sheet).getByRole("button", { name: "Pause all sending" })).toBeTruthy();
  });
});

describe("Pause all sending", () => {
  it("T-090 CR-123 FLOW-3 after a confirmation, pauses the workspace's sending on the server, then offers to resume", async () => {
    const network = installNetwork(pauseRoutes());
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    await userEvent.click(await screen.findByRole("button", { name: "Pause all sending" }));
    const dialog = await screen.findByRole("dialog", { name: "Pause all sending?" });
    expect(network.sent(SAVE_PAUSE)).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Pause all" }));
    await screen.findByText("Sending is paused. Replies you approve still go.");
    expect(network.sent(SAVE_PAUSE).map((each) => each.body)).toEqual([
      { value: { paused: true }, version: 0 },
    ]);
    await userEvent.click(await screen.findByRole("button", { name: "Resume sending" }));
    const resume = await screen.findByRole("dialog", { name: "Resume sending?" });
    await userEvent.click(within(resume).getByRole("button", { name: "Resume" }));
    await screen.findByText("Sending resumed.");
    expect(network.sent(SAVE_PAUSE).at(-1)?.body).toEqual({ value: { paused: false }, version: 1 });
  });

  it("T-090 Cancel changes nothing", async () => {
    const network = installNetwork(pauseRoutes());
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    await userEvent.click(await screen.findByRole("button", { name: "Pause all sending" }));
    const dialog = await screen.findByRole("dialog", { name: "Pause all sending?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(network.sent(SAVE_PAUSE)).toHaveLength(0);
  });

  it("CL-UI-03 T-090 a refusal says what happened and what to do", async () => {
    installNetwork({
      ...pauseRoutes(),
      [SAVE_PAUSE]: () =>
        apiError(403, "auth.forbidden", {}, "You do not have permission to do this."),
    });
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    await userEvent.click(await screen.findByRole("button", { name: "Pause all sending" }));
    const dialog = await screen.findByRole("dialog", { name: "Pause all sending?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Pause all" }));
    await screen.findByText("Sending was not changed. Only an Owner or Admin can do that.");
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
    // CR-205: the line why scrolls away, and the bar with the title and the actions stays.
    expect(within(header).queryByText("Who you write to, and when.")).toBeNull();
    expect(screen.getByText("Who you write to, and when.")).toBeTruthy();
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
