// CR-141: a persona's site signal rules in jsdom. The editor offers each
// signal as not used, required, ruled out or a boost, and saves them with
// the next version; an earlier version shows them read only.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { json } from "./fixtures/fake-api.ts";
import { installNetwork } from "./fixtures/fake-api.ts";
import { persona, PERSONA_ID, personaRoutes, SAVE, VERSION_1 } from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { openTab } from "./fixtures/tabs.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

async function choose(group: Pick<typeof screen, "getByRole">, signal: string, use: string) {
  group.getByRole("combobox", { name: signal }).focus();
  await userEvent.keyboard("{Enter}");
  await userEvent.click(await screen.findByRole("option", { name: use }));
}

describe("a persona's site signals", () => {
  it("CR-141 the editor sets each signal as required, ruled out or a boost, and saves them with the next version", async () => {
    const network = installNetwork(
      personaRoutes({ [SAVE]: () => json(200, persona({ version: 4, contentVersion: 4 })) }),
    );
    renderAppAt(`/personas/${PERSONA_ID}?tab=signals`);
    const form = within(await screen.findByRole("form", { name: "Persona" }));
    const signals = within(form.getByRole("group", { name: "Site signals" }));
    expect(signals.getByRole("combobox", { name: "Has a Google Ads tag" }).textContent).toBe(
      "Not used",
    );
    expect(await violations()).toEqual([]);
    await choose(signals, "Has a Google Ads tag", "Required");
    await choose(signals, "Takes bookings online", "Ruled out");
    await choose(signals, "Has live chat on the site", "Boost");
    await userEvent.click(signals.getByRole("button", { name: "Add why" }));
    await userEvent.type(signals.getByLabelText("Why"), "Ad spend without booking leaks money.");
    await userEvent.click(form.getByRole("button", { name: "Save version 4" }));
    await waitFor(() => {
      expect(network.sent(SAVE)).toHaveLength(1);
    });
    expect(network.sent(SAVE)[0]?.body).toMatchObject({
      siteSignals: {
        required: ["google_ads"],
        excluded: ["online_booking"],
        boosted: ["live_chat"],
        why: "Ad spend without booking leaks money.",
      },
    });
  });

  it("CR-141 an earlier version shows its rules read only", async () => {
    installNetwork(
      personaRoutes({
        [VERSION_1]: () =>
          json(
            200,
            persona({
              contentVersion: 1,
              siteSignals: {
                required: ["google_ads"],
                excluded: [],
                boosted: ["hiring_board"],
                why: null,
              },
            }),
          ),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}?tab=signals`);
    await screen.findByRole("form", { name: "Persona" });
    await openTab("Versions");
    await userEvent.click(await screen.findByRole("combobox", { name: "Version to show" }));
    await userEvent.click(await screen.findByRole("option", { name: "Version 1" }));
    const rules = within(await screen.findByRole("region", { name: "Site signals" }));
    expect(rules.getByText("Required: Has a Google Ads tag")).toBeTruthy();
    expect(rules.getByText("Boost: Hiring (links a job board)")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});
