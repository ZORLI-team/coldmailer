/**
 * The ready-made rules every workspace starts with, all switched off
 * (CR-185): starting values a person changes or leaves. They use only the
 * two general task types, so they fit whatever the workspace sells.
 */
import {
  TASK_RULE_ANSWER_WAIT_HOURS,
  TASK_RULE_PER_DAY,
  TASK_RULE_WAIT_DAYS,
} from "../constants/index.ts";
import type { TaskRuleContent, TaskRuleStep } from "./rules.ts";

/** A step that names its type by the starter type's key. */
type StarterStep = Omit<TaskRuleStep, "typeId"> & { readonly type: string };
export interface StarterTaskRule {
  /** Stays the same whatever the workspace renames it to. */
  readonly key: string;
  readonly content: Omit<TaskRuleContent, "steps"> & { readonly steps: readonly StarterStep[] };
}

const step = (type: string, title: string, details: string, forProspect = false): StarterStep => ({
  ...{ type, title, details, forProspect },
  after: [],
  userId: null,
});

const rule = (
  key: string,
  content: Pick<TaskRuleContent, "name" | "start"> & Partial<TaskRuleContent>,
  steps: readonly StarterStep[],
): StarterTaskRule => ({
  key,
  content: {
    labels: [],
    wantsToSee: false,
    personaIds: [],
    campaignIds: [],
    askFirst: false,
    perDay: TASK_RULE_PER_DAY,
    waitDays: TASK_RULE_WAIT_DAYS,
    answerWaitsHours: null,
    ...content,
    steps: [...steps],
  },
});

export const STARTER_TASK_RULES: readonly StarterTaskRule[] = Object.freeze([
  rule(
    "make_what_they_ask_for",
    {
      name: "Make what they ask to see",
      start: "reply_labelled",
      labels: ["Interested", "Meeting request", "Question"],
      wantsToSee: true,
      answerWaitsHours: TASK_RULE_ANSWER_WAIT_HOURS,
    },
    [
      step(
        "make_something",
        "Make what {person} asked to see",
        "{person} at {company} asked to see something. Read their reply, then make what they ask for, for their company.",
        true,
      ),
    ],
  ),
  rule(
    "find_the_answer",
    {
      name: "Find the answer to a question",
      start: "reply_labelled",
      labels: ["Question"],
      answerWaitsHours: TASK_RULE_ANSWER_WAIT_HOURS,
    },
    [
      step(
        "look_something_up",
        "Find what {person} asked",
        "Read the reply from {person} at {company}, and find the facts that answer their questions. The answer to them is written from what you find.",
      ),
    ],
  ),
  rule(
    "find_the_right_person",
    {
      name: "Find the right person",
      start: "reply_labelled",
      labels: ["Wrong person", "Referral"],
    },
    [
      step(
        "look_something_up",
        "Find the right person at {company}",
        "{person} said that someone else is the right person. Read their reply, and find the name, the role and a page that names them.",
      ),
    ],
  ),
  rule(
    "check_before_follow_up",
    { name: "Look again before following up", start: "follow_up_due" },
    [
      step(
        "look_something_up",
        "Look for news at {company}",
        "Today is the day to write to {person} again. Find what changed at {company} since the last email, such as news, new people or a new page, that gives a reason to write.",
      ),
    ],
  ),
  rule("prepare_a_meeting", { name: "Prepare for a meeting", start: "meeting_booked" }, [
    step(
      "look_something_up",
      "Prepare for the meeting with {person}",
      "{person} at {company} booked a meeting for {date}. Sum up what the company does, what we wrote to each other, and three questions to ask.",
    ),
  ]),
  rule(
    "find_someone_else",
    { name: "Find someone else when nobody answers", start: "no_answer", askFirst: true },
    [
      step(
        "look_something_up",
        "Find someone else at {company}",
        "{person} did not answer any email. Find another person at {company} with a fitting role, and a page that names them.",
      ),
    ],
  ),
]);
