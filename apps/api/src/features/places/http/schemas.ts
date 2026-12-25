/** What the routes of places take and answer (CR-204). */
import { SEARCH_QUERY_MAX_CHARACTERS } from "@ce/core/constants";
import { COMPANY_STAGES, PERSON_STAGES } from "@ce/core/places";
import { ID_BODY_PATTERN, idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

export const peopleQuerySchema = z.object({
  stage: z.enum(PERSON_STAGES).optional().openapi({ description: "Only people at this stage." }),
  companyId: z.string().regex(idPattern("co")).optional(),
  q: z.string().trim().min(1).max(SEARCH_QUERY_MAX_CHARACTERS).optional().openapi({
    description: "Only people whose name, address or company contains this, in any case.",
  }),
  before: z
    .string()
    .regex(new RegExp(`^(ct|enr)_${ID_BODY_PATTERN}$`))
    .optional()
    .openapi({ description: "The `next` of the previous page." }),
});

const REASON =
  "Why, as a code, such as `bounced` or `campaign_paused`; null when the stage says it all.";

export const personPlaceSchema = z
  .object({
    id: z.string().openapi({
      description: "The contact's id, or the enrolment's for someone enrolled by address alone.",
    }),
    contactId: z.string().nullable(),
    name: z.string().nullable(),
    title: z.string().nullable(),
    email: z.string().nullable(),
    companyId: z.string().nullable(),
    companyName: z.string().nullable(),
    stage: z.enum(PERSON_STAGES),
    reason: z.string().nullable().openapi({ description: REASON }),
    detail: z.string().nullable().openapi({
      description: "The reason in the words of whoever decided: the agent, or the rule.",
    }),
    nextAt: z.number().int().nullable().openapi({
      description:
        "When their next email is due, or when an out-of-office pause ends (ms since the epoch).",
    }),
    enrollmentId: z.string().nullable(),
    campaignId: z.string().nullable(),
    campaignName: z.string().nullable(),
    taskId: z.string().nullable().openapi({ description: "The task that writes their email." }),
    needsALook: z.boolean().openapi({
      description: "Their next email got stuck while it was sent; a person says whether it went.",
    }),
  })
  .openapi("PersonPlace");

export const peoplePageSchema = z
  .object({ items: z.array(personPlaceSchema), next: z.string().nullable() })
  .openapi("PeoplePage");

const countsOf = <Stage extends string>(stages: readonly Stage[]) =>
  z.object(
    Object.fromEntries(stages.map((stage) => [stage, z.number().int().nonnegative()])) as Record<
      Stage,
      z.ZodNumber
    >,
  );

export const placeCountsSchema = z
  .object({ people: countsOf(PERSON_STAGES), companies: countsOf(COMPANY_STAGES) })
  .openapi("PlaceCounts");
