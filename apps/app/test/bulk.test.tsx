// CR-237: ticking rows and changing them together, what could not be changed,
// and a list that reads on by itself when its end comes into sight.
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  company,
  COMPANY_ID,
  companyRoutes,
  LIST,
  NEXT,
  NEXT_CURSOR,
} from "./fixtures/companies.ts";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { DANIEL, REJECT, reviewRoutes, RHEA, RUN } from "./fixtures/review.ts";
import { installScrolling } from "./fixtures/scrolling.ts";
import { resetSdk } from "./fixtures/sdk.ts";
import { ASKING, DECIDE, NEEDS_YOU, task, taskRoutes } from "./fixtures/tasks.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const KILN = "co_01JD0000000000000000000003";
const archiveOf = (id: string) => `POST ${API}/v1/companies/${id}/archive`;
const two = () =>
  json(200, {
    items: [company(), company({ id: KILN, name: "Kiln and Co", domain: "kilnandco.example" })],
    next: null,
    nextCursor: null,
  });

const tick = async (name: string | RegExp) => {
  await userEvent.click(await screen.findByRole("checkbox", { name }));
};
const bar = () => within(screen.getByRole("toolbar", { name: "Selected items" }));

describe("changing the ticked rows", () => {
  it("CR-237 archives every row shown, after asking once", async () => {
    const network = installNetwork(
      companyRoutes({
        [LIST]: two,
        [archiveOf(COMPANY_ID)]: () => json(200, company()),
        [archiveOf(KILN)]: () => json(200, company({ id: KILN })),
      }),
    );
    renderAppAt("/companies");
    await tick("Select all shown");
    expect(bar().getByText("2 selected")).toBeTruthy();
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map(({ id }) => id)).toEqual([]);
    await userEvent.click(bar().getByRole("button", { name: "Archive" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Archive 2 items?" }));
    expect(network.sent(archiveOf(KILN))).toHaveLength(0);
    await userEvent.click(dialog.getByRole("button", { name: "Archive" }));
    await screen.findByText("2 archived. Show archived finds them again.");
    expect(network.sent(archiveOf(COMPANY_ID))).toHaveLength(1);
    expect(network.sent(archiveOf(KILN))).toHaveLength(1);
    expect(screen.queryByRole("toolbar", { name: "Selected items" })).toBeNull();
  });

  it("CR-237 what could not be changed is named with why, and stays ticked", async () => {
    installNetwork(
      companyRoutes({
        [LIST]: two,
        [archiveOf(COMPANY_ID)]: () => json(200, company()),
        [archiveOf(KILN)]: () => apiError(403, "auth.forbidden"),
      }),
    );
    renderAppAt("/companies");
    await tick("Select all shown");
    await userEvent.click(bar().getByRole("button", { name: "Archive" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Archive" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("1 could not be changed");
    expect(alert.textContent).toContain("Kiln and Co");
    expect(bar().getByText("1 selected")).toBeTruthy();
    await userEvent.click(bar().getByRole("button", { name: "Clear" }));
    expect(screen.queryByRole("toolbar", { name: "Selected items" })).toBeNull();
  });

  it("CR-237 ticked first emails are rejected with one reason, and never approved unread", async () => {
    const other = `POST ${API}/v1/review/${RHEA}/reject`;
    const rejected = () =>
      json(200, { decision: "rejected", reason: "not_a_fit", edited: false, reviewedAt: 1 });
    const network = installNetwork(reviewRoutes({ [REJECT]: rejected, [other]: rejected }));
    renderAppAt(`/review?contact=${DANIEL}&run=${RUN}`);
    await tick(/^Select Daniel Okafor/);
    await tick(/^Select Rhea Kapoor/);
    expect(bar().queryByRole("button", { name: /Approve/ })).toBeNull();
    await userEvent.click(bar().getByRole("button", { name: /Reject/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Not a fit" }));
    const dialog = within(await screen.findByRole("dialog", { name: /^Reject 2 emails/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Reject" }));
    await waitFor(() => {
      expect(network.sent(other)[0]?.body).toEqual({ runId: RUN, reason: "not_a_fit" });
    });
    expect(network.sent(REJECT)[0]?.body).toEqual({ runId: RUN, reason: "not_a_fit" });
  });

  it("CR-237 only results no prospect will see are approved together", async () => {
    const shared = task({ id: ASKING, title: "For a prospect", forProspect: true });
    const network = installNetwork(
      taskRoutes({
        [NEEDS_YOU]: () => json(200, { items: [task(), shared], next: null, nextCursor: null }),
        [DECIDE]: () => json(200, task()),
      }),
    );
    renderAppAt("/tasks");
    await tick(/^Select Find the team size/);
    expect(screen.queryByRole("checkbox", { name: "Select For a prospect" })).toBeNull();
    await userEvent.click(bar().getByRole("button", { name: "Approve" }));
    await screen.findByText("1 approved.");
    expect(network.sent(DECIDE)[0]?.body).toEqual({ action: "approve", version: 4 });
    expect(network.sent(`POST ${API}/v1/tasks/${ASKING}/decision`)).toHaveLength(0);
  });
});

describe("a list with more pages", () => {
  it("CR-237 reads the next page when its end comes into sight, once", async () => {
    const scrolling = installScrolling();
    const network = installNetwork(
      companyRoutes({
        [LIST]: () => json(200, { items: [company()], next: NEXT_CURSOR, nextCursor: NEXT_CURSOR }),
        [NEXT]: () =>
          json(200, {
            items: [company({ id: KILN, name: "Kiln and Co" })],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt("/companies");
    await screen.findByRole("button", { name: "Show more companies" });
    expect(network.sent(NEXT)).toHaveLength(0);
    act(() => {
      scrolling.reachEnd();
      scrolling.reachEnd();
    });
    await screen.findByRole("link", { name: "Kiln and Co" });
    expect(network.sent(NEXT)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Show more companies" })).toBeNull();
  });

  it("CR-247 ticks what the filters match on the pages not read yet, too", async () => {
    const network = installNetwork(
      companyRoutes({
        [LIST]: () => json(200, { items: [company()], next: NEXT_CURSOR, nextCursor: NEXT_CURSOR }),
        [NEXT]: () =>
          json(200, {
            items: [company({ id: KILN, name: "Kiln and Co" })],
            next: null,
            nextCursor: null,
          }),
        [archiveOf(COMPANY_ID)]: () => json(200, company()),
        [archiveOf(KILN)]: () => json(200, company({ id: KILN })),
      }),
    );
    renderAppAt("/companies");
    await tick("Select all shown");
    expect(bar().getByText("1 selected")).toBeTruthy();
    await userEvent.click(
      bar().getByRole("button", { name: "Select all that match, up to 1,000" }),
    );
    await bar().findByText("2 selected");
    expect(bar().queryByRole("button", { name: /^Select all that match/ })).toBeNull();
    await userEvent.click(bar().getByRole("button", { name: "Archive" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Archive 2 items?" }));
    await userEvent.click(dialog.getByRole("button", { name: "Archive" }));
    await screen.findByText("2 archived. Show archived finds them again.");
    expect(network.sent(archiveOf(KILN))).toHaveLength(1);
  });
});
