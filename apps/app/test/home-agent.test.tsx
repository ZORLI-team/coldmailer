// T-092: Home's agent card, with its prompt for the whole set-up, and the phone's shape
// (CR-114) in jsdom against a scripted network. Fake values only.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ht } from "../src/routes/home/components/messages.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import {
  copySpy,
  emptyWorkspace,
  HOME,
  mailbox,
  MCP_ENDPOINT,
  openHome,
  resetHome,
  useWidth,
  violations,
  taskAgents,
} from "./fixtures/home-page.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(resetHome.before);
afterEach(resetHome.after);

describe("Home's agent card", () => {
  it("T-092 the agent card gives the MCP address to copy and says whether agent sign-in is ready", async () => {
    installNetwork(emptyWorkspace());
    await openHome();
    const card = screen.getByRole("region", { name: "Work with your AI agent" });
    expect(within(card).getByText(/They never send email, launch or approve/)).toBeTruthy();
    const address = await within(card).findByRole("textbox", { name: "MCP address" });
    expect(address).toHaveProperty("value", MCP_ENDPOINT);
    expect(within(card).getByText("Ready")).toBeTruthy();
    const writeText = copySpy();
    await userEvent.click(within(card).getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(MCP_ENDPOINT);
    expect(within(card).getByRole("link", { name: "Connect an agent" }).getAttribute("href")).toBe(
      "/settings/connect-agent",
    );
    expect(await violations(card)).toEqual([]);
  });

  it("T-092 the agent card says when agent sign-in is not ready", async () => {
    installNetwork(
      emptyWorkspace({
        [HOME.connection]: () =>
          json(200, {
            endpoint: MCP_ENDPOINT,
            ready: false,
            problem: { code: "mcp.agent_client_not_configured", message: "No agent client." },
          }),
      }),
    );
    await openHome();
    const card = screen.getByRole("region", { name: "Work with your AI agent" });
    await within(card).findByText("Not ready");
    expect(
      within(card).getByText(/An instance admin finishes it on Settings: deployment/),
    ).toBeTruthy();
  });

  it("T-092 CR-123 UI-18 the agent card gives the set-up prompt with Copy, the one agent entry on Home; an agent never sends, launches or approves", async () => {
    installNetwork(emptyWorkspace());
    await openHome();
    expect(screen.queryByRole("button", { name: "Set up with your agent" })).toBeNull();
    const main = screen.getByRole("main");
    expect(within(main).getAllByRole("link", { name: "Connect an agent" })).toHaveLength(1);
    const sheet = screen.getByRole("region", { name: "Work with your AI agent" });
    expect(within(sheet).getByRole("heading", { name: "Do it with your agent" })).toBeTruthy();
    const writeText = copySpy();
    await userEvent.click(within(sheet).getByRole("button", { name: "Copy prompt" }));
    expect(writeText).toHaveBeenCalledWith(ht("prompt.all"));
    expect(
      within(sheet).getByText(/never sends email, launches a campaign or approves anything/),
    ).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});

describe("Home on a phone", () => {
  it("T-092 CR-123 UI-18 Home is the first tab; the steps after the next fold away; the agent is in the one Help row", async () => {
    useWidth(375);
    installNetwork(
      emptyWorkspace({
        [HOME.agents]: () => json(200, taskAgents(true)),
        [HOME.mailboxes]: () => json(200, { items: [mailbox()] }),
      }),
    );
    await openHome();
    const tabs = screen.getByRole("navigation", { name: "Main" });
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Home", "/"],
      ["Inbox", "/inbox"],
      ["Review", "/review"],
      ["Campaigns", "/campaigns"],
    ]);
    expect(within(tabs).getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBe(
      "page",
    );
    const setup = screen.getByRole("region", { name: "Setup" });
    expect(within(setup).getAllByRole("listitem")).toHaveLength(2);
    const more = within(setup).getByRole("button", { name: "7 more steps" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(more);
    expect(within(setup).getAllByRole("listitem")).toHaveLength(10);
    expect(within(setup).getByRole("button", { name: "Show fewer steps" })).toBeTruthy();
    const main = screen.getByRole("main");
    expect(within(main).queryByRole("link", { name: "Connect an agent" })).toBeNull();
    expect(within(main).queryByRole("region", { name: "Work with your AI agent" })).toBeNull();
    await userEvent.click(within(main).getByRole("button", { name: "Help" }));
    const help = await screen.findByRole("dialog", { name: "Help" });
    const agent = within(help).getByRole("region", { name: "Work with your AI agent" });
    expect(within(agent).getByRole("link", { name: "Connect an agent" }).getAttribute("href")).toBe(
      "/settings/connect-agent",
    );
    expect(within(help).getByRole("region", { name: "How sending works" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});
