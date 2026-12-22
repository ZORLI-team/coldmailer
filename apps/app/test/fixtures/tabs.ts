/** Opens a screen's tab by its name (CR-153), as a person does. */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

export async function openTab(name: string): Promise<void> {
  await userEvent.click(await screen.findByRole("link", { name }));
}
