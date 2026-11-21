/** Setup page helpers shared by its tests: scripted answers and the checklist's text. */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { json } from "./fake-api.ts";

export function status(change: Record<string, unknown> = {}) {
  return {
    status: "required",
    buildbase: null,
    adminClaimed: false,
    tokenAccepted: true,
    vault: { status: "ok", dataKeys: "none" },
    access: "setup_code",
    webhookSecret: false,
    appOrigins: { source: "derived", origins: [], site: "localhost" },
    ...change,
  };
}

export function publicStatus(change: Record<string, unknown> = {}) {
  return () =>
    json(200, {
      status: "required",
      adminClaimed: false,
      access: "setup_code",
      vaultReady: true,
      ...change,
    });
}

/** The checklist's steps as "title: note". */
export function checklist(): string[] {
  const list = screen.getByRole("list", { name: "Setup checklist" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

export async function enterToken(token: string) {
  await userEvent.type(await screen.findByLabelText("Setup code"), token);
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
}
