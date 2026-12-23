// CR-172: a shared inbox a company's site shows becomes a person's address
// only when someone chooses it and saves.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS } from "./fixtures/attributes.ts";
import { companyRoutes } from "./fixtures/companies.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

describe("someone without an address", () => {
  it("CR-172 a shared inbox becomes someone's address only when a person chooses and saves it", async () => {
    const PERSON = `PATCH ${API}/v1/contacts/ct_01JD0000000000000000000002`;
    const address = "info@copperleafdigital.example";
    const network = installNetwork(
      companyRoutes({
        [ACCESS]: () =>
          json(200, {
            access: { role: "member", isOwner: false, permissions: ["campaigns.launch"] },
          }),
        [PERSON]: () => json(200, { contact: { name: "James Holt", email: address }, email: null }),
      }),
    );
    renderAppAt("/companies/co_01JD0000000000000000000001");
    await userEvent.click(await screen.findByRole("button", { name: "Use it for James Holt" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit this person" }));
    expect(dialog.getByRole<HTMLInputElement>("textbox", { name: "Email" }).value).toBe(address);
    expect(network.sent(PERSON)).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    await screen.findByText("James Holt is saved.");
    expect(network.sent(PERSON)[0]?.body).toEqual({ email: address });
  });
});
