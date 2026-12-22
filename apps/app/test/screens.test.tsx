// T-019: the error pages, the import and confirm dialogs, and accessibility
// of the shell and public pages in jsdom (colour contrast is checked in
// Chromium, e2e/).
import { BRAND } from "@ce/brand";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@ce/client";
import { ConfirmDialog } from "../src/components/confirm-dialog.tsx";
import { ImportDialog } from "../src/components/import-dialog.tsx";
import { installNetwork, readyRoutes, setupRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, setSdk } from "./fixtures/sdk.ts";
import { startSetup } from "./fixtures/setup-page.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map(
    (violation) =>
      `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`,
  );
}

describe("error pages", () => {
  const pages: [string, string][] = [
    ["/401", "You are signed out"],
    ["/403", "You do not have access to this"],
    ["/404", "This page does not exist"],
    ["/500", "This page stopped working"],
    ["/503", `${BRAND.name} is being updated`],
  ];
  it.each(pages)("CL-UI-03 %s says what happened and what to do", async (path, title) => {
    installNetwork(readyRoutes());
    renderAppAt(path);
    await screen.findByRole("heading", { level: 1, name: title });
    expect(await violations()).toEqual([]);
  });
});

describe("accessibility", () => {
  it("CL-UI-05 the shell has a skip link, landmarks, labelled controls and no axe violations", async () => {
    installNetwork(readyRoutes());
    renderAppAt("/settings");
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    await screen.findByRole("button", { name: /Switch workspace/ });
    expect(screen.getByRole("link", { name: "Skip to the page" }).getAttribute("href")).toBe(
      "#main",
    );
    expect(screen.getByRole("main").id).toBe("main");
    expect(await violations()).toEqual([]);
  });

  it("CL-UI-05 the setup page has no axe violations", async () => {
    installNetwork(setupRoutes());
    renderAppAt("/setup");
    await startSetup();
    await screen.findByLabelText("Setup code");
    expect(await violations()).toEqual([]);
  });

  it("CL-UI-05 the sign-in page has no axe violations", async () => {
    installNetwork({
      ...readyRoutes(),
      "GET https://api.test/v1/auth/session": () => new Response(null, { status: 401 }),
    });
    setSdk({ isAuthenticated: false, user: undefined });
    renderAppAt("/sign-in");
    await screen.findByRole("heading", { name: `Sign in to ${BRAND.name}` });
    expect(await violations()).toEqual([]);
  });
});

describe("dialogs kept from the admin-dashboard", () => {
  it("ConfirmDialog offers the safe choice first and names the action", async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Pause all sending?"
        text="Nothing sends until you resume."
        confirmLabel="Pause sending"
        caution
        onConfirm={onConfirm}
      />,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["Cancel", "Pause sending"]);
    await userEvent.click(screen.getByRole("button", { name: "Pause sending" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("ImportDialog imports only once a file is chosen", async () => {
    const onImport = vi.fn();
    render(
      <ImportDialog
        open
        onOpenChange={() => undefined}
        title="Import companies"
        text="One company per row."
        accept=".csv"
        hint="CSV, up to 5,000 rows"
        importLabel="Import companies"
        onImport={onImport}
      />,
    );
    const importButton = screen.getAllByRole("button", { name: "Import companies" })[0];
    expect(importButton?.hasAttribute("disabled")).toBe(true);
    const file = new File(["domain\nexample.com"], "companies.csv", { type: "text/csv" });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null)
      throw new ApiError({
        code: "test.no_input",
        kind: "permanent",
        message: "no file input",
        status: 0,
      });
    await userEvent.upload(input, file);
    await screen.findByText("Ready to import companies.csv.");
    await userEvent.click(
      screen.getAllByRole("button", { name: "Import companies" })[0] as HTMLElement,
    );
    expect(onImport).toHaveBeenCalledWith(file);
  });
});
