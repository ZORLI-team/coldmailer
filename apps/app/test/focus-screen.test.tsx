// CR-118: an open inbox thread on a phone is a focus screen: the shell
// leaves out the bottom tabs so the reply's approve bar has the bottom of
// the screen, and the top bar's menu stays. Widths are stood in through
// matchMedia, as in shell.test.tsx; Chromium checks the bar's place in
// e2e/responsive.e2e.ts.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isFocusScreen } from "../src/components/layout/focus-screen.ts";
import { PHONE_QUERY, TABLET_QUERY } from "../src/components/layout/viewport.ts";
import { installNetwork, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

const standIn = window.matchMedia.bind(window);

beforeEach(() => {
  resetSdk();
  const limits: Record<string, number> = { [PHONE_QUERY]: 834, [TABLET_QUERY]: 1200 };
  window.matchMedia = (query: string) =>
    ({
      matches: 375 < (limits[query] ?? 0),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList;
});

afterEach(() => {
  window.matchMedia = standIn;
});

describe("focus screens on a phone", () => {
  it("CR-118 an open inbox thread hides the tabs so its approve bar has the bottom; the menu stays", async () => {
    installNetwork(readyRoutes());
    const { container } = renderAppAt("/inbox?thread=thr_01JD0000000000000000000001");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(container.querySelector(".ce-app")?.hasAttribute("data-tabs")).toBe(false);
    await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Menu" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("CR-118 CR-123 UI-23 the inbox list keeps its tabs, whose More replaces the top bar's menu", async () => {
    installNetwork(readyRoutes());
    const { container } = renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    expect(screen.getByRole("navigation", { name: "Main" })).toBeTruthy();
    expect(container.querySelector(".ce-app")?.hasAttribute("data-tabs")).toBe(true);
    const banner = screen.getByRole("banner");
    expect(within(banner).queryByRole("button", { name: "Menu" })).toBeNull();
  });

  it("CR-123 UI-8 the wizards are focus screens too; their lists are not", () => {
    expect(isFocusScreen({ pathname: "/campaigns/new", search: {} })).toBe(true);
    expect(isFocusScreen({ pathname: "/mailboxes/connect/", search: {} })).toBe(true);
    expect(isFocusScreen({ pathname: "/campaigns", search: {} })).toBe(false);
  });

  it("CR-118 in the inbox, only an open thread is a focus screen", () => {
    expect(isFocusScreen({ pathname: "/inbox", search: { thread: "thr_1" } })).toBe(true);
    expect(isFocusScreen({ pathname: "/inbox", search: {} })).toBe(false);
    expect(isFocusScreen({ pathname: "/inbox", search: { thread: "" } })).toBe(false);
    expect(isFocusScreen({ pathname: "/review", search: { thread: "thr_1" } })).toBe(false);
  });
});
