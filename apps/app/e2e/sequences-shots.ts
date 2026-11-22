/**
 * The sequence screenshots (F-032, D-024), with the demo seeded: the list;
 * "Agency finance leads" at version 2 with its four steps and AI slots, the
 * sending rules and its seven enrolments (running, held by a reply, out of
 * office, stopped by a reply, completed); its version 1, read only; and a
 * new sequence being written. Nothing is saved or sent.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

async function openSequence(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/sequences`);
  await page.getByRole("link", { name: "Agency finance leads", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Agency finance leads" }).waitFor();
  await page.getByRole("table", { name: "Contacts enrolled in this sequence" }).waitFor();
  await page.getByText(/in each prospect's time zone$/).waitFor();
}

export async function shootSequences(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await shoot("list", async (page) => {
    await page.goto(`${stack.appOrigin}/sequences`);
    await page.getByRole("link", { name: "Agency finance leads", exact: true }).waitFor();
  });
  await shoot("", (page) => openSequence(stack, page));
  await shoot("version-1", async (page) => {
    await openSequence(stack, page);
    const picker = page.getByRole("combobox", { name: "Version to show" });
    await picker.click();
    await page.getByRole("option", { name: "Version 1" }).click();
    await page.getByText("You are looking at version 1.").waitFor();
    await page.getByText("Day 4, reply in the same thread").waitFor();
  });
  await shoot("new", async (page) => {
    await page.goto(`${stack.appOrigin}/sequences/new`);
    await page.getByRole("form", { name: "Sequence" }).waitFor();
    await page.getByText(/in each prospect's time zone$/).waitFor();
  });
}
