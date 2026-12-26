/** The rules that add tasks as the API answers them (CR-185), beside the Tasks screen's fixtures. */
import type { Schemas } from "@ce/client";
import { CAMPAIGN_ID, CAMPAIGNS, campaignSummary } from "./campaigns.ts";
import { API, json, type Routes } from "./fake-api.ts";
import { LIST as PERSONAS, summary } from "./personas.ts";
import { AT, idFor, LOOK_UP, MAKE, taskRoutes } from "./tasks.ts";

export const RULE = idFor("trl", "1");
const QUIET = idFor("trl", "2");
export const RULES = `GET ${API}/v1/task-rules`;
export const CREATE_RULE = `POST ${API}/v1/task-rules`;
export const CHANGE_RULE = `PATCH ${API}/v1/task-rules/${RULE}`;

const step = (change: Partial<Schemas.TaskRuleStep> = {}): Schemas.TaskRuleStep => ({
  typeId: MAKE,
  title: "Make what {person} asked to see",
  details: "Read the reply, then make it.",
  after: [],
  userId: null,
  forProspect: true,
  ...change,
});

export function rule(change: Partial<Schemas.TaskRule> = {}): Schemas.TaskRule {
  return {
    id: RULE,
    key: "make_what_they_ask_for",
    name: "Make what they ask to see",
    start: "reply_labelled",
    labels: ["Interested", "Question"],
    wantsToSee: true,
    personaIds: [],
    campaignIds: [CAMPAIGN_ID],
    steps: [step(), step({ typeId: LOOK_UP, title: "Check it", after: [0], forProspect: false })],
    askFirst: false,
    perDay: 20,
    waitDays: 7,
    answerWaitsHours: 24,
    version: 3,
    on: true,
    changedBy: "u1",
    changedAt: AT,
    today: 2,
    last: { outcome: "already_open", at: AT },
    ...change,
  };
}

export const quietRule = rule({
  ...{ id: QUIET, key: "find_someone_else", name: "Find someone else", start: "no_answer" },
  ...{ labels: [], wantsToSee: false, campaignIds: [], answerWaitsHours: null, waitDays: 5 },
  ...{ steps: [step({ typeId: LOOK_UP })], askFirst: true, on: false, today: 0, last: null },
});

export const ruleRoutes = (extra: Routes = {}): Routes =>
  taskRoutes({
    [RULES]: () => json(200, { items: [rule(), quietRule], next: null, nextCursor: null }),
    [PERSONAS]: () => json(200, { items: [summary()], next: null, nextCursor: null }),
    [CAMPAIGNS]: () => json(200, { items: [campaignSummary()], next: null, nextCursor: null }),
    ...extra,
  });
