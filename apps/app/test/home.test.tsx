// T-092: Home (CR-114) in jsdom against a scripted network: the getting-
// started steps worked out from the server, the next step with both ways,
// and each thing once (CR-123, UI-18). Fake values only. The agent card, its
// set-up prompt and the phone are in home-agent.test.tsx.
import { BRAND } from "@ce/brand";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { campaignSummary } from "./fixtures/campaigns.ts";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  copySpy,
  emptyWorkspace,
  HOME,
  mailbox,
  openHome,
  readyWorkspace,
  resetHome,
  sendingDomain,
  TITLE,
  violations,
} from "./fixtures/home-page.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(resetHome.before);
afterEach(resetHome.after);

describe("Home", () => {
  it("T-092 Home opens at /, first in the navigation, and /home opens it too", async () => {
    installNetwork(emptyWorkspace());
    renderAppAt("/home");
    await screen.findByRole("heading", { level: 1, name: TITLE });
    expect(currentPath()).toBe("/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    const links = within(nav).getAllByRole("link");
    expect(links[0]?.textContent).toBe("Home");
    expect(links[0]?.getAttribute("href")).toBe("/");
    expect(links[0]?.getAttribute("aria-current")).toBe("page");
    expect(
      within(nav).getByRole("link", { name: "Inbox" }).getAttribute("aria-current"),
    ).toBeNull();
  });

  it("CL-UI-04 T-092 Home says it is checking until every read has answered", async () => {
    installNetwork(emptyWorkspace());
    renderAppAt("/");
    await screen.findByText("Checking what is set up");
    await screen.findByRole("region", { name: "Setup" });
    expect(screen.queryByText("Checking what is set up")).toBeNull();
  });

  it("T-092 a new workspace has 0 of 8 done; the next step is a mailbox, here or with the agent's prompt", async () => {
    installNetwork(emptyWorkspace());
    const setup = await openHome();
    expect(within(setup).getByText("0 of 8 done")).toBeTruthy();
    expect(screen.getByText(/^8 steps\. Do each one here/)).toBeTruthy();
    expect(within(setup).getByRole("progressbar", { name: "Setup progress" })).toHaveProperty(
      "ariaValueNow",
      "0",
    );
    const list = within(setup).getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(8);
    // CR-123 UI-18: the next step's button is on its card, not again in the list.
    expect(within(list).queryByRole("link", { name: /Connect a mailbox/ })).toBeNull();
    expect(
      within(list).getByRole("link", { name: "Add a sending domain: Add a sending domain" }),
    ).toBeTruthy();
    const next = screen.getByRole("region", { name: "Next step · 1 of 8" });
    expect(within(next).getByRole("heading", { name: "Connect a mailbox" })).toBeTruthy();
    expect(within(next).getByRole("link", { name: "Connect a mailbox" }).getAttribute("href")).toBe(
      "/mailboxes/connect",
    );
    expect(within(next).getByText("Or ask your agent")).toBeTruthy();
    const writeText = copySpy();
    await userEvent.click(within(next).getByRole("button", { name: "Copy prompt" }));
    expect(writeText).toHaveBeenCalledWith(
      `In ${BRAND.name}, start connecting my Google mailbox and give me the sign-in page to open.`,
    );
    expect(within(next).getByText(/never sends, launches or approves/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pause all sending" })).toBeTruthy();
    expect(
      within(screen.getByRole("main")).queryByRole("button", { name: "Pause all sending" }),
    ).toBeNull();
  });

  it("T-092 each step comes from the server: done with what is there, waiting, and the next one", async () => {
    installNetwork(
      emptyWorkspace({
        [HOME.mailboxes]: () =>
          json(200, {
            items: [mailbox(), mailbox({ id: "mbx_2", address: "jo@brightside.example" })],
          }),
        [HOME.domains]: () =>
          json(200, {
            items: [sendingDomain({ status: "pending" })],
            suggestions: [],
            mainDomain: null,
            cloudflare: { connected: false },
          }),
        [HOME.campaigns]: () =>
          json(200, {
            items: [
              campaignSummary({
                id: "cmp_draft",
                name: "Agencies",
                status: "draft",
                launchedAt: null,
              }),
            ],
            next: null,
          }),
      }),
    );
    const setup = await openHome();
    expect(within(setup).getByText("1 of 8 done")).toBeTruthy();
    // CR-118: the header counts what is left.
    expect(screen.getByText(/^7 of 8 steps left\./)).toBeTruthy();
    const [first, second, , , , , , last] = within(setup).getAllByRole("listitem");
    expect(first?.textContent).toContain("sam@brightside.example, Google, and 1 more");
    expect(first?.textContent).toContain("Done");
    expect(
      within(first as HTMLElement).getByRole("link", { name: "Open: Connect a mailbox" }),
    ).toBeTruthy();
    expect(second?.textContent).toContain(
      "brightside.example is waiting for its DNS records to pass.",
    );
    expect(second?.textContent).toContain("Waiting");
    expect(last?.textContent).toContain("Agencies is a draft. Review it, then launch it yourself.");
    expect(
      within(last as HTMLElement)
        .getByRole("link", { name: "Review and launch: Launch your first campaign" })
        .getAttribute("href"),
    ).toBe("/campaigns/cmp_draft");
    const next = screen.getByRole("region", { name: "Next step · 2 of 8" });
    expect(within(next).getByRole("heading", { name: "Add a sending domain" })).toBeTruthy();
    expect(
      within(next).getByText(
        /check brightside.example again, tell me which DNS records are missing/,
      ),
    ).toBeTruthy();
  });

  it("CR-118 once a campaign has launched with a step still open, Home says to finish setting up", async () => {
    installNetwork(
      emptyWorkspace({
        [HOME.campaigns]: () => json(200, { items: [campaignSummary()], next: null }),
      }),
    );
    renderAppAt("/");
    await screen.findByRole("heading", { level: 1, name: "Finish setting up your workspace" });
    expect(screen.queryByRole("heading", { level: 1, name: TITLE })).toBeNull();
  });

  it("T-092 a read that fails leaves its step unchecked with the reason; the others still show", async () => {
    installNetwork(
      readyWorkspace({
        [HOME.domains]: () => apiError(403, "auth.forbidden", {}, "You may not read settings."),
      }),
    );
    renderAppAt("/");
    const setup = await screen.findByRole("region", { name: "Setup" });
    expect(within(setup).getByText("7 of 8 done")).toBeTruthy();
    expect(
      within(setup).getByText("Could not check this just now. Reload the page to try again."),
    ).toBeTruthy();
    const next = screen.getByRole("region", { name: "Next step · 2 of 8" });
    expect(within(next).getByText("Check this step")).toBeTruthy();
  });

  it("CR-123 UI-4 a member sees their own step and where they will work, not the workspace set-up", async () => {
    installNetwork(
      emptyWorkspace({
        [HOME.access]: () =>
          json(200, {
            access: {
              role: "member",
              isOwner: false,
              permissions: ["mailboxes.connect", "resources.read"],
            },
          }),
      }),
    );
    renderAppAt("/");
    await screen.findByRole("heading", {
      level: 1,
      name: "Welcome. Connect your mailbox to start",
    });
    expect(screen.queryByText("Add a sending domain")).toBeNull();
  });

  it("CR-123 UI-3 the main domain does not count, and a signed-out mailbox or failing domain needs you", async () => {
    installNetwork(
      readyWorkspace({
        [HOME.mailboxes]: () =>
          json(200, {
            items: [
              mailbox(),
              mailbox({
                id: "mbx_2",
                address: "alex@brightside.example",
                status: "reconnect_needed",
              }),
            ],
          }),
        [HOME.domains]: () =>
          json(200, {
            items: [
              sendingDomain({ main: true }),
              sendingDomain({ domain: "trybright.example", status: "failing" }),
            ],
            suggestions: [],
            mainDomain: "brightside.example",
            cloudflare: { connected: false },
          }),
      }),
    );
    renderAppAt("/");
    await screen.findAllByText(
      "trybright.example fails its DNS checks, so its mailboxes cannot send.",
    );
    const notice = screen.getByText("Needs you").closest("[data-slot=notice]") ?? document.body;
    expect(
      within(notice as HTMLElement).getByText(/alex@brightside.example is signed out/),
    ).toBeTruthy();
    expect(
      within(notice as HTMLElement).getByText(/trybright.example fails its DNS checks/),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Your workspace is ready to send" })).toBeNull();
    // CR-150: each link says what it does, and lands on the records, not on "add a domain".
    expect(screen.getByRole("link", { name: "Reconnect it" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "See the records to fix" }).getAttribute("href")).toBe(
      "/mailboxes/domains#records-to-fix",
    );
    expect(screen.getByRole("link", { name: "See what to fix" }).getAttribute("href")).toBe(
      "/mailboxes/domains#records-to-fix",
    );
    // CR-150: a campaign is running, so Home no longer says nothing is sent yet.
    expect(screen.getByText(/^A campaign is running\. 1 of 8 steps is left/)).toBeTruthy();
    expect(screen.queryByText(/Nothing is sent until you launch/)).toBeNull();
  });

  it("T-092 CR-123 UI-18 every step done: ready to send, with the inbox and Review, the checklist folded, and Pause all sending only in the navigation", async () => {
    const network = installNetwork(
      readyWorkspace({
        [HOME.campaigns]: () =>
          json(200, {
            items: [campaignSummary({ id: "cmp_new", status: "paused" })],
            next: "cmp_new",
          }),
        [`${HOME.campaigns}?before=cmp_new`]: () =>
          json(200, { items: [campaignSummary()], next: null }),
      }),
    );
    renderAppAt("/");
    await screen.findByRole("heading", { level: 1, name: "Your workspace is ready to send" });
    expect(screen.getByText("8 of 8 done")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the inbox" }).getAttribute("href")).toBe(
      "/inbox",
    );
    expect(screen.getByRole("link", { name: "Open Review" }).getAttribute("href")).toBe("/review");
    const main = screen.getByRole("main");
    expect(within(main).queryByRole("button", { name: "Pause all sending" })).toBeNull();
    expect(screen.getByRole("button", { name: "Pause all sending" })).toBeTruthy();
    expect(within(main).queryByRole("button", { name: "Set up with your agent" })).toBeNull();
    const setup = screen.getByRole("region", { name: "Setup" });
    expect(within(setup).queryByRole("listitem")).toBeNull();
    const unfold = within(setup).getByRole("button", { name: "Show the 8 done steps" });
    expect(unfold.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(unfold);
    expect(within(setup).getAllByRole("listitem")).toHaveLength(8);
    expect(within(setup).getByRole("button", { name: "Hide the done steps" })).toBeTruthy();
    expect(network.sent(`${HOME.campaigns}?before=cmp_new`)).toHaveLength(1);
  });

  it("T-092 no Pause all sending on Home while nothing sends", async () => {
    installNetwork(
      readyWorkspace({
        [HOME.campaigns]: () =>
          json(200, { items: [campaignSummary({ status: "paused" })], next: null }),
      }),
    );
    renderAppAt("/");
    await screen.findByRole("heading", { level: 1, name: "Your workspace is ready to send" });
    const header = screen.getByRole("main").querySelector("header") as HTMLElement;
    expect(within(header).queryByRole("button", { name: "Pause all sending" })).toBeNull();
  });

  it("CL-UI-05 T-092 Home has no axe violations on a desktop", async () => {
    installNetwork(emptyWorkspace());
    await openHome();
    await screen.findByRole("textbox", { name: "MCP address" });
    expect(await violations()).toEqual([]);
  });
});
