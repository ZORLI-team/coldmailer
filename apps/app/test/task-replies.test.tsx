// Replies as tasks (CR-185) on the screens: the switch that gives replies to
// agents, the types that belong to replies, and why the product cancelled a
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
const SWITCH = "On: Agents read and answer replies";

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
const withReplies = () => json(200, { items: [taskType(), readReply()], next: null });

describe("who does the replies", () => {
  it("CR-185 gives replies to agents, and back, with the version that was read", async () => {
    let now = agentWork(false, 3);
    const network = installNetwork(
      taskRoutes({
        [AGENT_WORK]: () => json(200, now),
        [SAVE]: () => json(200, (now = agentWork(true, 4))),
      }),
    );
    renderAppAt("/settings/task-types");
    const part = within(await screen.findByRole("region", { name: "Replies" }));
    await part.findByText(/The built-in AI reads replies/);
    await userEvent.click(part.getByRole("switch", { name: SWITCH }));
    await screen.findByText("New replies are tasks for your agents.");
    await part.findByText(/Every answer waits in the inbox for a person's approval/);
    expect(network.sent(SAVE)[0]?.body).toEqual({ value: { replies: true }, version: 3 });
    expect(await violations()).toEqual([]);
  });

  it("CR-185 says so when someone else changed it first, and shows what is true", async () => {
    let replies = false;
    installNetwork(
      taskRoutes({
        [AGENT_WORK]: () => json(200, agentWork(replies)),
        [SAVE]: () => {
          replies = true;
          return apiError(409, "resource.conflict");
        },
      }),
    );
    renderAppAt("/settings/task-types");
    await userEvent.click(await screen.findByRole("switch", { name: SWITCH }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(await screen.findByRole("switch", { name: SWITCH, checked: true })).toBeTruthy();
  });

  it("CR-185 someone who may not change settings reads who does it, with no switch", async () => {
    installNetwork(taskRoutes({ [ACCESS]: () => access("offers.update") }));
    renderAppAt("/settings/task-types");
    await screen.findByText(/The built-in AI reads replies/);
    await screen.findByRole("switch", { name: "On: Look something up" });
    expect(screen.queryByRole("switch", { name: SWITCH })).toBeNull();
  });
});

describe("who does the research", () => {
  it("CR-185 gives research to agents, and leaves who does the replies as it is", async () => {
    const { setting } = agentWork(true, 5);
    let now = { setting };
    const network = installNetwork(
      taskRoutes({
        [AGENT_WORK]: () => json(200, now),
        [SAVE]: () => {
          now = {
            setting: { ...setting, value: { replies: true, research: true } as never, version: 6 },
          };
          return json(200, now);
        },
      }),
    );
    renderAppAt("/settings/task-types");
    const part = within(await screen.findByRole("region", { name: "Research and first emails" }));
    await part.findByText(/The built-in AI researches companies/);
    await userEvent.click(
      part.getByRole("switch", { name: "On: Agents research companies and write first emails" }),
    );
    await screen.findByText("New research and first emails are tasks for your agents.");
    await part.findByText(/Every quote is checked/);
    expect(network.sent(SAVE)[0]?.body).toEqual({
      value: { replies: true, research: true },
      version: 5,
    });
    expect(await violations()).toEqual([]);
  });
});

describe("the short reply when an answer takes long", () => {
  const holding = (holdingReply: string | null, version = 3) => {
    const { setting } = agentWork(true, version);
    return json(200, { setting: { ...setting, value: { replies: true, holdingReply } } });
  };
  const LABEL = "Short reply when an answer takes long";

  it("CR-185 is written once, and taken away by emptying it", async () => {
    let now: string | null = null;
    const network = installNetwork(
      taskRoutes({
        [AGENT_WORK]: () => holding(now),
        [SAVE]: () => {
          now = now === null ? "Working on it." : null;
          return holding(now);
        },
      }),
    );
    renderAppAt("/settings/task-types");
    await userEvent.type(await screen.findByRole("textbox", { name: LABEL }), "Working on it.");
    await userEvent.click(screen.getByRole("button", { name: "Save the short reply" }));
    await screen.findByText("Saved.");
    expect(network.sent(SAVE)[0]?.body).toEqual({
      value: { replies: true, holdingReply: "Working on it." },
      version: 3,
    });
    const text = await screen.findByDisplayValue("Working on it.");
    await userEvent.clear(text);
    await userEvent.click(screen.getByRole("button", { name: "Save the short reply" }));
    await screen.findByText("No short reply goes out.");
    expect(network.sent(SAVE)[1]?.body).toMatchObject({ value: { holdingReply: null } });
  });

  it("CR-185 is not asked for while the built-in AI answers", async () => {
    installNetwork(taskRoutes());
    renderAppAt("/settings/task-types");
    await screen.findByText(/The built-in AI reads replies/);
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
    await userEvent.click(sheet.getByRole("button", { name: "Yes, do it" }));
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
    await screen.findByText("Read a reply is off. The built-in AI does this step again.");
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
