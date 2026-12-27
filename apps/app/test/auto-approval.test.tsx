// CR-241: strong first emails are approved automatically by the workspace's
// checklist: its settings screen, and what Review says about it.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS, access } from "./fixtures/attributes.ts";
import {
  approvedOne,
  autoApproval,
  CHECKLIST,
  CHOICES,
  SAVE_CHECKLIST,
  TAKE_BACK,
} from "./fixtures/auto-approval.ts";
import { apiError, installNetwork, json, readyRoutes, type Routes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { ITEM, reviewItem, reviewRoutes } from "./fixtures/review.ts";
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

/** Opens the checklist; its answer is what `saved` returns at that moment. */
function openChecklist(saved: () => unknown, extra: Routes = {}) {
  const network = installNetwork({
    ...readyRoutes(),
    [CHECKLIST]: () => json(200, saved()),
    ...extra,
  });
  renderAppAt("/settings/auto-approval");
  return network;
}

const theSwitch = () => screen.findByRole("switch", { name: "Approve automatically" });

describe("Settings: automatic approval", () => {
  it("CR-241 is off at first, and shows every item, the limits and how near each campaign is", async () => {
    openChecklist(autoApproval);
    expect((await theSwitch()).getAttribute("aria-checked")).toBe("false");
    screen.getByText("Off. Every first email waits for a person in Review.");
    const always = within(screen.getByRole("region", { name: "Always checked" }));
    expect(always.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByLabelText<HTMLInputElement>("Lowest fit score").value).toBe("80");
    screen.getByText("4 of 10 emails approved in a row without a change.");
    screen.getByText("Nothing was approved automatically yet.");
    expect(await violations()).toEqual([]);
  });

  it("CR-241 turning it on saves the limits as the screen shows them", async () => {
    let saved = autoApproval();
    const network = openChecklist(() => saved, {
      [SAVE_CHECKLIST]: () => {
        saved = autoApproval({ enabled: true, minScore: 90, version: 1, approvedToday: 3 });
        return json(200, saved);
      },
    });
    const score = await screen.findByLabelText("Lowest fit score");
    await userEvent.clear(score);
    await userEvent.type(score, "90");
    await userEvent.click(await theSwitch());
    await screen.findByText("On. 3 of at most 25 approved in the last 24 hours.");
    expect(network.sent(SAVE_CHECKLIST)[0]?.body).toEqual({
      ...CHOICES,
      enabled: true,
      minScore: 90,
      version: 0,
    });
  });

  it("CR-241 a limit out of range is not turned on, and turning off never waits for it", async () => {
    let saved = autoApproval();
    const network = openChecklist(() => saved, {
      [SAVE_CHECKLIST]: () => json(200, saved),
    });
    const perDay = await screen.findByLabelText("Most approved in 24 hours");
    await userEvent.clear(perDay);
    await userEvent.type(perDay, "9999");
    await userEvent.click(await theSwitch());
    expect(network.sent(SAVE_CHECKLIST)).toHaveLength(0);
    saved = autoApproval({ enabled: true, version: 1 });
    document.body.replaceChildren();
    renderAppAt("/settings/auto-approval");
    await waitFor(async () => {
      expect((await theSwitch()).getAttribute("aria-checked")).toBe("true");
    });
    await userEvent.clear(await screen.findByLabelText("Most approved in 24 hours"));
    await userEvent.click(await theSwitch());
    await waitFor(() => {
      expect(network.sent(SAVE_CHECKLIST)[0]?.body).toEqual({ ...CHOICES, version: 1 });
    });
  });

  it("CR-241 lists what it approved, and takes back what has not been sent", async () => {
    let saved = autoApproval({ enabled: true, version: 2, unsent: 4, newest: [approvedOne] });
    const network = openChecklist(() => saved, {
      [TAKE_BACK]: () => {
        saved = autoApproval({ version: 3, unsent: 2, takingBack: true });
        return json(200, saved);
      },
    });
    const open = await screen.findByRole("link", {
      name: "Open the email to Daniel Okafor, Northwind Studio",
    });
    expect(open.getAttribute("href")).toContain(`contact=${approvedOne.contactId}`);
    await userEvent.click(
      screen.getByRole("button", { name: "Turn off and take back 4 unsent emails" }),
    );
    await screen.findByText("Emails are being taken back.");
    expect(network.sent(TAKE_BACK)[0]?.body).toEqual({ version: 2 });
    expect((await theSwitch()).getAttribute("aria-checked")).toBe("false");
  });

  it("CR-241 says when it was turned off because the person who turned it on changed", async () => {
    openChecklist(() => autoApproval({ version: 3, stopReason: "member_changed" }));
    await screen.findByText("This was turned off.");
  });

  it("CR-241 a Member sees the checklist but cannot change it", async () => {
    openChecklist(autoApproval, { [ACCESS]: access(["resources.read"]) });
    await screen.findByText("Only Owners and Admins can change these.");
    expect((await theSwitch()).matches(":disabled")).toBe(true);
  });

  it("CR-241 a change someone else saved first is refused, said, and loaded again", async () => {
    let saved = autoApproval();
    openChecklist(() => saved, {
      [SAVE_CHECKLIST]: () => {
        saved = autoApproval({ version: 1, minScore: 70 });
        return apiError(409, "resource.conflict");
      },
    });
    await userEvent.click(await theSwitch());
    await screen.findByText(/Someone else changed these settings just now/);
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLInputElement>("Lowest fit score").value).toBe("70");
    });
  });
});

describe("automatic approval on the Review screen", () => {
  const openReview = (saved: unknown, item: Record<string, unknown>, extra: Routes = {}) => {
    installNetwork(
      reviewRoutes({
        [CHECKLIST]: () => json(200, saved),
        [ITEM]: () => json(200, reviewItem(item)),
        ...extra,
      }),
    );
    renderAppAt("/review");
  };

  it("CR-241 says why the open email still waits for a person", async () => {
    openReview(autoApproval({ enabled: true, approvedToday: 2 }), {
      autoApproval: { missed: ["score", "read"] },
    });
    await screen.findByText("Why this was not approved automatically:");
    screen.getByText(/The company's fit score is below your limit\. A person has not approved/);
    await screen.findByText(/automatically: 2 of at most 25 in the last 24 hours\./);
    expect(screen.getByRole("link", { name: "See the checklist" }).getAttribute("href")).toBe(
      "/settings/auto-approval",
    );
    expect(await violations()).toEqual([]);
  });

  it("CR-241 says when the open email is about to be approved", async () => {
    openReview(autoApproval({ enabled: true }), { autoApproval: { missed: [] } });
    await screen.findByText("This meets your checklist.");
  });

  it("CR-241 a decided email says it was approved automatically", async () => {
    openReview(autoApproval({ enabled: true }), {
      review: {
        ...{ decision: "approved", reason: null, automatic: true, edited: false },
        ...{ reviewedBy: "u1", reviewedAt: 1, enrollmentId: null },
      },
    });
    await screen.findByText("Approved automatically: it met every item of your checklist.");
  });

  it("CR-241 while it is off, only someone who may change it is shown the way there", async () => {
    openReview(autoApproval(), {}, { [ACCESS]: access(["resources.read"]) });
    await screen.findByRole("heading", { level: 2, name: "Northwind Studio" });
    expect(screen.queryByRole("link", { name: "Approve strong emails automatically" })).toBeNull();
  });
});
