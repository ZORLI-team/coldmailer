/** Request and answer schemas of `/v1/goals` (CR-255). */
import {
  ATTRIBUTE_DESCRIPTION_MAX_CHARACTERS,
  ATTRIBUTE_KEY_MAX_CHARACTERS,
  ATTRIBUTE_TITLE_MAX_CHARACTERS,
  GOAL_KEEPS_MAX,
  GOAL_NAME_MAX_CHARACTERS,
  GOAL_TEXT_MAX_CHARACTERS,
  GOAL_WINS_MAX,
  WIN_CHECK_DAYS_MAX,
} from "@ce/core/constants";
import { KEEP_TARGETS, KEEP_TYPES } from "@ce/core/goals";
import { z } from "@hono/zod-openapi";
import { archivedQuery } from "../../archiving/query.ts";

/** Lower snake_case, as an attribute's key. */
const KEY = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
export const keySchema = z
  .string()
  .max(ATTRIBUTE_KEY_MAX_CHARACTERS)
  .regex(KEY, "Lower snake_case: words of a-z and 0-9 joined by _");

const name = z.string().trim().min(1).max(GOAL_NAME_MAX_CHARACTERS);
const text = z.string().trim().min(1).max(GOAL_TEXT_MAX_CHARACTERS);

const differ = (items: readonly { key: string }[]) =>
  new Set(items.map(({ key }) => key)).size === items.length;

const winSchema = z
  .strictObject({
    key: keySchema.openapi({
      description: "What wins are recorded under, such as `link_live`. Keep it when you reword.",
    }),
    name: name.openapi({ description: "What happened, such as `The link is live`." }),
    check: text.nullable().openapi({
      description:
        "How an agent finds out that it is true: which page to open and what it must show. Null when only a person can say.",
    }),
    checkEveryDays: z.number().int().min(1).max(WIN_CHECK_DAYS_MAX).nullable().openapi({
      description: "Days between two looks while it is not true yet; null without a `check`.",
    }),
  })
  .refine((win) => (win.check === null) === (win.checkEveryDays === null), {
    error: "a win has both a check and its days, or neither",
    path: ["checkEveryDays"],
  })
  .openapi("GoalWin");

const keepSchema = z
  .strictObject({
    key: keySchema.openapi({ description: "The attribute's key, such as `article_url`." }),
    title: z.string().trim().min(1).max(ATTRIBUTE_TITLE_MAX_CHARACTERS),
    description: z.string().trim().min(1).max(ATTRIBUTE_DESCRIPTION_MAX_CHARACTERS).openapi({
      description: "What it is and how emails should use it.",
    }),
    appliesTo: z.enum(KEEP_TARGETS).openapi({
      description: "Whether each `company` or each `contact` (a person there) has one.",
    }),
    valueType: z.enum(KEEP_TYPES),
  })
  .openapi("GoalKeep");

const content = {
  name: name.openapi({ description: "A short name people see: `Podcast guests`." }),
  sells: z.boolean().openapi({
    description: "Whether emails for it sell. False: they never pitch the product to the reader.",
  }),
  want: text.openapi({
    description:
      "What we want, as the end of `We want ...`: `them to invite us as a guest on their podcast`.",
  }),
  lookFor: text.openapi({
    description: "What makes a company or person right for it: what research looks for.",
  }),
  wins: z
    .array(winSchema)
    .max(GOAL_WINS_MAX)
    .refine(differ, "each win has its own key")
    .openapi({ description: "What counts as a win, in the order it happens." }),
  keeps: z
    .array(keepSchema)
    .max(GOAL_KEEPS_MAX)
    .refine(
      (keeps) => differ(keeps.map(({ appliesTo, key }) => ({ key: `${appliesTo}.${key}` }))),
      "each thing to keep has its own key",
    )
    .openapi({
      description:
        "What research finds out and keeps about each company or person, as attributes that later emails read.",
    }),
};

export const goalInputSchema = z.strictObject(content).openapi("GoalInput");

export const goalSchema = z
  .object({
    key: z.string(),
    ...content,
    ready: z.boolean().openapi({ description: "Whether it is a ready-made goal, unchanged." }),
    archivedAt: z.number().int().nullable(),
    changedBy: z.string().nullable(),
    changedAt: z.number().int().nullable(),
  })
  .openapi("Goal");

export const goalPageSchema = z
  .object({ items: z.array(goalSchema), next: z.null() })
  .openapi("GoalPage");

export const goalParamsSchema = z.object({
  goal: keySchema.openapi({ description: "The goal's key; a new one makes a new goal." }),
});
export const goalsQuerySchema = z.object(archivedQuery);
