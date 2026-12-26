// CR-123 FLOW-9: archiving an offer, persona, sequence or company from its
// screen. Archive asks first in the confirm dialog, then archives; one still
// in use is refused with the reason; the list's Show archived lists the
// archived ones, and an archived one offers Restore.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { LIST, offer, OFFER_ID, offerRoutes, summary } from "./fixtures/offers.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

beforeEach(() => {
  resetSdk();
});

const ARCHIVE = `POST ${API}/v1/offers/${OFFER_ID}/archive`;
const RESTORE = `POST ${API}/v1/offers/${OFFER_ID}/restore`;
const ARCHIVED_LIST = `${LIST}?archived=true`;
const NOW = 1_795_000_000_000;

describe("archiving an offer", () => {
  it("CR-123 FLOW-9 Archive asks first in the confirm dialog, then archives", async () => {
    const network = installNetwork(
      offerRoutes({
        [ARCHIVE]: () => json(200, { kind: "offer", id: OFFER_ID, archivedAt: NOW }),
      }),
    );
    renderAppAt(`/offers/${OFFER_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Archive" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Archive InvoiceBot?" }));
    expect(dialog.getByText(/restore it any time from Show archived/)).toBeTruthy();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(network.sent(ARCHIVE)).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: "Archive" }));
    const again = within(await screen.findByRole("dialog"));
    await userEvent.click(again.getByRole("button", { name: "Archive" }));
    await screen.findByText("InvoiceBot archived. Show archived finds it again.");
    expect(network.sent(ARCHIVE)).toHaveLength(1);
  });

  it("CR-123 FLOW-9 an offer a campaign still uses is refused with the reason", async () => {
    installNetwork(
      offerRoutes({
        [ARCHIVE]: () => apiError(409, "archive.in_use", { reason: "campaign" }),
      }),
    );
    renderAppAt(`/offers/${OFFER_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Archive" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Archive" }));
    expect(
      await screen.findByText(
        "A campaign that is not archived still uses it. Archive that campaign first.",
      ),
    ).toBeTruthy();
  });

  it("CR-123 FLOW-9 Show archived lists the archived offers, and an archived one offers Restore", async () => {
    const network = installNetwork(
      offerRoutes({
        [ARCHIVED_LIST]: () =>
          json(200, {
            items: [summary({ name: "Old offer", archivedAt: NOW })],
            next: null,
            nextCursor: null,
          }),
        [`GET ${API}/v1/offers/${OFFER_ID}`]: () => json(200, offer({ archivedAt: NOW })),
        [RESTORE]: () => json(200, { kind: "offer", id: OFFER_ID, archivedAt: null }),
      }),
    );
    renderAppAt("/offers");
    await screen.findByRole("link", { name: "InvoiceBot" });
    await userEvent.click(screen.getByRole("button", { name: "Show archived" }));
    await userEvent.click(await screen.findByRole("link", { name: "Old offer" }));
    await userEvent.click(await screen.findByRole("button", { name: "Restore" }));
    await screen.findByText("InvoiceBot restored.");
    expect(network.sent(RESTORE)).toHaveLength(1);
  });

  it("CR-225 a refused Restore says why, in the app's words", async () => {
    installNetwork(
      offerRoutes({
        [`GET ${API}/v1/offers/${OFFER_ID}`]: () => json(200, offer({ archivedAt: NOW })),
        [RESTORE]: () => apiError(403, "auth.forbidden", {}, "The API's own English."),
      }),
    );
    renderAppAt(`/offers/${OFFER_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Restore" }));
    await screen.findByText("Not restored");
    expect(screen.queryByText("The API's own English.")).toBeNull();
  });
});
