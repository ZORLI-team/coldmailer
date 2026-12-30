/** Request and answer schemas of `/v1/results` (F-043). */
import { z } from "@hono/zod-openapi";
import {
  ANGLE_TEXT_MAX_CHARACTERS,
  RESULTS_PERIOD_DAYS_DEFAULT,
  RESULTS_PERIOD_DAYS_MAX,
} from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { RESULT_MEASURES, RESULT_THREADS } from "../found.ts";
import { listAnswer, pagingQuery, itemFields } from "../../../http/lists/index.ts";

const periodFields = {
  campaignId: z
    .string()
    .regex(idPattern("cmp"))
    .optional()
    .openapi({ description: "One campaign; every campaign when left out." }),
  days: z.coerce
    .number()
    .int()
    .min(1)
    .max(RESULTS_PERIOD_DAYS_MAX)
    .default(RESULTS_PERIOD_DAYS_DEFAULT)
    .openapi({ description: "UTC days counted back from today, today included." }),
};

export const resultsQuerySchema = z.object(periodFields);

const count = z.number().int();
const ratesFields = {
  sent: count,
  contacted: count.openapi({
    description: "People whose first email went in the period: what a reply rate divides by.",
  }),
  replied: count,
  positive: count,
  unsubscribed: count,
  bounced: count.openapi({
    description: "People an email to whom failed for good (a hard bounce), once each.",
  }),
  meetings: count.openapi({
    description:
      "People contacted in the period who have a meeting booked, by them or by a colleague of theirs.",
  }),
};

const rateGroupSchema = z
  .object({ key: z.string(), label: z.string(), ...ratesFields })
  .openapi("ResultGroup");

const wonFields = {
  ...ratesFields,
  wins: count.openapi({
    description:
      "People, or companies, contacted in the period who did at least one thing a goal wants.",
  }),
};
const wonGroupSchema = z
  .object({ key: z.string(), label: z.string(), ...wonFields })
  .openapi("ResultWonGroup");
const winGroupSchema = z
  .object({
    goal: z.string(),
    goalName: z.string(),
    win: z.string(),
    label: z.string(),
    count,
    times: count.openapi({
      description: "How often it happened: more than `count` when someone did it again.",
    }),
  })
  .openapi("ResultWin");

const modelGroupSchema = z
  .object({
    key: z.string(),
    kind: z.enum(["reply", "first_email"]),
    model: z.string().openapi({ description: "`<provider>/<model>`." }),
    label: z.string().openapi({
      description:
        "Who wrote them, for people: the agent's name, `A person`, or the model of old drafts.",
    }),
    drafts: count,
    unedited: count,
  })
  .openapi("ResultModelGroup");

export const resultsSchema = z
  .object({
    campaignId: z.string().nullable(),
    days: count,
    from: z.string().openapi({ description: "The first UTC day counted, `YYYY-MM-DD`." }),
    to: z.string(),
    partial: z.boolean().openapi({
      description: "True when more than RESULTS_COUNT_ROWS_MAX counter rows matched.",
    }),
    totals: z.object(wonFields),
    byDay: z
      .array(z.object({ day: z.string(), sent: count, replied: count, positive: count }))
      .openapi({
        description:
          "Every UTC day of the period, oldest first. Replies count on the day of the person's first email.",
      }),
    byPersona: z.array(wonGroupSchema),
    byAngle: z.array(rateGroupSchema),
    byWhyNow: z.array(rateGroupSchema).openapi({
      description:
        "By why the first email was written when it was: `said_so`, `something_changed`, `seen_in_their_work`, `uses_a_tool` or `like_our_customers`. People whose email does not say are left out.",
    }),
    bySubject: z.array(rateGroupSchema).openapi({
      description:
        "By the first email's subject line, follow-ups and replies included: the line as written in the campaign or sequence (`{{...}}` slots and all), or as sent when the AI writes all of it. The RESULTS_SUBJECTS_MAX lines most people were contacted with; empty for people first emailed before CR-163.",
    }),
    byStep: z.array(rateGroupSchema),
    byMailbox: z.array(rateGroupSchema),
    byModel: z.array(modelGroupSchema),
    byWin: z.array(winGroupSchema).openapi({
      description:
        "Each win of each goal, such as `Agreed to partner`: the people, or companies, contacted in the period who did it. Most first.",
    }),
    byCampaign: z.array(wonGroupSchema).openapi({
      description:
        "Each campaign's own totals, most sent first; empty when `campaignId` names one.",
    }),
    busyDomains: z
      .array(z.object({ domain: z.string(), sent: count, limit: count }))
      .openapi({ description: "Sending domains at or over DOMAIN_WARN_DAILY_VOLUME today." }),
  })
  .openapi("Results");

const resultThreadSchema = z
  .object({
    enrollmentId: z.string().nullable(),
    threadId: z.string().nullable(),
    contactId: z.string().nullable(),
    companyId: z.string().nullable(),
    mailboxId: z.string().nullable(),
    intent: z.string().nullable(),
    at: count,
    readable: z.boolean(),
  })
  .openapi("ResultThread");
export const resultThreadsSchema = listAnswer("ResultThreadPage", resultThreadSchema, count);

export const RESULT_THREAD_FIELDS = itemFields(resultThreadSchema, {
  always: ["enrollmentId", "threadId"],
});
export const resultThreadsQuerySchema = z.object({
  ...periodFields,
  dimension: z.enum([
    "total",
    "persona",
    "angle",
    "why_now",
    "subject",
    "step",
    "mailbox",
    "model",
  ]),
  key: z
    .string()
    .min(1)
    .max(ANGLE_TEXT_MAX_CHARACTERS)
    .openapi({ description: "The group's `key`." }),
  measure: z.enum(RESULT_MEASURES),
  ...pagingQuery(RESULT_THREADS),
  ...RESULT_THREAD_FIELDS.query,
});
