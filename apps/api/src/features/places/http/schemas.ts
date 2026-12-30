/** What the routes of places take and answer (CR-204). */
import { SEARCH_QUERY_MAX_CHARACTERS } from "@ce/core/constants";
import { COMPANY_STAGES, PERSON_STAGES } from "@ce/core/places";
import { idPattern } from "@ce/core/ids";
import { contacts } from "@ce/db";
import { z } from "@hono/zod-openapi";
import { attributeQuery } from "../../attributes/index.ts";
import { anyOf, listAnswer, pagingQuery, itemFields } from "../../../http/lists/index.ts";
import { PEOPLE } from "../people-page.ts";

const PERSON_STAGE = anyOf(contacts.stage, z.enum(PERSON_STAGES), "Only people at this stage.");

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
    timeZone: z.string().nullable().openapi({
      description:
        "Their time zone, whose send window their emails go out in; null when not known.",
    }),
    enrollmentId: z.string().nullable(),
    sequenceId: z.string().nullable().openapi({ description: "The sequence that emails them." }),
    campaignId: z.string().nullable(),
    campaignName: z.string().nullable(),
    taskId: z.string().nullable().openapi({ description: "The task that writes their email." }),
    needsALook: z.boolean().openapi({
      description: "Their next email got stuck while it was sent; a person says whether it went.",
    }),
  })
  .openapi("PersonPlace");

export const peoplePageSchema = listAnswer("PeoplePage", personPlaceSchema, z.string());

export const PEOPLE_FIELDS = itemFields(personPlaceSchema);
export const peopleQuerySchema = z.object({
  stage: PERSON_STAGE.schema,
  companyId: z.string().regex(idPattern("co")).optional(),
  q: z.string().trim().min(1).max(SEARCH_QUERY_MAX_CHARACTERS).optional().openapi({
    description: "Only people whose name, address or company contains this, in any case.",
  }),
  ...attributeQuery,
  ...pagingQuery(PEOPLE),
  ...PEOPLE_FIELDS.query,
});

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
