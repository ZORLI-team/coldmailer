/** Picking a time zone in the browser checks (CR-174): by typing, from the searchable list. */
import type { Locator } from "playwright";

export async function pickTimeZone(field: Locator, typed: string, name: string): Promise<void> {
  await field.click();
  const list = field.page().getByRole("dialog", { name: "Search by city, country or offset" });
  await list.getByRole("combobox").fill(typed);
  await list.getByRole("option", { name }).click();
  await list.waitFor({ state: "detached" });
}
