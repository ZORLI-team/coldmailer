// CR-185: what a company must have, on a persona: shown, changed and saved with the rest.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { persona, PERSONA_ID, personaRoutes, SAVE } from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

it("CR-185 adds what a company must have to the persona's next version", async () => {
  const network = installNetwork(
    personaRoutes({ [SAVE]: () => json(200, persona({ version: 4, contentVersion: 4 })) }),
  );
  renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
  const form = within(await screen.findByRole("form", { name: "Persona" }));
  const needs = within(form.getByRole("group", { name: "Must have" }));
  expect(needs.getByLabelText<HTMLInputElement>("Must have 1").value).toBe(
    "Bills clients every month",
  );
  await userEvent.click(needs.getByRole("button", { name: "Add must have" }));
  await userEvent.type(needs.getByLabelText("Must have 2"), "Works with outside clients");
  await userEvent.click(form.getByRole("button", { name: "Save version 4" }));
  await waitFor(() => {
    expect(network.sent(SAVE)[0]?.body).toMatchObject({
      mustHaves: { values: ["Bills clients every month", "Works with outside clients"], why: null },
    });
  });
});
