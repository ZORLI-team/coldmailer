// CR-185: Settings, Rules: the list with what each rule does and did, writing
// one with steps that wait for each other, and removing one, from a scripted
// network.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS } from "./fixtures/attributes.ts";
import { CAMPAIGN_ID } from "./fixtures/campaigns.ts";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, setSdk } from "./fixtures/sdk.ts";
import {
  CHANGE_RULE,
  CREATE_RULE,
  quietRule,
  rule,
  RULE,
  ruleRoutes,
  RULES,
} from "./fixtures/task-rules.ts";
import { access, LOOK_UP, MAKE, taskType, TYPES } from "./fixtures/tasks.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

// jsdom has no pointer capture; the select asks for it on a click.
for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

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

type Scope = Pick<typeof screen, "getByRole">;
async function choose(within_: Scope, name: string, option: string): Promise<void> {
  await userEvent.click(within_.getByRole("combobox", { name }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("the list of rules", () => {
  it("CR-185 says in plain words when each runs, what it adds and what came of it", async () => {
    installNetwork(ruleRoutes());
    renderAppAt("/settings/task-rules");
    const list = within(await screen.findByRole("list", { name: "Rules" }));
    expect(
      list.getByText(
        "When a reply asks to see something and is labelled Interested or Question. Adds 2 tasks.",
      ),
    ).toBeTruthy();
    expect(list.getByText(/its earlier tasks there are not finished\. 2 of 20 runs/)).toBeTruthy();
    expect(
      list.getByText(
        "When nobody answered for 5 days after the last email. Adds 1 task. Asks you first.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Rules", current: "page" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-185 switches a rule off with the version that was read", async () => {
    let on = true;
    const network = installNetwork(
      ruleRoutes({
        [RULES]: () =>
          json(200, { items: [rule({ on }), quietRule], next: null, nextCursor: null }),
        [CHANGE_RULE]: () => {
          on = false;
          return json(200, rule({ on }));
        },
      }),
    );
    renderAppAt("/settings/task-rules");
    const name = "On: Make what they ask to see";
    await userEvent.click(await screen.findByRole("switch", { name }));
    await screen.findByText("Make what they ask to see is off. Tasks it added stay.");
    expect(network.sent(CHANGE_RULE)[0]?.body).toEqual({ version: 3, on: false });
    expect(await screen.findByRole("switch", { name, checked: false })).toBeTruthy();
  });

  it("CR-185 someone who may not change rules reads them, with no switches", async () => {
    installNetwork(ruleRoutes({ [ACCESS]: () => access("resources.read") }));
    renderAppAt("/settings/task-rules");
    await screen.findByText("Your role can read rules but not change them.");
    await screen.findByRole("list", { name: "Rules" });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("link", { name: "Add a rule" })).toBeNull();
  });
});

describe("writing a rule", () => {
  it("CR-185 adds one with a second step for a teammate that waits for the first", async () => {
    const workspace = "aaaaaaaaaaaaaaaaaaaaaaaa";
    const noor = { _id: "u2", name: "Noor Haddad", email: "noor@example.com" };
    setSdk({ members: [{ _id: "m2", workspace, user: noor, role: "Member" }] });
    const network = installNetwork(ruleRoutes({ [CREATE_RULE]: () => json(201, rule()) }));
    renderAppAt("/settings/task-rules/new");
    const add = await screen.findByRole("button", { name: "Add the rule" });
    await userEvent.click(add);
    expect(screen.getByText("Some boxes still need you. They are marked.")).toBeTruthy();
    expect(screen.getAllByText("Fill this in.")).toHaveLength(3);

    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Show a sample");
    await userEvent.click(screen.getByRole("checkbox", { name: "Interested" }));
    const first = within(screen.getByRole("group", { name: "Step 1" }));
    await choose(first, "Task type", "Make something");
    await userEvent.type(first.getByRole("textbox", { name: "Title" }), "Make a sample");
    await userEvent.click(screen.getByRole("button", { name: "Add a step" }));
    const second = within(screen.getByRole("group", { name: "Step 2" }));
    await choose(second, "Task type", "Look something up");
    await choose(second, "Who does it", "Noor Haddad");
    await userEvent.type(second.getByRole("textbox", { name: "Title" }), "Check it");
    await userEvent.click(second.getByRole("checkbox", { name: "Step 1: Make a sample" }));
    expect(await violations()).toEqual([]);

    await userEvent.click(add);
    await waitFor(() => {
      expect(network.sent(CREATE_RULE)).toHaveLength(1);
    });
    expect(network.sent(CREATE_RULE)[0]?.body).toMatchObject({
      on: true,
      start: "reply_labelled",
      labels: ["Interested"],
      answerWaitsHours: null,
      steps: [
        { typeId: MAKE, title: "Make a sample", after: [], userId: null },
        { typeId: LOOK_UP, title: "Check it", after: [0], userId: "u2" },
      ],
    });
  });

  it("CR-185 a step moved above the one it waited for waits no longer", async () => {
    const network = installNetwork(ruleRoutes({ [CHANGE_RULE]: () => json(200, rule()) }));
    renderAppAt(`/settings/task-rules/${RULE}`);
    await userEvent.click(await screen.findByRole("button", { name: "Move up: step 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved. It applies from the next thing that happens.");
    expect(network.sent(CHANGE_RULE)[0]?.body).toMatchObject({
      version: 3,
      campaignIds: [CAMPAIGN_ID],
      answerWaitsHours: 24,
      steps: [
        { title: "Check it", after: [] },
        { title: "Make what {person} asked to see", after: [] },
      ],
    });
  });

  it("CR-185 another start asks only for what fits it, and numbers are checked", async () => {
    const network = installNetwork(ruleRoutes({ [CHANGE_RULE]: () => json(200, rule()) }));
    renderAppAt(`/settings/task-rules/${RULE}`);
    await screen.findByRole("checkbox", { name: "Interested" });
    await choose(screen, "What starts it", "Nobody answers");
    expect(screen.queryByRole("checkbox", { name: "Interested" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /The answer to the reply waits/ })).toBeNull();
    const days = screen.getByRole("textbox", { name: "Days without an answer" });
    await userEvent.clear(days);
    await userEvent.type(days, "90");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("A whole number from 1 to 60.")).toBeTruthy();
    await userEvent.clear(days);
    await userEvent.type(days, "10");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(network.sent(CHANGE_RULE)).toHaveLength(1);
    });
    expect(network.sent(CHANGE_RULE)[0]?.body).toMatchObject({
      ...{ start: "no_answer", waitDays: 10, labels: [], wantsToSee: false },
      answerWaitsHours: null,
    });
  });

  it("CR-185 says when a rule needs agents to read the replies", async () => {
    const off = taskType({ key: "read_reply", name: "Read a reply", on: false });
    installNetwork(
      ruleRoutes({
        [TYPES]: () => json(200, { items: [taskType(), off], next: null, nextCursor: null }),
      }),
    );
    renderAppAt(`/settings/task-rules/${RULE}`);
    await screen.findByText("This works only while agents read and answer replies.");
    await userEvent.click(screen.getByRole("checkbox", { name: /They ask to see something/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /The answer to the reply waits/ }));
    expect(screen.queryByText("This works only while agents read and answer replies.")).toBeNull();
  });

  it("CR-185 a refusal says what to do, and what was written stays", async () => {
    installNetwork(ruleRoutes({ [CHANGE_RULE]: () => apiError(409, "task_rule.changed") }));
    renderAppAt(`/settings/task-rules/${RULE}`);
    const name = await screen.findByRole("textbox", { name: "Name" });
    await userEvent.type(name, " now");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText(/Someone changed this rule while you had it open/);
    expect(name).toHaveProperty("value", "Make what they ask to see now");
  });

  it("CR-185 removes a rule after asking", async () => {
    const network = installNetwork(ruleRoutes({ [CHANGE_RULE]: () => json(200, rule()) }));
    renderAppAt(`/settings/task-rules/${RULE}`);
    await userEvent.click(await screen.findByRole("button", { name: "Remove the rule" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/The tasks it added stay/)).toBeTruthy();
    await userEvent.click(dialog.getByRole("button", { name: "Remove the rule" }));
    await screen.findByText("Make what they ask to see is removed.");
    expect(network.sent(CHANGE_RULE)[0]?.body).toEqual({ version: 3, remove: true });
  });

  it("CR-185 a rule that is gone says so", async () => {
    installNetwork(
      ruleRoutes({ [RULES]: () => json(200, { items: [], next: null, nextCursor: null }) }),
    );
    renderAppAt(`/settings/task-rules/${RULE}`);
    expect(await screen.findByText("This rule was removed.")).toBeTruthy();
  });
});
