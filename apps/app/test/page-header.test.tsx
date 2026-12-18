// CR-123 (UI-5, UI-7): every top-level screen starts with the shared page header.
// Its title, actions and way back then behave the same on a phone. The way back
// is a TextLink with a 44px target. Fake values only.
import { BRAND } from "@ce/brand";
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installNetwork, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, setSdk, WORKSPACES } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
  setSdk({ currentWorkspace: WORKSPACES[0] ?? null });
});

async function headOf(title: string): Promise<HTMLElement> {
  const heading = await screen.findByRole("heading", { level: 1, name: title });
  const head = heading.closest(".ce-app-page-head");
  if (!(head instanceof HTMLElement)) throw new Error(`${title} has no shared page header`);
  return head;
}

describe("CR-123 one page header", () => {
  it.each([
    ["/companies", "Companies"],
    ["/offers", "Offers"],
    ["/personas", "Personas"],
    ["/sequences", "Sequences"],
    ["/mailboxes", "Mailboxes and domains"],
  ] as const)("UI-5 %s uses the shared page header with its actions", async (path, title) => {
    installNetwork(readyRoutes());
    renderAppAt(path);
    const head = await headOf(title);
    expect(head.querySelector(".ce-app-page-head__actions")).not.toBeNull();
    // CR-139 (WCAG 2.4.2): the browser tab names the page too.
    await waitFor(() => {
      expect(document.title).toBe(`${title} · ${BRAND.name}`);
    });
  });

  it.each([
    ["/offers/new", "Describe an offer", "All offers"],
    ["/sequences/new", "Write a sequence", "All sequences"],
    ["/companies/import", "Import companies", "All companies"],
  ] as const)(
    "UI-7 %s has its way back in the header as a 44px TextLink",
    async (path, title, back) => {
      installNetwork(readyRoutes());
      renderAppAt(path);
      const head = await headOf(title);
      const link = within(head).getByRole("link", { name: back });
      expect(link.classList.contains("ce-link")).toBe(true);
      expect(link.classList.contains("ce-link--standalone")).toBe(true);
    },
  );
});
