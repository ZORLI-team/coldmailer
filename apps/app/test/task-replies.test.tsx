// Replies as tasks (CR-185) on the screens: what switching a type
// off does, the short reply of a slow answer, the types that belong to replies, and why the product cancelled a
// task, from a scripted network.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Schemas } from "@ce/client";
import { ACCESS } from "./fixtures/attributes.ts";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";
import {
  access,
  AGENT_WORK,
  agentWork,
  AT,
  detail,
  LOOK_UP,
  MAKE,
  REVIEW,
  TASK,
  taskRoutes,
  taskType,
  TYPES,
} from "./fixtures/tasks.ts";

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

const SAVE = `PUT ${API}/v1/settings/agent_work`;
const LABEL = "Short reply when an answer takes long";

const readReply = (change: Partial<Schemas.TaskType> = {}) =>
  taskType({
    ...{ id: MAKE, key: "read_reply", name: "Read a reply", addable: false, needed: ["label"] },
    fields: [
      {
        name: "label",
        label: "Label",
        kind: "choice",
        required: true,
        source: false,
        options: ["Interested", "Unsubscribe"],
      },
      { name: "note", label: "Note", kind: "text", required: false, source: false },
    ],
    ...change,
  });
const withReplies = () =>
  json(200, { items: [taskType(), readReply()], next: null, nextCursor: null });

describe("switching off a type of the product's own work", () => {
  const SWITCH = `PATCH ${API}/v1/task-types/${MAKE}`;

  it("CR-186 says what happens without agents, and that they do it again", async () => {
    let now = readReply();
    const network = installNetwork(
      taskRoutes({
        [TYPES]: () => json(200, { items: [now], next: null, nextCursor: null }),
        [SWITCH]: () => json(200, (now = readReply({ on: !now.on }))),
      }),
    );
    renderAppAt("/settings/task-types");
    await userEvent.click(await screen.findByRole("switch", { name: "On: Read a reply" }));
    await screen.findByText(
      "Read a reply is off. A person picks what each new reply means, in the inbox.",
    );
    await userEvent.click(
      await screen.findByRole("switch", { name: "On: Read a reply", checked: false }),
    );
    await screen.findByText("Read a reply is on. Agents do this step again.");
    expect(network.sent(SWITCH).map((each) => each.body)).toMatchObject([
      { on: false },
      { on: true },
    ]);
  });
});

describe("the short reply when an answer takes long", () => {
  it("CR-185 is written once, and taken away by emptying it", async () => {
    let now = agentWork(null, 3);
    const network = installNetwork(
      taskRoutes({
        [AGENT_WORK]: () => json(200, now),
        [SAVE]: () => {
          now = now.setting.version === 3 ? agentWork("Working on it.", 4) : agentWork(null, 5);
          return json(200, now);
        },
      }),
    );
    renderAppAt("/settings/task-types");
    await userEvent.type(await screen.findByRole("textbox", { name: LABEL }), "Working on it.");
    await userEvent.click(screen.getByRole("button", { name: "Save the short reply" }));
    await screen.findByText("Saved.");
    expect(network.sent(SAVE)[0]?.body).toEqual({
      value: { holdingReply: "Working on it." },
      version: 3,
    });
    const text = await screen.findByDisplayValue("Working on it.");
    expect(await violations()).toEqual([]);
    await userEvent.clear(text);
    await userEvent.click(screen.getByRole("button", { name: "Save the short reply" }));
    await screen.findByText("No short reply goes out.");
    expect(network.sent(SAVE)[1]?.body).toMatchObject({ value: { holdingReply: null } });
  });

  it("CR-185 says so when someone else changed it first, and shows what is true", async () => {
    let now = agentWork(null);
    installNetwork(
      taskRoutes({
        [AGENT_WORK]: () => json(200, now),
        [SAVE]: () => {
          now = agentWork("Theirs.", 2);
          return apiError(409, "resource.conflict");
        },
      }),
    );
    renderAppAt("/settings/task-types");
    await userEvent.type(await screen.findByRole("textbox", { name: LABEL }), "Mine.");
    await userEvent.click(screen.getByRole("button", { name: "Save the short reply" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(await screen.findByDisplayValue("Theirs.")).toBeTruthy();
  });

  it("CR-185 is not asked of someone who may not change settings", async () => {
    installNetwork(taskRoutes({ [ACCESS]: () => access("offers.update") }));
    renderAppAt("/settings/task-types");
    await screen.findByRole("switch", { name: "On: Look something up" });
    expect(screen.queryByRole("textbox", { name: LABEL })).toBeNull();
  });
});

describe("a task a rule suggests", () => {
  const ACCEPT = `POST ${API}/v1/tasks/${REVIEW}/decision`;
  const suggested = (over: Partial<Schemas.TaskDetail> = {}) =>
    detail({
      ...{ status: "blocked", blockedReason: "suggested", agent: null, answers: {} },
      rule: { id: "trl_1", name: "Find someone else" },
      ...over,
    });

  it("CR-185 starts when a person says yes, and names the rule", async () => {
    const network = installNetwork(
      taskRoutes({ [TASK]: () => json(200, suggested()), [ACCEPT]: () => json(200, detail()) }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    const sheet = within(await screen.findByRole("dialog"));
    expect(await sheet.findByText("Nothing happens until you say yes.")).toBeTruthy();
    expect(sheet.getByRole("link", { name: "Find someone else" }).getAttribute("href")).toBe(
      "/settings/task-rules/trl_1",
    );
    expect(sheet.getByRole("button", { name: "No, drop it" })).toBeTruthy();
    await userEvent.click(sheet.getByRole("button", { name: "Yes, and open next" }));
    await screen.findByText("It is in the list now.");
    expect(network.sent(ACCEPT)[0]?.body).toMatchObject({ action: "accept", version: 4 });
  });

  it("CR-185 one whose day has not come says when it starts", async () => {
    const later = suggested({ blockedReason: "not_yet", group: "waiting", retryAt: AT });
    installNetwork(taskRoutes({ [TASK]: () => json(200, later) }));
    renderAppAt(`/tasks?task=${REVIEW}`);
    expect(
      await screen.findByText(/It starts on .*, unless they answer before then\./),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try now" })).toBeTruthy();
  });
});

describe("the types about replies", () => {
  it("CR-185 are not offered when a person adds a task", async () => {
    installNetwork(taskRoutes({ [TYPES]: withReplies }));
    renderAppAt("/tasks");
    await userEvent.click(await screen.findByRole("button", { name: "Add a task" }));
    const form = within(await screen.findByRole("form", { name: "Add a task" }));
    expect(form.getByRole("combobox", { name: "Type" }).textContent).toBe("Look something up");
    Element.prototype.hasPointerCapture = () => false;
    await userEvent.click(form.getByRole("combobox", { name: "Type" }));
    expect((await screen.findAllByRole("option")).map((each) => each.textContent)).toEqual([
      "Look something up",
    ]);
  });

  it("CR-185 keep the fields the product acts on, and let the rest change", async () => {
    installNetwork(taskRoutes({ [TYPES]: withReplies }));
    renderAppAt(`/settings/task-types/${MAKE}`);
    const label = within(await screen.findByRole("group", { name: "Field 1: Label" }));
    expect(label.getByText(/keeps its kind and choices/)).toBeTruthy();
    expect(label.getByRole("combobox", { name: "Kind" })).toHaveProperty("disabled", true);
    expect(label.getByRole("checkbox", { name: "Required" })).toHaveProperty("disabled", true);
    expect(label.queryByRole("button", { name: "Remove field 1" })).toBeNull();
    const note = within(screen.getByRole("group", { name: "Field 2: Note" }));
    expect(note.getByRole("combobox", { name: "Kind" })).toHaveProperty("disabled", false);
    expect(note.getByRole("button", { name: "Remove field 2" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-185 switching one off says who does that step instead", async () => {
    const CHANGE = `PATCH ${API}/v1/task-types/${MAKE}`;
    installNetwork(
      taskRoutes({ [TYPES]: withReplies, [CHANGE]: () => json(200, readReply({ on: false })) }),
    );
    renderAppAt("/settings/task-types");
    await userEvent.click(await screen.findByRole("switch", { name: "On: Read a reply" }));
    await screen.findByText(
      "Read a reply is off. A person picks what each new reply means, in the inbox.",
    );
  });
});

describe("what happened to a task about a reply", () => {
  it("CR-185 the history says why it was late and why it was cancelled", async () => {
    const line = (version: number, kind: Schemas.TaskHistoryLine["kind"], data: object | null) => ({
      ...{ version, kind, attempt: 0, agent: null, userId: null, note: null },
      ...{ failed: false, answers: null, at: AT, data: data as Record<string, never> | null },
    });
    installNetwork(
      taskRoutes({
        [TASK]: () =>
          json(
            200,
            detail({
              type: { id: LOOK_UP, name: "Read a reply", version: 1 },
              status: "cancelled",
              group: "done",
              history: [line(1, "late", null), line(2, "cancelled", { why: "wrote_again" })],
            }),
          ),
      }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    const log = within(await screen.findByRole("list", { name: "History" }));
    expect(log.getByText("The app cancelled it")).toBeTruthy();
    expect(log.getByText("The prospect wrote again. A new task has the new message.")).toBeTruthy();
    expect(log.getByText(/so people were told/)).toBeTruthy();
  });
});
