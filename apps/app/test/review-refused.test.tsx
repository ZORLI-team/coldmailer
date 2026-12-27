// CR-240: Review says why an address cannot be written to before anyone
// presses Approve, and a refused approval names the exact reason.
import { ApiError } from "@ce/client";
import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { problemText } from "../src/components/problem/api-problem.tsx";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { violations } from "./fixtures/home-page.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { ITEM, NORTHWIND_ID, reviewItem, reviewRoutes } from "./fixtures/review.ts";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

async function prospect(refusal: string | null) {
  const item = reviewItem();
  installNetwork(
    reviewRoutes({
      [ITEM]: () => json(200, { ...item, contact: { ...item.contact, refusal } }),
    }),
  );
  renderAppAt("/review");
  const pane = within(await screen.findByRole("region", { name: "Prospect" }));
  await pane.findByRole("button", { name: "Edit draft" });
  return pane;
}

describe("an address that cannot be written to", () => {
  it.each([
    ["not_checked", /^There is no checked address/, false],
    ["invalid", /address is invalid/, false],
    ["unchecked", /could not be checked/, false],
    ["risky", /address is risky/, true],
    ["free_mail", /free mail service/, true],
  ] as const)(
    "CR-240 %s: the reason and its fix stand in place of Approve",
    async (refusal, words, bySettings) => {
      const pane = await prospect(refusal);
      pane.getByText("This email cannot be approved yet");
      pane.getByText(words);
      expect(pane.queryByRole("button", { name: "Approve and enrol" })).toBeNull();
      const fix = pane.getByRole("link", { name: "Fix the address" });
      expect(fix.getAttribute("href")).toBe(`/companies/${NORTHWIND_ID}`);
      const settings = pane.queryByRole("link", { name: "Open the address settings" });
      expect(settings?.getAttribute("href") ?? null).toBe(
        bySettings ? "/settings/contact-finding" : null,
      );
      expect(await violations()).toEqual([]);
    },
  );

  it("CR-240 an address that may be written to keeps Approve", async () => {
    const pane = await prospect(null);
    pane.getByRole("button", { name: "Approve and enrol" });
    expect(pane.queryByText("This email cannot be approved yet")).toBeNull();
  });

  it("CR-240 a refused approval names the exact reason, or every one when none is given", () => {
    const refused = (details: Record<string, string>) =>
      problemText(
        new ApiError({
          code: "review.not_enrollable",
          kind: "permanent",
          message: "",
          status: 409,
          details,
          correlationId: null,
        }),
        "review",
      );
    expect(refused({ reason: "invalid" })).toMatch(/^This person's address is invalid/);
    expect(refused({})).toMatch(/missing, invalid, risky or at a free mail service/);
  });
});
