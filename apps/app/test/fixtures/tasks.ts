/** Tasks, task types and agents as the API answers them (CR-185), for the Tasks screen's tests. */
import type { Schemas } from "@ce/client";
import { ACCESS } from "./attributes.ts";
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

const ULID = "01KF9ThzscsGcSp1p6QQJctg3f".toUpperCase().replace(/[ILOU]/g, "0");
export const idFor = (prefix: string, last: string) => `${prefix}_${ULID.slice(0, 25)}${last}`;

export const LOOK_UP = idFor("tty", "1");
export const MAKE = idFor("tty", "2");
export const REVIEW = idFor("tsk", "1");
export const ASKING = idFor("tsk", "2");
export const COMPANY = idFor("co", "1");
const RESEARCHER = { id: idFor("wrk", "1"), name: "Claude" };

export const AT = Date.UTC(2026, 11, 20, 9, 30);

export function task(change: Partial<Schemas.Task> = {}): Schemas.Task {
  return {
    id: REVIEW,
    type: { id: LOOK_UP, name: "Look something up", version: 1 },
    title: "Find the team size of Copperleaf",
    status: "review",
    group: "needs_you",
    blockedReason: null,
    priority: "normal",
    dueAt: null,
    companyId: COMPANY,
    contactId: null,
    threadId: null,
    tools: [],
    needsApproval: true,
    forProspect: false,
    agent: RESEARCHER,
    userId: null,
    waitsFor: [],
    heldUntil: null,
    retryAt: null,
    attempt: 1,
    failures: 0,
    skipped: null,
    agentNote: null,
    version: 4,
    createdBy: "u1",
    createdByAgent: false,
    createdAt: AT,
    updatedAt: AT,
    finishedAt: null,
    ...change,
  };
}

const line = (change: Partial<Schemas.TaskHistoryLine>): Schemas.TaskHistoryLine => ({
  version: 1,
  kind: "created",
  attempt: 0,
  agent: null,
  userId: null,
  note: null,
  failed: false,
  answers: null,
  data: null,
  at: AT,
  ...change,
});

export function detail(change: Partial<Schemas.TaskDetail> = {}): Schemas.TaskDetail {
  return {
    ...task(change),
    details: "How many people work there today?",
    guide: "1. Open the company's own site.\n2. Quote the words.",
    fields: [
      { name: "size", label: "Team size", kind: "number", required: true, source: true },
      { name: "page", label: "Careers page", kind: "link", required: false, source: false },
      {
        name: "offices",
        label: "Offices",
        kind: "table",
        required: false,
        source: false,
        options: ["City", "People"],
      },
      { name: "hiring", label: "Hiring now", kind: "yes_no", required: false, source: false },
      { name: "notes", label: "Notes", kind: "text", required: false, source: false, maxWords: 20 },
    ],
    answers: {
      size: {
        value: 42,
        sourceUrl: "https://www.copperleaf.example/about",
        quote: "We are a team of 42",
        checked: true,
      },
      page: { value: "javascript:alert(1)", sourceUrl: null, quote: null, checked: false },
      offices: {
        value: [{ City: "Leeds", People: 30 }],
        sourceUrl: null,
        quote: null,
        checked: null,
      },
      hiring: { value: null, sourceUrl: null, quote: null, checked: null },
    },
    personNote: null,
    neededBy: [],
    rule: null,
    suggestion: null,
    history: [
      line({ userId: "u1" }),
      line({ version: 2, kind: "taken", attempt: 1, agent: RESEARCHER }),
      line({
        version: 3,
        kind: "needs_fixing",
        attempt: 1,
        agent: RESEARCHER,
        data: { fields: ["size: quote_not_on_page"] },
      }),
      line({ version: 4, kind: "submitted", attempt: 1, agent: RESEARCHER }),
    ],
    ...change,
  };
}

export const asking = task({
  id: ASKING,
  title: "Make a sample for Northwind",
  status: "blocked",
  blockedReason: "info_missing",
  agentNote: "Which template do you want?",
  version: 7,
});

export function taskType(change: Partial<Schemas.TaskType> = {}): Schemas.TaskType {
  return {
    id: LOOK_UP,
    key: "look_something_up",
    name: "Look something up",
    description: "Find facts on public pages, each with its source.",
    guide: "1. Search.\n2. Quote.",
    fields: [
      {
        name: "answer",
        label: "Answer",
        kind: "text",
        required: true,
        source: true,
        maxWords: 100,
      },
    ],
    tools: [],
    approval: "if_shared",
    priority: "normal",
    holdMinutes: 30,
    paid: false,
    small: true,
    version: 1,
    on: true,
    addable: true,
    needed: [],
    changedBy: "u1",
    changedAt: AT,
    ...change,
  };
}

export const agents = (change: Partial<Schemas.TaskAgents["pauses"]> = {}): Schemas.TaskAgents => ({
  items: [
    {
      ...RESEARCHER,
      userId: "u1",
      tools: ["web"],
      typeIds: null,
      state: "working",
      pausedAt: null,
      pausedBy: null,
      lastSeenAt: AT,
      scheduled: false,
      tasks: [{ id: idFor("tsk", "3"), title: "Research Harbor Labs", takenAt: AT }],
      doneToday: 3,
      sentBackToday: 1,
    },
    {
      id: idFor("wrk", "2"),
      name: "ChatGPT",
      userId: "u2",
      tools: [],
      typeIds: [MAKE],
      state: "paused",
      pausedAt: AT,
      pausedBy: null,
      lastSeenAt: AT,
      scheduled: false,
      tasks: [],
      doneToday: 0,
      sentBackToday: 5,
    },
  ],
  pauses: { workspace: false, types: [], people: [], ...change },
  connected: true,
  waiting: 0,
  lastScheduledAt: null,
});

export const listKey = (query: string) => `GET ${API}/v1/tasks?${query}`;
export const NEEDS_YOU = listKey("group=needs_you");
export const SUMMARY = `GET ${API}/v1/tasks/summary`;
export const TASK = `GET ${API}/v1/tasks/${REVIEW}`;
export const DECIDE = `POST ${API}/v1/tasks/${REVIEW}/decision`;
export const FINISH = `POST ${API}/v1/tasks/${REVIEW}/finish`;
export const TYPES = `GET ${API}/v1/task-types`;
/** The versions of a type, as its page reads them. */
export const versionsOf = (typeId: string) => `GET ${API}/v1/task-types/${typeId}/versions`;
export const AGENTS = `GET ${API}/v1/task-agents`;
export const AGENT_WORK = `GET ${API}/v1/settings/agent_work`;
export const PAUSE = `POST ${API}/v1/task-agents/pause`;

export const access = (...permissions: string[]) =>
  json(200, { access: { role: "Member", isOwner: false, permissions } });

/** The short reply of a slow answer, as the settings route answers it. */
export const agentWork = (holdingReply: string | null = null, version = 1) => ({
  setting: {
    ...{ section: "agent_work", value: { holdingReply }, version },
    ...{ updatedAt: null, updatedBy: null },
  },
});

/** A workspace with two tasks that need a person, two types and two agents; an owner looks. */
export function taskRoutes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [ACCESS]: () => json(200, { access: { role: "Owner", isOwner: true, permissions: [] } }),
    [SUMMARY]: () => json(200, { needsYou: 2, inProgress: 1, waiting: 60, done: 0 }),
    [NEEDS_YOU]: () => json(200, { items: [task(), asking], next: null, nextCursor: null }),
    [TASK]: () => json(200, detail()),
    [TYPES]: () =>
      json(200, {
        items: [taskType(), taskType({ id: MAKE, name: "Make something", approval: "always" })],
        next: null,
        nextCursor: null,
      }),
    [versionsOf(LOOK_UP)]: () => json(200, { items: [], next: null, nextCursor: null }),
    [versionsOf(MAKE)]: () => json(200, { items: [], next: null, nextCursor: null }),
    [AGENTS]: () => json(200, agents()),
    [AGENT_WORK]: () => json(200, agentWork()),
    ...extra,
  };
}
