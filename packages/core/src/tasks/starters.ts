/**
 * The task types every workspace starts with (CR-185): starting values, not
 * rules. A workspace changes them, switches them off or adds its own, and
 * no code depends on their words. Of the types about replies (`replies.ts`)
 * and companies (`research.ts`) the product reads a few fields, which stay.
 */
import { TASK_HOLD_MINUTES, TASK_PAID_HOLD_MINUTES } from "../constants/index.ts";
import type { TaskField } from "./form.ts";
import type { TaskTypeContent } from "./kinds.ts";
import { FIRST_EMAIL_TASK_TYPES } from "./first-email.ts";
import { IMPROVE_TASK_TYPES } from "./improve.ts";
import { REPLY_TASK_TYPES } from "./replies.ts";
import { RESEARCH_TASK_TYPES } from "./research.ts";
import { WIN_TASK_TYPES } from "./wins.ts";

export interface StarterTaskType {
  /** Stays the same whatever the workspace renames it to. */
  readonly key: string;
  readonly content: TaskTypeContent;
  /**
   * Set when the product adds these tasks itself and acts on their result:
   * the fields it reads. A workspace may change everything else.
   */
  readonly reads?: readonly string[];
}

export const STARTER_TASK_TYPES: readonly StarterTaskType[] = Object.freeze([
  {
    key: "make_something",
    content: {
      name: "Make something",
      description:
        "Make something for a company or person with one of your tools, such as a sample, a demo or a page, and return its link.",
      guide: [
        "1. Read the details: what to make, for whom, and with which template or tool.",
        "2. Check that the tool is connected. If it is not, give the task back with the reason tool_missing.",
        "3. If the task already has a link, continue from it. Never make a second one.",
        "4. Make it. Use only facts from the task or from the company's own pages.",
        "5. Save the link at once, before anything else.",
        "6. Open the link and check that it shows what was asked. Then finish the task.",
      ].join("\n"),
      fields: [
        {
          name: "link",
          label: "Link",
          kind: "link",
          required: true,
          source: false,
          help: "A link that anyone can open without signing in.",
        },
        {
          name: "title",
          label: "Title",
          kind: "text",
          required: true,
          source: false,
          help: "What it is, in a few plain words.",
        },
        {
          name: "notes",
          label: "Notes",
          kind: "text",
          required: false,
          source: false,
          help: "Anything the person who approves it should know.",
        },
      ],
      tools: [],
      approval: "always",
      priority: "normal",
      holdMinutes: TASK_PAID_HOLD_MINUTES,
      paid: true,
      small: false,
    },
  },
  {
    key: "look_something_up",
    content: {
      name: "Look something up",
      description: "Find a fact about a company, a person or a market, and say where it is from.",
      guide: [
        "1. Read the question and the fields to fill in.",
        "2. Search public pages. Start with the company's own site.",
        "3. Fill in each field. For each fact, give the page and words copied exactly from it.",
        "4. Mark a field as not found when you cannot find it. Never guess.",
        "5. Finish the task.",
      ].join("\n"),
      fields: [
        {
          name: "answer",
          label: "Answer",
          kind: "text",
          required: true,
          source: true,
          help: "The answer in one or two sentences.",
        },
      ],
      tools: [],
      approval: "if_shared",
      priority: "normal",
      holdMinutes: TASK_HOLD_MINUTES,
      paid: false,
      small: true,
    },
  },
  ...REPLY_TASK_TYPES,
  ...RESEARCH_TASK_TYPES,
  ...FIRST_EMAIL_TASK_TYPES,
  ...IMPROVE_TASK_TYPES,
  ...WIN_TASK_TYPES,
]);

/** The fields of the type with this key that the product reads; none for a type it does not act on. */
export function fieldsReadOf(key: string): readonly TaskField[] {
  const starter = STARTER_TASK_TYPES.find((type) => type.key === key);
  return starter?.content.fields.filter(({ name }) => starter.reads?.includes(name) === true) ?? [];
}

/** Whether the product adds the tasks of this type itself, so nobody adds one by hand. */
export const addedByProduct = (key: string): boolean => fieldsReadOf(key).length > 0;
