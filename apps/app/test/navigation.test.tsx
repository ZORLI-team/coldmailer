// AC-F015-5, CR-155: the navigation holds the design's entries and the later
// ones, in groups, and marks the entry a screen belongs to.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installNetwork, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

/** The main navigation's labels in design/screens/Main.dc.html, in order. */
function designNavLabels(): string[] {
  const html = readFileSync(
    join(import.meta.dirname, "../../../design/screens/Main.dc.html"),
    "utf8",
  );
  const nav = /<nav aria-label="Main"[\s\S]*?<div style="margin-top: auto/.exec(html)?.[0] ?? "";
  return [...nav.matchAll(/<span style="flex: 1">([^<]+)<\/span>/g)].map((match) => match[1] ?? "");
}

describe("the grouped navigation", () => {
  it("AC-F015-5 CR-123 UI-12 CR-155 the navigation holds the design's entries and the later ones, in groups: the day's work, who and what, sending", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/review");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    const links = within(nav).getAllByRole("link");
    expect(designNavLabels()).toEqual([
      "Inbox",
      "Review",
      "Companies",
      "Campaigns",
      "Personas",
      "Mailboxes",
      "Results",
    ]);
    // Home comes first since T-092 (CR-114); Sequences and Offers join in CR-123 (UI-12). CR-155
    // groups them all, in the owner's chosen order, and adds Sending domains and Do not contact.
    // Tasks joins the day's work in CR-185, People the audience in CR-204, and
    // Schedule the day's work in CR-206.
    const opened = (part: HTMLElement) =>
      within(part)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]);
    const audience = [
      ["Companies", "/companies"],
      ["People", "/people"],
      ["Personas", "/personas"],
      ["Offers", "/offers"],
      ["Sequences", "/sequences"],
    ];
    const sending = [
      ["Mailboxes", "/mailboxes"],
      ["Sending domains", "/mailboxes/domains"],
      ["Do not contact", "/campaigns/do-not-contact"],
    ];
    expect(opened(nav)).toEqual([
      ["Home", "/"],
      ["Inbox", "/inbox"],
      ["Review", "/review"],
      ["Tasks", "/tasks"],
      ["Campaigns", "/campaigns"],
      ["Schedule", "/schedule"],
      ["Results", "/results"],
      ...audience,
      ...sending,
    ]);
    expect(opened(within(nav).getByRole("group", { name: "Who and what" }))).toEqual(audience);
    expect(opened(within(nav).getByRole("group", { name: "Sending" }))).toEqual(sending);
    const labels = links.map((link) => link.textContent);
    for (const label of designNavLabels()) expect(labels).toContain(label);
    expect(within(nav).getByRole("link", { name: "Review" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByRole("link", { name: "Settings and billing" }).getAttribute("href")).toBe(
      "/settings",
    );
  });

  it("CR-155 a screen marks one entry: its own, not the one its address starts with", async () => {
    installNetwork(readyRoutes());
    for (const [path, name] of [
      ["/mailboxes/domains", "Sending domains"],
      ["/mailboxes", "Mailboxes"],
      ["/campaigns/do-not-contact", "Do not contact"],
      ["/campaigns", "Campaigns"],
    ] as const) {
      const { unmount } = renderAppAt(path);
      const nav = await screen.findByRole("navigation", { name: "Main" });
      await waitFor(() => {
        expect(
          within(nav)
            .getAllByRole("link")
            .filter((link) => link.getAttribute("aria-current") === "page")
            .map((link) => link.textContent),
        ).toEqual([name]);
      });
      unmount();
    }
  });
});
