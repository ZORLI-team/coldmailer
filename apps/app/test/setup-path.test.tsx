// CR-151, CR-186: setting up as one path. Once an agent is connected, a new
// workspace starts from its website's address: one prompt with which the agent
// writes the offer, the persona and a first sequence. Each step's screen says
// which step it is and leads to the next. Scripted network, fake values only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import {
  copySpy,
  emptyWorkspace,
  HOME,
  mailbox,
  openHome,
  readyWorkspace,
  resetHome,
  taskAgents,
  violations,
} from "./fixtures/home-page.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetHome.before();
  window.sessionStorage.clear();
});
afterEach(resetHome.after);

const connected = { [HOME.agents]: () => json(200, taskAgents(true)) };

describe("starting from the website", () => {
  it("CR-186 with an agent and nothing written yet, Home leads with one prompt for all three", async () => {
    installNetwork(emptyWorkspace(connected));
    await openHome();
    const card = screen.getByRole("region", { name: "Start from your website" });
    expect(document.querySelectorAll("main .ce-btn--primary")).toHaveLength(1);
    expect(await violations()).toEqual([]);
    await userEvent.click(within(card).getByRole("button", { name: "Show me the prompt" }));
    const sheet = within(await screen.findByRole("dialog"));
    const writeText = copySpy();
    await userEvent.click(sheet.getByRole("button", { name: "Copy prompt" }));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/offer.*persona.*sequence/));
  });

  it("CR-151 a workspace that already has an offer is not asked to start over", async () => {
    installNetwork(
      emptyWorkspace({
        ...connected,
        [HOME.offers]: () =>
          json(200, {
            items: [{ id: "ofr_1", name: "InvoiceBot", version: 1 }],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    await openHome();
    expect(screen.queryByRole("region", { name: "Start from your website" })).toBeNull();
  });
});

describe("work that waits with no agent running", () => {
  it("CR-186 a ready workspace says how much waits and where to start the agent", async () => {
    installNetwork(readyWorkspace({ [HOME.agents]: () => json(200, taskAgents(true, 3)) }));
    renderAppAt("/");
    await screen.findByText("3 tasks are waiting and no agent is running.");
    expect(screen.getByRole("link", { name: "Start your agent" }).getAttribute("href")).toBe(
      "/tasks",
    );
  });
});

describe("the setup bar", () => {
  const working = () => {
    window.sessionStorage.setItem("ce-setup-path", "1");
  };
  const bar = () => screen.findByRole("region", { name: "Setup steps" });

  it("CR-151 Home's step button turns it on: the step's screen says where it is and offers the next one", async () => {
    installNetwork(emptyWorkspace({ [HOME.agents]: () => json(200, taskAgents(true)) }));
    await openHome();
    const next = screen.getByRole("region", { name: "Next step · 2 of 10" });
    await userEvent.click(within(next).getByRole("link", { name: "Connect a mailbox" }));
    const path = await bar();
    expect(within(path).getByRole("status").textContent).toBe(
      "Step 2 of 10: Connect a mailbox. Do it here.",
    );
    expect(
      within(path).getByRole("link", { name: "Skip for now: Add a sending domain" }),
    ).toBeTruthy();
    await userEvent.click(within(path).getByRole("link", { name: "Finish later" }));
    await screen.findByRole("region", { name: "Setup" });
    expect(window.sessionStorage.getItem("ce-setup-path")).toBeNull();
  });

  it("CR-151 once the step is done, the next one is the primary action", async () => {
    working();
    installNetwork(emptyWorkspace({ [HOME.mailboxes]: () => json(200, { items: [mailbox()] }) }));
    renderAppAt("/mailboxes");
    const path = await bar();
    expect(within(path).getByRole("status").textContent).toBe(
      "Step 2 of 10: Connect a mailbox. Done.",
    );
    const next = within(path).getByRole("link", { name: "Next: Add a sending domain" });
    expect(next.getAttribute("href")).toBe("/mailboxes/domains");
    expect(next.className).toContain("ce-btn--primary");
  });

  it("CR-151 is not shown on an ordinary visit, nor once a campaign has launched", async () => {
    installNetwork(readyWorkspace());
    working();
    renderAppAt("/offers/new");
    await screen.findByRole("heading", { level: 1 });
    await waitFor(() => {
      expect(window.sessionStorage.getItem("ce-setup-path")).toBeNull();
    });
    expect(screen.queryByRole("region", { name: "Setup steps" })).toBeNull();
  });
});
