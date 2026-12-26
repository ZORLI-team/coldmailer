// CR-227 in jsdom: every section has its own icon, the phone's menu
// closes on the open section too, and a pane alone on a phone has the page's
// heading. Fake values only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mainNav } from "../src/config/nav.ts";
import { PHONE_QUERY } from "../src/components/layout/viewport.ts";
import { installNetwork } from "./fixtures/fake-api.ts";
import { inboxRoutes, installSockets, PRIYA } from "./fixtures/inbox.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
  installSockets();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === PHONE_QUERY || query.includes("1199"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the phone", () => {
  it("CR-227 the menu closes on the section that is open", async () => {
    installNetwork(inboxRoutes());
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const opener = (await screen.findAllByRole("button", { name: /^(Menu|More)$/ }))[0];
    await userEvent.click(opener as HTMLElement);
    const menu = await screen.findByRole("dialog", { name: "Menu" });
    await userEvent.click(within(menu).getByRole("link", { name: /^Inbox/ }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
    });
  });

  it("CR-227 an open conversation carries the page's heading", async () => {
    installNetwork(inboxRoutes());
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const pane = await screen.findByRole("region", { name: /^Thread|^Conversation/ });
    expect(within(pane).getByRole("heading", { level: 1 })).toBeTruthy();
  });
});

describe("the navigation", () => {
  it("CR-227 no two sections share an icon", () => {
    const icons = mainNav.map((entry) => entry.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });
});
