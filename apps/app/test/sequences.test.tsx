// T-040: the sequence screens (F-032 screens: Campaign sequence) in jsdom:
// the list and its empty and error states (CL-UI-04); writing a sequence
// (version 1); editing one into a new version while running enrolments keep
// theirs, and reading an earlier version (AC-F032-4); the AI slots each step
// uses; and the send window in each prospect's time zone, and changing it
// (AC-F032-1). The enrolments are in sequence-enrolments.test.tsx.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { campaignRoutes } from "./fixtures/campaigns.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  CREATE,
  LIST,
  SAVE,
  SAVE_WINDOW,
  SEQUENCE_ID,
  sequence,
  sequenceRoutes,
  STEPS_V2,
  VERSION_1,
  windowSetting,
} from "./fixtures/sequences.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const PATH = `/sequences/${SEQUENCE_ID}`;

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

async function editor() {
  return within(await screen.findByRole("form", { name: "Sequence" }));
}

function step(number: number) {
  return within(screen.getByRole("listitem", { name: `Step ${String(number)}` }));
}

describe("the sequences list", () => {
  it("AC-F032-4 lists the sequences with their current version, and opens one", async () => {
    installNetwork(sequenceRoutes());
    renderAppAt("/sequences");
    const table = await screen.findByRole("table", {
      name: "Sequences and their current versions",
    });
    const row = within(table).getByRole("row", { name: /Agency finance leads/ });
    expect(within(row).getByText("Version 2")).toBeTruthy();
    expect(await violations()).toEqual([]);
    await userEvent.click(within(row).getByRole("link", { name: "Agency finance leads" }));
    await screen.findByRole("heading", { level: 1, name: "Agency finance leads" });
    expect(currentPath()).toBe(PATH);
  });

  it("CL-UI-04 shows the empty state, and a problem the API reports", async () => {
    const network = installNetwork(
      sequenceRoutes({ [LIST]: () => json(200, { items: [], next: null, nextCursor: null }) }),
    );
    renderAppAt("/sequences");
    expect(await screen.findByRole("heading", { name: "No sequences yet" })).toBeTruthy();
    network.routes[LIST] = () => apiError(403, "auth.forbidden");
    renderAppAt("/sequences");
    expect(
      await screen.findByText(
        "Your role cannot change sequences or enrol contacts. Ask a workspace admin.",
      ),
    ).toBeTruthy();
  });
});

describe("the navigation", () => {
  it("AC-F015-5 Campaigns opens the campaigns directly and is marked current there (CR-057, T-053)", async () => {
    installNetwork(campaignRoutes());
    renderAppAt("/inbox");
    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    await userEvent.click(nav.getByRole("link", { name: "Campaigns" }));
    await screen.findByRole("heading", { level: 1, name: "Campaigns" });
    expect(currentPath()).toBe("/campaigns");
    expect(nav.getByRole("link", { name: "Campaigns" }).getAttribute("aria-current")).toBe("page");
    expect(nav.getByRole("link", { name: "Mailboxes" }).getAttribute("href")).toBe("/mailboxes");
  });
});

describe("writing and editing a sequence", () => {
  it("AC-F032-4 writes a new sequence as version 1, asking for what is missing first", async () => {
    const network = installNetwork(
      sequenceRoutes({ [CREATE]: () => json(201, sequence({ version: 1, stepsVersion: 1 })) }),
    );
    renderAppAt("/sequences/new");
    const form = await editor();
    await userEvent.click(form.getByRole("button", { name: "Save sequence" }));
    expect(form.getByText("Give the sequence a name.")).toBeTruthy();
    expect(form.getByText("The first email needs a subject.")).toBeTruthy();
    expect(network.sent(CREATE)).toHaveLength(0);

    await userEvent.type(form.getByLabelText("Name"), "Agency finance leads");
    await userEvent.type(form.getByLabelText("Subject"), "Reminders for {{{{company}}");
    await userEvent.type(form.getByLabelText("Email"), "Hi {{{{first_name}}, {{{{ai:opener}}");
    expect(step(1).getByText("first name")).toBeTruthy();
    expect(step(1).getByText("opener, by AI")).toBeTruthy();
    await userEvent.click(form.getByRole("button", { name: "Add a step" }));
    await userEvent.type(step(2).getByLabelText("Email"), "Following up.");
    await userEvent.click(form.getByRole("button", { name: "Save sequence" }));
    await waitFor(() => {
      expect(network.sent(CREATE)[0]?.body).toEqual({
        name: "Agency finance leads",
        steps: [
          {
            delayDays: 0,
            subject: "Reminders for {{company}}",
            body: "Hi {{first_name}}, {{ai:opener}}",
          },
          { delayDays: 1, subject: null, body: "Following up." },
        ],
      });
    });
    await waitFor(() => {
      expect(currentPath()).toBe(PATH);
    });
  });

  it("CR-123 UI-13 CR-129 Add a fill-in puts a fill-in in from a menu, shown as a chip, and the help names no braces", async () => {
    installNetwork(sequenceRoutes());
    renderAppAt("/sequences/new");
    const form = await editor();
    expect(form.queryByText(/\{\{/)).toBeNull();
    await userEvent.type(form.getByLabelText("Email"), "Hi");
    await userEvent.click(
      form.getByRole("button", { name: "Add a fill-in to the email of step 1" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "first name" }));
    expect(form.getByLabelText("Email")).toHaveProperty("value", "Hi {{first_name}}");
    await userEvent.click(form.getByRole("button", { name: "Add a fill-in to the subject" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "subject, by AI" }));
    expect(form.getByLabelText("Subject")).toHaveProperty("value", "{{ai:subject}}");
    expect(step(1).getByText("first name")).toBeTruthy();
    expect(step(1).getByText("subject, by AI")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-197 a later email offers a text written for each person; the first one does not", async () => {
    installNetwork(sequenceRoutes());
    renderAppAt(PATH);
    const form = await editor();
    const add = (number: number) =>
      form.getByRole("button", { name: `Add a fill-in to the email of step ${String(number)}` });
    await userEvent.click(add(1));
    await screen.findByRole("menuitem", { name: "opener, by AI" });
    expect(screen.queryByRole("menuitem", { name: "follow up 1, by AI" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(add(2));
    await userEvent.click(await screen.findByRole("menuitem", { name: "follow up 1, by AI" }));
    expect(step(2).getByText("follow up 1, by AI")).toBeTruthy();
  });

  it("AC-F032-4 an edit is saved as the next version; running enrolments keep theirs", async () => {
    const network = installNetwork(
      sequenceRoutes({ [SAVE]: () => json(200, sequence({ version: 3, stepsVersion: 3 })) }),
    );
    renderAppAt(PATH);
    const form = await editor();
    expect(
      screen.getByText(
        "Version 2, 3 steps. New enrolments use this version; running ones keep theirs.",
      ),
    ).toBeTruthy();
    expect(step(2).getByText("Day 3, reply in the same thread")).toBeTruthy();
    expect(step(3).getByText("Day 7, reply in the same thread")).toBeTruthy();
    expect(step(1).getByText("proof point, by AI")).toBeTruthy();
    const wait = step(3).getByLabelText("Days to wait with no reply");
    await userEvent.clear(wait);
    await userEvent.type(wait, "5");
    await userEvent.click(form.getByRole("button", { name: "Save as version 3" }));
    await waitFor(() => {
      expect(network.sent(SAVE)[0]?.body).toMatchObject({
        name: "Agency finance leads",
        version: 2,
        steps: [
          { delayDays: 0, subject: STEPS_V2[0]?.subject },
          { delayDays: 3, subject: null },
          { delayDays: 5, subject: null, body: STEPS_V2[2]?.body },
        ],
      });
    });
    expect(
      await screen.findByText("Saved as version 3. Running enrolments keep version 2."),
    ).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("AC-F032-4 a stale edit says someone saved a newer version", async () => {
    installNetwork(sequenceRoutes({ [SAVE]: () => apiError(409, "sequence.version_changed") }));
    renderAppAt(PATH);
    const form = await editor();
    await userEvent.type(step(2).getByLabelText("Email"), " Thanks.");
    await userEvent.click(form.getByRole("button", { name: "Save as version 3" }));
    expect(
      await screen.findByText(/Someone saved a newer version while you were editing/),
    ).toBeTruthy();
  });

  it("AC-F032-4 reads an earlier version, without editing it", async () => {
    installNetwork(
      sequenceRoutes({
        [VERSION_1]: () =>
          json(
            200,
            sequence({
              stepsVersion: 1,
              steps: [STEPS_V2[0], { ...STEPS_V2[1], delayDays: 4 }],
            }),
          ),
      }),
    );
    renderAppAt(PATH);
    await editor();
    const picker = screen.getByRole("combobox", { name: "Version to show" });
    picker.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("option", { name: "Version 1" }));
    expect(await screen.findByText("You are looking at version 1.")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Sequence" })).toBeNull();
    expect(screen.getByText("Day 4, reply in the same thread")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Back to version 2" }));
    expect(await screen.findByRole("form", { name: "Sequence" })).toBeTruthy();
  });
});

describe("sending rules", () => {
  it("AC-F032-1 shows the send window in each prospect's time zone, and changes it", async () => {
    const network = installNetwork(
      sequenceRoutes({ [SAVE_WINDOW]: () => json(200, windowSetting(1)) }),
    );
    renderAppAt(PATH);
    const rules = await screen.findByRole("region", { name: "Sending rules" });
    expect(
      await within(rules).findByText(
        "Monday to Friday, 08:00 to 17:30 in each prospect's time zone",
      ),
    ).toBeTruthy();
    // CR-145: a saved sequence sets each step's own tracking beside its rules.
    expect(within(rules).getByText("Tracking per step")).toBeTruthy();
    await userEvent.click(within(rules).getByRole("button", { name: "Change window" }));
    const form = within(within(rules).getByRole("form", { name: "Send window" }));
    await userEvent.click(form.getByRole("button", { name: "Fri", pressed: true }));
    await userEvent.click(form.getByRole("button", { name: "Save window" }));
    await waitFor(() => {
      expect(network.sent(SAVE_WINDOW)[0]?.body).toEqual({
        value: { days: ["mon", "tue", "wed", "thu"], start: "08:00", end: "17:30" },
        version: 0,
      });
    });
  });
});
