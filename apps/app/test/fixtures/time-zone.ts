import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/** CR-174: picks a time zone by typing part of its city or country. */
export async function pickTimeZone(field: HTMLElement, typed: string, name: string) {
  await userEvent.click(field);
  const list = within(await screen.findByRole("dialog", { name: /^Search by city/ }));
  await userEvent.type(list.getByRole("combobox"), typed);
  await userEvent.click(await list.findByRole("option", { name: new RegExp(`^${name}`) }));
}
