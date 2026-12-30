/** Request and answer schemas of `/v1/wins` (CR-255). */
import {
  ATTRIBUTE_VALUE_MAX_CHARACTERS,
  LIST_PAGE_SIZE,
  WIN_NOTE_MAX_CHARACTERS,
} from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { WIN_STATUSES } from "@ce/core/kinds";
import { wins } from "@ce/db";
import { z } from "@hono/zod-openapi";
import {
  anyOf,
  byCreation,
  defineList,
  itemFields,
  listAnswer,
  listQuery,
} from "../../../http/lists/index.ts";
import { isHttps } from "../../attributes/validate.ts";
import { keySchema } from "../../goals/http/schemas.ts";

const companyId = z.string().regex(idPattern("co"));
const contactId = z.string().regex(idPattern("ct"));

export const WINS = defineList({
  sorts: byCreation(wins.id),
  defaultSort: "-createdAt",
  filters: {
    companyId: anyOf(wins.companyId, companyId, "Wins at this company."),
    contactId: anyOf(wins.contactId, contactId, "Wins with this person."),
    goal: anyOf(wins.goal, keySchema, "Wins for this goal."),
    win: anyOf(wins.win, keySchema, "This win of the goal."),
    status: anyOf(
      wins.status,
      z.enum(WIN_STATUSES),
      "`waiting` (not true yet), `won`, `lost` (was true, is no longer) or `undone`.",
    ),
  },
  countable: true,
  pageSize: LIST_PAGE_SIZE,
});

export const winInputSchema = z
  .strictObject({
    companyId: companyId.optional().openapi({
      description: "The company, when no one person stands for it. Send this or `contactId`.",
    }),
    contactId: contactId.optional().openapi({ description: "The person who did it." }),
    goal: keySchema.openapi({ description: "The goal's key, as `GET /v1/goals` lists it." }),
    win: keySchema.openapi({ description: "The key of one of the goal's wins." }),
    happened: z.boolean().default(true).openapi({
      description:
        "False when it is not true yet: an agent is asked to look for it, as the goal says. Only for a win with a `check`.",
    }),
    again: z.boolean().default(false).openapi({
      description:
        "True when they did it once more, such as a second guest post: it is kept and counted beside the time before. Left out, recording the same win again changes the latest one. With a `link` already recorded for this win, that one is changed.",
    }),
    link: z
      .string()
      .trim()
      .max(ATTRIBUTE_VALUE_MAX_CHARACTERS)
      .refine(isHttps, "an https address")
      .nullable()
      .optional()
      .openapi({ description: "The page that shows it." }),
    note: z.string().trim().min(1).max(WIN_NOTE_MAX_CHARACTERS).nullable().optional(),
  })
  .refine((input) => input.companyId !== undefined || input.contactId !== undefined, {
    error: "send companyId or contactId",
    path: ["contactId"],
  })
  .refine((input) => input.happened || !input.again, {
    error: "only something that happened can happen again",
    path: ["again"],
  })
  .openapi("WinInput");

const at = z.number().int().nullable();

export const winSchema = z
  .object({
    id: z.string(),
    companyId: z.string(),
    contactId: z.string().nullable(),
    goal: z.string(),
    goalName: z.string(),
    win: z.string(),
    winName: z.string().openapi({ description: "What happened, as the goal said it then." }),
    status: z.enum(WIN_STATUSES),
    occurrence: z.number().int().openapi({
      description: "1 the first time they did it, 2 the second, and so on.",
    }),
    link: z.string().nullable(),
    note: z.string().nullable(),
    campaignId: z.string().nullable().openapi({
      description: "The campaign it counts for in results: of the last email to them.",
    }),
    personaId: z.string().nullable(),
    wonAt: at,
    checkedAt: at.openapi({ description: "When an agent last looked." }),
    nextCheckAt: at.openapi({ description: "When an agent looks next; null when none will." }),
    recordedBy: z.string(),
    createdAt: z.number().int(),
  })
  .openapi("Win");

export const winPageSchema = listAnswer("WinPage", winSchema, z.string(), { countable: true });
export const WIN_FIELDS = itemFields(winSchema, { table: wins, always: ["id"] });
export const winsQuerySchema = z.object(listQuery(WINS, WIN_FIELDS));
export const winParamsSchema = z.object({ winId: z.string().regex(idPattern("win")) });
