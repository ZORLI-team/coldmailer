/**
 * The template picker screenshots (T-079, CR-070, D-024): "Start from a
 * template" open on the new persona and new sequence screens, listing the
 * demo library's templates (the fake BuildBase's `persona-templates` and
 * `sequence-templates` Collections, stocked by `seedDemo()`), the persona
 * one narrowed to an industry's playbook. Nothing is started, so nothing is
 * saved. Also the helper the browser checks share.
 */
import type { Page } from "playwright";
import type { Stack } from "./stack.ts";

type Shoot = (screen: string, state: string, open: (page: Page) => Promise<void>) => Promise<void>;

/** Opens the template picker on `/personas/new` or `/sequences/new`, and waits for `first`. */
export async function openPicker(
  stack: Stack,
  page: Page,
  kind: "personas" | "sequences",
  first: string,
): Promise<void> {
  await page.goto(`${stack.appOrigin}/${kind}/new`);
  await page.getByRole("heading", { level: 1 }).waitFor();
  await page.getByRole("button", { name: "Start from a template" }).click();
  await page.getByRole("dialog").getByRole("listitem", { name: first }).waitFor();
}

/** Narrows the open picker to one industry's templates. */
export async function pickIndustry(page: Page, industry: string, gone: string): Promise<void> {
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("combobox", { name: "Industry" }).click();
  await page.getByRole("option", { name: industry }).click();
  await sheet.getByRole("listitem", { name: gone }).waitFor({ state: "detached" });
}

/** Saves docs/screenshots/personas/template-picker-* and sequences/template-picker-*. */
export async function shootTemplates(stack: Stack, shoot: Shoot): Promise<void> {
  await shoot("personas", "template-picker", (page) =>
    openPicker(stack, page, "personas", "Agency finance lead"),
  );
  await shoot("personas", "template-picker-industry", async (page) => {
    await openPicker(stack, page, "personas", "Agency finance lead");
    await pickIndustry(page, "Marketing agencies", "Bookkeeping firm partner");
  });
  await shoot("sequences", "template-picker", (page) =>
    openPicker(stack, page, "sequences", "Invoice reminders, three touches"),
  );
}
