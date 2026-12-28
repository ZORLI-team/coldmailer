// CR-123, CR-150: what Home says needs a person, in jsdom against a scripted
// network. Fake values only.
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { HOME, mailbox, readyWorkspace, resetHome, sendingDomain } from "./fixtures/home-page.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(resetHome.before);
afterEach(resetHome.after);

describe("what needs you on Home", () => {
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
    expect(screen.getByText(/^A campaign is running\. 1 of 10 steps is left/)).toBeTruthy();
    expect(screen.queryByText(/Nothing is sent until you launch/)).toBeNull();
  });
});
