// CR-139: an editor with changes not saved asks before the page is left,
// and Discard changes after a version conflict shows the newer version
// instead of sending the stale one again.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { persona, PERSONA, PERSONA_ID, personaRoutes, SAVE } from "./fixtures/personas.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

beforeEach(() => {
  resetSdk();
});

async function rename(to: string) {
  const form = within(await screen.findByRole("form", { name: "Persona" }));
  const name = form.getByRole("textbox", { name: "Name" });
  await userEvent.clear(name);
  await userEvent.type(name, to);
  return form;
}

describe("changes not saved", () => {
  it("CR-139 leaving the persona with changes not saved asks first", async () => {
    installNetwork(personaRoutes());
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    await rename("Agency controllers");
    await userEvent.click(screen.getByRole("link", { name: "All personas" }));
    const dialog = await screen.findByRole("dialog", { name: "Leave without saving?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(currentPath()).toBe(`/personas/${PERSONA_ID}?tab=fits`);
    // CR-153: another tab of the same screen keeps what was typed, so it does not ask.
    await openTab("Signals");
    expect(screen.queryByRole("dialog")).toBeNull();
    await openTab("Who fits");
    expect(screen.getByDisplayValue("Agency controllers")).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "All personas" }));
    await userEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
    await waitFor(() => {
      expect(currentPath()).toBe("/personas");
    });
  });

  it("CR-139 Discard changes after a version conflict shows the newer version", async () => {
    const network = installNetwork(
      personaRoutes({ [SAVE]: () => apiError(409, "persona.version_changed") }),
    );
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    const form = await rename("Agency controllers");
    await userEvent.click(form.getByRole("button", { name: "Save version 4" }));
    await waitFor(() => {
      expect(network.sent(SAVE)).toHaveLength(1);
    });
    network.routes[PERSONA] = () => json(200, persona({ version: 4, name: "Agency CFOs" }));
    await userEvent.click(form.getByRole("button", { name: "Discard changes" }));
    const fresh = within(await screen.findByRole("form", { name: "Persona" }));
    await fresh.findByRole("button", { name: "Save version 5" });
    expect(fresh.getByRole<HTMLInputElement>("textbox", { name: "Name" }).value).toBe(
      "Agency CFOs",
    );
  });
});
