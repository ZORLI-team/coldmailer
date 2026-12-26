// CR-139 (AC-F013-3): Settings shows Owners and Admins the items of members
// who left, named by their address or name, and gives one person's items to
// a member picked in a sheet.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { access, SAM, team } from "./fixtures/attributes.ts";
import { API, apiError, installNetwork, json, readyRoutes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, setSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

// Radix's select asks for pointer capture, which jsdom has not got.
for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

const ACCESS = `GET ${API}/v1/auth/access`;
const LIST = `GET ${API}/v1/ownership/transfers`;
const GIVE = `POST ${API}/v1/ownership/transfers`;
const LEAVER = "cccccccccccccccccccccccc";

function item(type: string, id: string, label: string | null) {
  return { type, id, scope: "personal", ownerId: LEAVER, state: "awaiting_transfer", label };
}

const WAITING = [
  item("mailbox", "mbx_1", "lee@example.com"),
  item("persona", "prs_1", "Founders"),
  item("offer", "off_1", null),
];

beforeEach(() => {
  resetSdk();
  setSdk({ members: team() });
});

describe("the members who left settings", () => {
  it("CR-139 lists a leaver's items and gives them to a picked member", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["ownership.manage"]),
      [LIST]: () => json(200, { items: WAITING, next: null, nextCursor: null }),
      [GIVE]: () => json(200, { fromUserId: LEAVER, toUserId: SAM, items: WAITING }),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Members who left" }));
    expect(
      await section.findByText(
        "Mailboxes: lee@example.com. Personas: Founders. Offers: one no longer found",
      ),
    ).toBeTruthy();
    await userEvent.click(section.getByRole("button", { name: "Give to…" }));
    const sheet = within(
      await screen.findByRole("dialog", { name: "Give their items to a member" }),
    );
    await userEvent.click(sheet.getByRole("combobox", { name: "New owner" }));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "You",
      "Sam Seller",
    ]);
    await userEvent.click(screen.getByRole("option", { name: "Sam Seller" }));
    await userEvent.click(sheet.getByRole("button", { name: "Give items" }));
    await waitFor(() => {
      expect(network.sent(GIVE)[0]?.body).toEqual({ fromUserId: LEAVER, toUserId: SAM });
    });
  });

  it("CR-139 says when the items were already given away", async () => {
    installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["ownership.manage"]),
      [LIST]: () => json(200, { items: WAITING, next: null, nextCursor: null }),
      [GIVE]: () => apiError(404, "ownership.not_awaiting_transfer"),
    });
    renderAppAt("/settings");
    const section = within(await screen.findByRole("region", { name: "Members who left" }));
    await userEvent.click(await section.findByRole("button", { name: "Give to…" }));
    const sheet = within(
      await screen.findByRole("dialog", { name: "Give their items to a member" }),
    );
    await userEvent.click(sheet.getByRole("combobox", { name: "New owner" }));
    await userEvent.click(await screen.findByRole("option", { name: "You" }));
    await userEvent.click(sheet.getByRole("button", { name: "Give items" }));
    expect(
      await sheet.findByText(
        "Their items were already given to someone. The list is up to date now.",
      ),
    ).toBeTruthy();
  });

  it("CR-139 shows nothing when no one who left owns anything, or without ownership.manage", async () => {
    const network = installNetwork({
      ...readyRoutes(),
      [ACCESS]: access(["settings.update"]),
      [LIST]: () => json(200, { items: WAITING, next: null, nextCursor: null }),
    });
    renderAppAt("/settings");
    await screen.findByRole("region", { name: "Sending" });
    expect(screen.queryByRole("region", { name: "Members who left" })).toBeNull();
    expect(network.sent(LIST)).toHaveLength(0);
  });
});
