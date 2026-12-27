/**
 * Approving strong first emails automatically (CR-241), registered as
 * `/v1/auto-approval`: the workspace's checklist, and turning it off while
 * taking back what has not been sent. Reading needs `resources.read`;
 * changing needs `settings.update`, and is a person's (no agent tool does it).
 */
import { createRoute, z } from "@hono/zod-openapi";
import {
  AUTO_APPROVE_PER_DAY_MAX,
  AUTO_APPROVE_READ_FIRST_MAX,
  AUTO_APPROVE_READ_FIRST_MIN,
  FIT_SCORE_MAX,
} from "@ce/core/constants";
import { RESOURCES_READ, SETTINGS_UPDATE } from "@ce/core/permissions";
import { apiBaseOf } from "../../../http/api-base.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import {
  INVALID_BODY,
  jsonBody,
  jsonResponse,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { enrolContextOf } from "../../sequences/http/context.ts";
import { choicesOf, DEFAULT_RULES, rulesOf, saveRules } from "../auto/rules.ts";
import { takeBackSome } from "../auto/take-back.ts";
import { autoApprovalView } from "../auto/view.ts";
import { reviewContextOf } from "./context.ts";

const TAGS = ["review"];

const choices = {
  enabled: z.boolean(),
  minScore: z.number().int().min(0).max(FIT_SCORE_MAX).openapi({
    description: "The lowest fit score of the company. It says nothing of how the email reads.",
  }),
  allowGuessed: z.boolean().openapi({
    description:
      "Whether a valid address made from the company's address pattern will do; else only one seen on a page, imported or given in a reply. One an agent gave never does until a person confirms it.",
  }),
  readFirst: z
    .number()
    .int()
    .min(AUTO_APPROVE_READ_FIRST_MIN)
    .max(AUTO_APPROVE_READ_FIRST_MAX)
    .openapi({
      description:
        "How many of a campaign's newest first emails, written with the same instructions, a person must have approved in a row without a change. A change or a rejection starts the count again.",
    }),
  perDay: z.number().int().min(1).max(AUTO_APPROVE_PER_DAY_MAX).openapi({
    description: "Most emails approved automatically in 24 hours.",
  }),
};
const version = z.number().int().nonnegative().openapi({
  description: "The version you loaded (0 when nothing was saved). A newer one answers 409.",
});

const saveSchema = z.strictObject({ ...choices, version }).openapi("AutoApprovalChange");
const stopSchema = z.strictObject({ version }).openapi("AutoApprovalStop");

const viewSchema = z
  .object({
    ...choices,
    version,
    changedBy: z.string().nullable(),
    changedAt: z.number().int().nullable(),
    stopReason: z.enum(["member_changed"]).nullable().openapi({
      description:
        "`member_changed`: the person who turned it on left or changed role, so it was turned off.",
    }),
    takingBack: z.boolean(),
    approvedToday: z.number().int().openapi({
      description: "How many were approved automatically in the last 24 hours.",
    }),
    unsent: z.number().int().openapi({
      description: "Emails approved automatically that have not been sent.",
    }),
    campaigns: z
      .array(
        z.object({
          campaignId: z.string(),
          name: z.string(),
          read: z.number().int().openapi({
            description:
              "How many of its newest emails a person approved in a row without a change, at most `readFirst`.",
          }),
        }),
      )
      .openapi({ description: "The newest running campaigns." }),
    newest: z
      .array(
        z.object({
          contactId: z.string(),
          runId: z.string(),
          contactName: z.string().nullable(),
          companyName: z.string(),
          approvedAt: z.number().int(),
          waiting: z.boolean().openapi({ description: "It has not been sent yet." }),
        }),
      )
      .openapi({ description: "The newest automatic approvals." }),
  })
  .openapi("AutoApproval");

const answer = jsonResponse("The checklist, and what it approved.", viewSchema);
const changedMeanwhile = errorResponse(
  "The checklist changed since you loaded it (`resource.conflict`).",
);

const getRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "getAutoApproval",
    tags: TAGS,
    summary: "The checklist by which first emails are approved automatically",
    responses: { 200: answer, ...signInRefusals(RESOURCES_READ) },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    return c.json(await autoApprovalView(context, context.member), 200);
  },
});

const saveRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/",
    operationId: "saveAutoApproval",
    tags: TAGS,
    summary: "Change the checklist, or turn automatic approval on or off",
    description:
      "While it is on, waiting first emails that meet every item are approved as you, without being read. Replies are never approved this way.",
    request: { body: jsonBody(saveSchema) },
    responses: {
      200: answer,
      400: INVALID_BODY,
      ...signInRefusals(SETTINGS_UPDATE),
      409: changedMeanwhile,
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { version: basedOn, ...rules } = c.req.valid("json");
    await saveRules(context, context.member, {
      rules,
      version: basedOn,
      baseUrl: apiBaseOf(c),
    });
    return c.json(await autoApprovalView(context, context.member), 200);
  },
});

const takeBackRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/take-back",
    operationId: "takeBackAutoApprovals",
    tags: TAGS,
    summary: "Turn automatic approval off and take back what has not been sent",
    description:
      "The emails wait in Review again. The first ones are taken back at once and the rest within minutes; `takingBack` says whether some are left.",
    request: { body: jsonBody(stopSchema) },
    responses: {
      200: answer,
      400: INVALID_BODY,
      ...signInRefusals(SETTINGS_UPDATE),
      409: changedMeanwhile,
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { member, runtime } = context;
    const before = await rulesOf(runtime.db, member.workspaceId);
    const saved = await saveRules(context, member, {
      rules: { ...(before === null ? DEFAULT_RULES : choicesOf(before)), enabled: false },
      version: c.req.valid("json").version,
      baseUrl: apiBaseOf(c),
      takeBack: true,
    });
    const { runs } = await enrolContextOf(c);
    await takeBackSome({ ...context, runs }, saved);
    return c.json(await autoApprovalView(context, member), 200);
  },
});

export const autoApprovalRoutes = [getRoute, saveRoute, takeBackRoute];
