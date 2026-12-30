// CR-255: Settings: Goals. The ready-made goals and the workspace's own, a
// new one for anything outreach is for, and archiving; from a scripted network.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS, access } from "./fixtures/attributes.ts";
import {
  API,
  apiError,
  installNetwork,
  json,
  readyRoutes,
  type Routes,
} from "./fixtures/fake-api.ts";
import { goalRoutes, podcast, READY } from "./fixtures/goals.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import { offer, OFFER_ID, offerRoutes, OFFER } from "./fixtures/offers.ts";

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

const routes = (extra: Routes = {}, permissions = ["offers.update"]): Routes => ({
  ...readyRoutes(),
  ...goalRoutes([...READY, podcast()]),
  [ACCESS]: access(permissions),
  ...extra,
});
const put = (key: string) => `PUT ${API}/v1/goals/${key}`;

describe("settings: goals", () => {
  it("CR-255 lists the ready-made goals and the workspace's own, with what counts as a win", async () => {
    installNetwork(routes());
    renderAppAt("/settings/goals");
    const list = within(await screen.findByRole("list", { name: "Goals in use" }));
    expect(list.getAllByRole("listitem")).toHaveLength(READY.length + 1);
    expect(list.getByText("We want a partnership with them.")).toBeTruthy();
    expect(list.getByText(/Wins: Recording booked, The episode is out/)).toBeTruthy();
    await screen.findByRole("link", { name: "New goal" });
    expect(await violations()).toEqual([]);
  });

  it("CR-255 a goal for anything else is made, with a win an agent checks and a fact to keep", async () => {
    const network = installNetwork(
      routes({ [put("podcast_guest_2")]: () => json(200, podcast({ key: "podcast_guest_2" })) }),
    );
    renderAppAt("/settings/goals/new");
    const form = within(await screen.findByRole("form", { name: "Add the goal" }));
    await userEvent.type(form.getByLabelText("Name"), "Podcast guest");
    await userEvent.type(form.getByLabelText("We want"), "them to have us on their show");
    await userEvent.click(form.getByRole("button", { name: "Add the goal" }));
    // Nothing is sent while something is missing, and what is missing is marked.
    expect(form.getAllByText("Fill this in.")).toHaveLength(2);
    await userEvent.type(
      form.getByLabelText("What makes someone right for it"),
      "They take guests",
    );
    await userEvent.type(form.getByLabelText("What happened"), "The episode is out");
    await userEvent.click(form.getByLabelText("An agent can check that it is true"));
    await userEvent.type(form.getByLabelText("How to check it"), "Open their show's page.");
    await userEvent.clear(form.getByLabelText("Days between two looks"));
    await userEvent.type(form.getByLabelText("Days between two looks"), "14");
    await userEvent.click(form.getByRole("button", { name: "Add a fact" }));
    const fact = within(form.getByRole("group", { name: "Fact 1" }));
    await userEvent.type(fact.getByLabelText("Name"), "Show page");
    await userEvent.type(fact.getByLabelText("What it is, and how emails use it"), "Their show.");
    expect(await violations()).toEqual([]);
    await userEvent.click(form.getByRole("button", { name: "Add the goal" }));
    await waitFor(() => {
      expect(currentPath()).toBe("/settings/goals");
    });
    // `podcast_guest` is taken, so the new goal does not write over it.
    expect(network.sent(put("podcast_guest_2"))[0]?.body).toEqual({
      name: "Podcast guest",
      sells: false,
      want: "them to have us on their show",
      lookFor: "They take guests",
      wins: [
        {
          key: "the_episode_is_out",
          name: "The episode is out",
          check: "Open their show's page.",
          checkEveryDays: 14,
        },
      ],
      keeps: [
        {
          key: "show_page",
          title: "Show page",
          description: "Their show.",
          appliesTo: "contact",
          valueType: "text",
        },
      ],
    });
  });

  it("CR-255 changing a goal keeps its wins' keys", async () => {
    const network = installNetwork(routes({ [put("podcast_guest")]: () => json(200, podcast()) }));
    renderAppAt("/settings/goals/podcast_guest");
    const form = within(await screen.findByRole("form", { name: "Save" }));
    const first = within(form.getByRole("group", { name: "Win 1" }));
    await userEvent.clear(first.getByLabelText("What happened"));
    await userEvent.type(first.getByLabelText("What happened"), "We have a date");
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(network.sent(put("podcast_guest"))[0]?.body).toMatchObject({
        wins: [{ key: "booked", name: "We have a date", check: null }, { key: "live" }],
      });
    });
  });

  it("CR-255 a goal is archived and restored; a refusal is said", async () => {
    const network = installNetwork(
      routes({
        ...goalRoutes(READY, [podcast({ archivedAt: 1 })]),
        [`POST ${API}/v1/goals/affiliate/archive`]: () => json(200, READY[4]),
        [`POST ${API}/v1/goals/podcast_guest/restore`]: () => apiError(422, "goal.too_many"),
      }),
    );
    renderAppAt("/settings/goals");
    await userEvent.click(await screen.findByRole("button", { name: "Archive Affiliate" }));
    await screen.findByText("Archived Affiliate. Offers that have it keep it.");
    expect(network.sent(`POST ${API}/v1/goals/affiliate/archive`)).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Restore Podcast guest" }));
    await screen.findByText(/the most goals it may/);
  });

  it("CR-255 a role that may not change goals reads them only, and an unknown goal says so", async () => {
    installNetwork(routes({}, []));
    const { unmount } = renderAppAt("/settings/goals");
    await screen.findByText("You can read these. An Owner or Admin can change them.");
    expect(screen.queryByRole("button", { name: /^Archive/ })).toBeNull();
    unmount();
    renderAppAt("/settings/goals/nothing_here");
    await screen.findByText("This goal is not there any more. Go back to the list.");
  });

  it("CR-255 an offer with an archived goal of the workspace's own names it", async () => {
    installNetwork(
      offerRoutes({
        ...goalRoutes(READY, [podcast({ archivedAt: 1 })]),
        [OFFER]: () => json(200, offer({ goal: "podcast_guest" })),
      }),
    );
    renderAppAt(`/offers/${OFFER_ID}`);
    const goal = await screen.findByRole("combobox", { name: "What you want from people" });
    await waitFor(() => {
      expect(goal.textContent).toBe("Podcast guest");
    });
    // It does not sell, so the form asks what they do.
    expect(screen.getByLabelText("What you ask them to do")).toBeTruthy();
  });
});
