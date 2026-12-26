// The do-not-contact list (F-042, AC-F042-3): domains added from a CSV, and
// a removal that asks first (CR-139), from a scripted network.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { campaignRoutes, DNC, DNC_IMPORT } from "./fixtures/campaigns.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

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

describe("the do-not-contact list", () => {
  it("AC-F042-3 the do-not-contact list adds domains from a CSV", async () => {
    const network = installNetwork(
      campaignRoutes({
        [DNC_IMPORT]: () => json(200, { added: 2, alreadyListed: 1, invalid: 0, personal: 0 }),
      }),
    );
    renderAppAt("/campaigns/do-not-contact");
    const table = await screen.findByRole("table", { name: "Do-not-contact domains" });
    expect(within(table).getByText("orbitalpr.example")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Domains or a CSV"), "domain\nacme.example");
    await userEvent.click(screen.getByRole("button", { name: "Add to the list" }));
    await screen.findByText("2 added, 1 already listed, 0 not a domain");
    expect(network.sent(DNC_IMPORT)[0]?.body).toEqual({
      csv: "domain\nacme.example",
      source: "csv",
    });
    expect(network.sent(DNC)).not.toHaveLength(0);
    expect(await violations()).toEqual([]);
  });

  it("CR-139 removing a do-not-contact domain asks first, and Cancel removes nothing", async () => {
    const REMOVE = `DELETE ${API}/v1/campaigns/do-not-contact/orbitalpr.example`;
    const network = installNetwork(campaignRoutes({ [REMOVE]: () => json(204, null) }));
    renderAppAt("/campaigns/do-not-contact");
    await userEvent.click(await screen.findByRole("button", { name: "Remove orbitalpr.example" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Remove orbitalpr.example from do-not-contact?",
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(network.sent(REMOVE)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Remove orbitalpr.example" }));
    await userEvent.click(await screen.findByRole("button", { name: "Remove domain" }));
    await waitFor(() => {
      expect(network.sent(REMOVE)).toHaveLength(1);
    });
  });

  it("CR-164 one person is added by address, after a warning that it cannot be undone", async () => {
    const PERSON = `POST ${API}/v1/campaigns/do-not-contact/addresses`;
    const network = installNetwork(
      campaignRoutes({ [PERSON]: () => json(200, { suppressed: true }) }),
    );
    renderAppAt("/campaigns/do-not-contact");
    const field = await screen.findByLabelText<HTMLInputElement>("One person's email address");
    await userEvent.type(field, "ana@freemail.example");
    const add = screen.getByRole("button", { name: "Never email this person" });
    await userEvent.click(add);
    const dialog = within(
      await screen.findByRole("dialog", { name: "Never email ana@freemail.example again?" }),
    );
    expect(dialog.getByText(/This cannot be undone\./)).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(network.sent(PERSON)).toEqual([]);
    await userEvent.click(add);
    await userEvent.click(await screen.findByRole("button", { name: "Never email them" }));
    await screen.findByText("They will not be emailed again.");
    expect(network.sent(PERSON)[0]?.body).toEqual({ email: "ana@freemail.example" });
    expect(field.value).toBe("");
  });
});
