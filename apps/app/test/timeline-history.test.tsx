// CR-133 in the app: the company's timeline says what someone removed (what
// we told them, a note, who is who, a name not yet a contact), each
// attribute change with the value before, and what was cleared, with when
// and who ("by you" for the viewer).
import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_COMPANY, accountRoutes, TIMELINE } from "./fixtures/account.ts";
import { companyRoutes } from "./fixtures/companies.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const AT = Date.UTC(2026, 10, 20, 10);
const base = (seq: number, by = "u1") => ({
  key: `hist:${String(seq).padStart(12, "0")}`,
  at: AT - seq * 1_000,
  threadId: null,
  by,
});
const QUOTE = { key: "price_quote_currency", title: "Quote currency" };

function history() {
  return {
    items: [
      {
        ...base(1),
        type: "attribute_cleared",
        attribute: QUOTE,
        on: "Copperleaf",
        previous: "EUR",
      },
      {
        ...base(2, "usr_colleague"),
        type: "attribute_set",
        attribute: QUOTE,
        on: "Copperleaf",
        value: "EUR",
        previous: "USD",
      },
      {
        ...base(3),
        type: "commitment_removed",
        threadId: "thr_01JD0000000000000000000001",
        kind: "price",
        text: "The Team plan is $49 per user per month.",
        to: "Raj Patel",
      },
      {
        ...base(4),
        type: "note_removed",
        noteId: "acn_01JD0000000000000000000001",
        version: 2,
        text: "Ana signs off on new tools.",
      },
      {
        ...base(5),
        type: "relationship_removed",
        kind: "introduced_by",
        person: "Ana Lee",
        related: "Raj Patel",
      },
      { ...base(6), type: "introduction_removed", name: "James", introducedBy: "Raj Patel" },
    ],
    next: null,
    nextCursor: null,
  };
}

describe("removals and earlier values on the timeline", () => {
  it("CR-133 each removal, change and clear says what it was, before and after, and who", async () => {
    installNetwork(companyRoutes(accountRoutes({ [TIMELINE]: () => json(200, history()) })));
    renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
    const section = within(
      (await screen.findByRole("heading", { name: "Timeline" })).closest("section") as HTMLElement,
    );
    expect(
      await section.findByText("Quote currency on Copperleaf cleared (it was EUR)"),
    ).toBeTruthy();
    const items = section.getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toHaveLength(6);
    expect(items[0]).toContain("by you");
    expect(items[1]).toContain("Quote currency on Copperleaf changed from USD to EUR");
    expect(items[1]).toContain("by someone here");
    expect(items[2]).toContain(
      "Removed what we told Raj Patel: The Team plan is $49 per user per month.",
    );
    expect(items[3]).toContain("Note removed (version 2): Ana signs off on new tools.");
    expect(items[4]).toContain("Removed: Raj Patel introduced Ana Lee");
    expect(items[5]).toContain("Removed James, whom Raj Patel named");
    // A removal read from a conversation still links to it.
    expect(
      within(section.getAllByRole("listitem")[2] as HTMLElement).getByRole("link", {
        name: "Open the conversation",
      }),
    ).toBeTruthy();
  });
});
