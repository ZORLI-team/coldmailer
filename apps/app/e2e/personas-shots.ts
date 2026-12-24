/**
 * The persona screenshots (F-034, D-024), with the demo seeded: the list;
 * "Agency finance lead" for InvoiceBot at version 3, every part with its
 * why note; its version 1, read only; and a new persona, empty. Nothing is
 * saved.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

export const PERSONA_TABS = ["Calibrate and research", "Who fits", "Signals", "Versions"] as const;
type PersonaTab = (typeof PERSONA_TABS)[number];

/** Opens one of the persona's tabs (CR-153) and waits until it is the open one. */
export async function openPersonaTab(page: Page, tab: PersonaTab): Promise<void> {
  const link = page
    .getByRole("navigation", { name: "Persona", exact: true })
    .getByRole("link", { name: tab });
  await link.click();
  await link.and(page.locator('[aria-current="page"]')).waitFor();
}

/** Opens the demo persona, on its calibration or on the tab named. */
export async function openDemoPersona(stack: Stack, page: Page, tab?: PersonaTab): Promise<void> {
  await page.goto(`${stack.appOrigin}/personas`);
  await page.getByRole("link", { name: "Agency finance lead", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Agency finance lead" }).waitFor();
  await page.getByRole("navigation", { name: "Persona", exact: true }).waitFor();
  if (tab === undefined) return;
  await openPersonaTab(page, tab);
  if (tab === "Who fits")
    await page
      .getByRole("form", { name: "Persona" })
      .getByRole("group", { name: "Who you write to" })
      .getByRole("combobox", { name: "Job titles" })
      .waitFor();
}

/** Saves docs/screenshots/personas/. */
export async function shootPersonas(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await shoot("list", async (page) => {
    await page.goto(`${stack.appOrigin}/personas`);
    await page.getByRole("link", { name: "Agency finance lead", exact: true }).waitFor();
  });
  await shoot("", (page) => openDemoPersona(stack, page));
  await shoot("who-fits", (page) => openDemoPersona(stack, page, "Who fits"));
  await shoot("signals", (page) => openDemoPersona(stack, page, "Signals"));
  await shoot("version-1", async (page) => {
    await openDemoPersona(stack, page, "Versions");
    await page.getByRole("combobox", { name: "Version to show" }).click();
    await page.getByRole("option", { name: "Version 1" }).click();
    await page.getByText("You are looking at version 1.").waitFor();
  });
  await shoot("new", async (page) => {
    await page.goto(`${stack.appOrigin}/personas/new`);
    await page.getByRole("form", { name: "Persona" }).waitFor();
  });
}
