// Connect an agent in jsdom: T-088's card (CR-110) became its own screen in
// T-095 (CR-114; boards ConnectAgent and MobileAgent): the MCP address with
// Copy beside it, whether agent sign-in is ready (both from the server),
// each client's steps, and what an agent can do and what stays a person's
// click (it never sends, launches or approves). Fake values only.
import { BRAND } from "@ce/brand";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_QUERY, TABLET_QUERY } from "../src/components/layout/viewport.ts";
import { cursorSettings } from "../src/routes/settings/connect-agent/components/clients.tsx";
import {
  API,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  SESSION,
  type Routes,
} from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { agents } from "./fixtures/tasks.ts";
import { resetSdk, setSdk, WORKSPACES } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

const CONNECTION = `GET ${API}/v1/mcp/connection`;
const AGENTS = `GET ${API}/v1/task-agents`;
const ENDPOINT = `${API}/mcp`;
const LONG_ENDPOINT = "https://zorli-api.a-rather-long-account-name.workers.dev/mcp";
const READY = { endpoint: ENDPOINT, ready: true, problem: null };
const standIn = window.matchMedia.bind(window);

beforeEach(() => {
  resetSdk();
  setSdk({ currentWorkspace: WORKSPACES[0] ?? null });
});

afterEach(() => {
  window.matchMedia = standIn;
});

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

function routes(connection: Routes[string], admin = false): Routes {
  return {
    ...readyRoutes(),
    [`GET ${API}/v1/auth/session`]: () =>
      json(200, { session: { ...SESSION, instanceAdmin: admin } }),
    [CONNECTION]: connection,
    [AGENTS]: () => json(200, agents()),
  };
}

async function openScreen(): Promise<HTMLElement> {
  renderAppAt("/settings/connect-agent");
  await screen.findByRole("heading", { level: 1, name: "Connect an agent" });
  return screen.getByRole("main");
}

async function address(): Promise<HTMLElement> {
  const region = screen.getByRole("region", { name: "Your MCP address" });
  return await within(region).findByRole("group", { name: "MCP address" });
}

function copySpy() {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

async function violations(): Promise<string[]> {
  const found = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return found.violations.map((violation) => violation.id);
}

describe("Connect an agent", () => {
  it("T-088 T-095 shows the MCP address to copy and that agent sign-in is ready", async () => {
    installNetwork(routes(() => json(200, READY)));
    await openScreen();
    const box = await address();
    expect(within(box).getByText(ENDPOINT)).toBeTruthy();
    expect(screen.getByText("Agent sign-in ready")).toBeTruthy();
    const writeText = copySpy();
    await userEvent.click(within(box).getByRole("button", { name: "Copy MCP address" }));
    expect(writeText).toHaveBeenCalledWith(ENDPOINT);
    expect(await violations()).toEqual([]);
  });

  it("T-095 a long address keeps its start and end on screen, is read whole, and is copied whole", async () => {
    installNetwork(routes(() => json(200, { ...READY, endpoint: LONG_ENDPOINT })));
    await openScreen();
    const box = await address();
    // Screen readers get the whole address; the visible halves meet at an ellipsis.
    expect(within(box).getByText(LONG_ENDPOINT).className).toBe("sr-only");
    const head = box.querySelector(".ce-copy__head");
    const tail = box.querySelector(".ce-copy__tail");
    expect(head?.getAttribute("aria-hidden")).toBe("true");
    expect(`${head?.textContent ?? ""}${tail?.textContent ?? ""}`).toBe(LONG_ENDPOINT);
    expect(tail?.textContent).toMatch(/\/mcp$/);
    const writeText = copySpy();
    await userEvent.click(within(box).getByRole("button", { name: "Copy MCP address" }));
    expect(writeText).toHaveBeenCalledWith(LONG_ENDPOINT);
  });

  it("T-095 opens from the navigation at its own screen, for a member who is not an admin", async () => {
    installNetwork(routes(() => json(200, READY)));
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    const nav = screen.getByRole("navigation", { name: "Settings and account" });
    await userEvent.click(within(nav).getByRole("link", { name: "Connect an agent" }));
    await screen.findByRole("heading", { level: 1, name: "Connect an agent" });
    expect(currentPath()).toBe("/settings/connect-agent");
    expect(within(await address()).getByText(ENDPOINT)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to settings" }).getAttribute("href")).toBe(
      "/settings",
    );
  });

  it("T-095 each client has its own steps with the real address: Claude, ChatGPT, Cursor's mcp.json and others", async () => {
    installNetwork(routes(() => json(200, READY)));
    await openScreen();
    await address();
    const clients = screen.getByRole("region", { name: "Pick your agent" });
    const tabs = within(clients).getByRole("tablist", { name: "Agent" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Claude", "ChatGPT", "Cursor", "Other"]);
    let panel = within(clients).getByRole("tabpanel");
    expect(
      within(panel).getByText(/Settings, then Connectors, then Add custom connector/),
    ).toBeTruthy();
    expect(within(panel).getByText(`Name it ${BRAND.name} so you can find it.`)).toBeTruthy();
    expect(within(panel).getByText(/do_tasks tool to work through my open tasks/)).toBeTruthy();
    expect(
      within(panel)
        .getByRole("link", { name: "Open Claude connectors (opens in a new tab)" })
        .getAttribute("href"),
    ).toBe("https://claude.ai/settings/connectors");

    await userEvent.click(within(tabs).getByRole("tab", { name: "ChatGPT" }));
    panel = within(clients).getByRole("tabpanel");
    expect(within(panel).getByText(/turn on Developer mode/)).toBeTruthy();
    expect(
      within(panel).getByText(/choose Create, paste your MCP address and pick OAuth/),
    ).toBeTruthy();

    await userEvent.click(within(tabs).getByRole("tab", { name: "Cursor" }));
    panel = within(clients).getByRole("tabpanel");
    const settings = cursorSettings(ENDPOINT);
    expect(JSON.parse(settings)).toEqual({
      mcpServers: { [BRAND.name.toLowerCase()]: { url: ENDPOINT } },
    });
    expect(
      within(panel).getByText(
        (_, node) => node?.tagName === "CODE" && node.textContent === settings,
      ),
    ).toBeTruthy();
    const writeText = copySpy();
    await userEvent.click(
      within(panel).getByRole("button", { name: "Copy the mcp.json settings" }),
    );
    expect(writeText).toHaveBeenCalledWith(settings);

    // The arrow keys move between agents, as tabs do.
    within(tabs).getByRole("tab", { name: "Cursor" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(within(tabs).getByRole("tab", { name: "Other" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(document.activeElement?.textContent).toBe("Other");
    panel = within(clients).getByRole("tabpanel");
    expect(within(panel).getByText(/remote MCP servers over Streamable HTTP/)).toBeTruthy();
    expect(
      within(panel).getByRole("link", { name: "Full guide (opens in a new tab)" }),
    ).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("T-088 T-095 says plainly that agents never send, launch or approve; they draft and set up", async () => {
    installNetwork(routes(() => json(200, READY)));
    const main = await openScreen();
    expect(
      within(main).getByText(/they never send email, launch a campaign or approve anything/),
    ).toBeTruthy();
    const can = screen.getByRole("region", { name: "What your agent can do" });
    expect(within(can).getByText(/Read replies, write the answers/)).toBeTruthy();
    const never = screen.getByRole("region", { name: "Always you, here" });
    expect(within(never).getByText("Approving and sending a reply.")).toBeTruthy();
    expect(within(never).getByText(/Launching or resuming a campaign/)).toBeTruthy();
  });

  it("T-089 T-095 CR-125 an agent sets up and runs outreach and updates settings, but never starts email, takes a password or key, or turns pause all off", async () => {
    installNetwork(routes(() => json(200, READY)));
    await openScreen();
    const can = screen.getByRole("region", { name: "What your agent can do" });
    expect(within(can).getByText(/Start connecting a Google mailbox/)).toBeTruthy();
    expect(within(can).getByText(/draft campaigns/)).toBeTruthy();
    const never = screen.getByRole("region", { name: "Always you, here" });
    expect(within(can).getByText(/pause all sending, sending rules, sharing/)).toBeTruthy();
    expect(within(never).getByText(/Every password, secret and key/)).toBeTruthy();
    expect(within(never).getByText(/Turning pause all sending off/)).toBeTruthy();
  });

  it("T-088 T-095 says when agent sign-in is not ready and why; an instance admin gets the way to Deployment", async () => {
    installNetwork(
      routes(
        () =>
          json(200, {
            endpoint: ENDPOINT,
            ready: false,
            problem: {
              code: "mcp.agent_client_not_configured",
              message: "No agent client is saved.",
            },
          }),
        true,
      ),
    );
    await openScreen();
    await screen.findByText("Agent sign-in not ready");
    expect(
      await screen.findByText("No agent client is saved. Until then, agents cannot sign in."),
    ).toBeTruthy();
    // CR-118: an admin is not told to ask an instance admin.
    expect(screen.queryByText(/An instance admin finishes this/)).toBeNull();
    // The address is still the one to add.
    expect(within(await address()).getByText(ENDPOINT)).toBeTruthy();
    const open = screen.getByRole("link", { name: "Open deployment" });
    expect(open.getAttribute("href")).toBe("/settings/deployment#deployment-mcp");
  });

  it("T-095 a member who is not an admin is told who finishes agent sign-in, with no Deployment link", async () => {
    installNetwork(
      routes(() =>
        json(200, {
          endpoint: ENDPOINT,
          ready: false,
          problem: {
            code: "mcp.endpoint_unavailable",
            message: "The MCP endpoint did not answer.",
          },
        }),
      ),
    );
    await openScreen();
    await screen.findByText(/The MCP endpoint did not answer\./);
    expect(screen.getByText(/An instance admin finishes this/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open deployment" })).toBeNull();
  });

  it("CL-UI-04 T-088 shows a problem when the check cannot be read", async () => {
    installNetwork(routes(() => apiError(403, "auth.forbidden")));
    await openScreen();
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Could not check agent sign-in")).toBeTruthy();
  });

  it("T-095 on a phone, what an agent can do and what stays with you fold into one row each", async () => {
    useWidth(375);
    installNetwork(routes(() => json(200, READY)));
    await openScreen();
    await address();
    expect(screen.queryByRole("region", { name: "Always you, here" })).toBeNull();
    const never = screen.getByText("Always you, here", { selector: "summary" });
    expect(never.closest("details")?.open).toBe(false);
    await userEvent.click(never);
    expect(never.closest("details")?.open).toBe(true);
    expect(screen.getByText("Approving and sending a reply.")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});
