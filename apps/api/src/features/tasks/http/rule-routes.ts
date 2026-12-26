/** Rules that add tasks (CR-185), under `/v1/task-rules`: when something happens, only if it fits, do these steps. */
import { itemsOf } from "../../../http/lists/index.ts";
import { createRoute } from "@hono/zod-openapi";
import type { z } from "@hono/zod-openapi";
import { OFFERS_UPDATE, RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, jsonBody, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { activityOf, changeRule, createRule, rulesOf, type RuleRow } from "../rules/store.ts";
import type { TypeContext } from "../types/store.ts";
import { requestOf } from "./context.ts";
import { invalid, TAGS } from "./parts.ts";
import {
  changeRuleSchema,
  createRuleSchema,
  rulePageSchema,
  ruleParamsSchema,
  ruleSchema,
} from "./rule-schemas.ts";
import { typesContext } from "./type-routes.ts";

async function ruleView(context: TypeContext, rule: RuleRow): Promise<z.infer<typeof ruleSchema>> {
  const { id, key, version, on, content, changedBy, updatedAt } = rule;
  const { today, last } = await activityOf(context, id);
  return {
    ...content,
    ...{ id, key, version, on, changedBy, today },
    changedAt: updatedAt,
    last: last === null ? null : { outcome: last.outcome, at: last.createdAt },
  };
}

const CANNOT_RUN =
  "It cannot run as it is, with each problem in `details.issues` (`task_rule.invalid`)";

const listRulesRoute = defineRoute({
  chooses: itemsOf(rulePageSchema),
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listTaskRules",
    tags: TAGS,
    summary: "List the rules that add tasks: when, only if and do",
    description: "A new workspace has ready-made rules, all switched off.",
    responses: {
      200: jsonResponse("The rules, switched off ones too, oldest first.", rulePageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const context = typesContext(await requestOf(c));
    const rules = await rulesOf(context);
    const items = await Promise.all(rules.map((rule) => ruleView(context, rule)));
    return c.json({ items, next: null }, 200);
  },
});

const createRuleRoute = defineRoute({
  idempotent: true,
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createTaskRule",
    tags: TAGS,
    summary: "Add a rule: when something happens, only if it fits, add these tasks",
    description:
      "`start` is what starts it. A step may wait for the results of earlier steps. The end of a task never starts a rule, so rules cannot loop.",
    request: { body: jsonBody(createRuleSchema) },
    responses: {
      201: jsonResponse("The rule.", ruleSchema),
      400: invalid,
      ...signInRefusals(OFFERS_UPDATE),
      422: errorResponse(`${CANNOT_RUN}, or TASK_RULES_MAX reached (\`task_rule.too_many\`).`),
    },
  }),
  handler: async (c) => {
    const context = typesContext(await requestOf(c));
    const { on, ...content } = c.req.valid("json");
    return c.json(await ruleView(context, await createRule(context, content, on)), 201);
  },
});

const changeRuleRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "patch",
    path: "/{ruleId}",
    operationId: "changeTaskRule",
    tags: TAGS,
    summary: "Change a rule, switch it on or off, or remove it",
    description: "Tasks it added already stay as they are.",
    request: { params: ruleParamsSchema, body: jsonBody(changeRuleSchema) },
    responses: {
      200: jsonResponse("The rule.", ruleSchema),
      400: invalid,
      ...signInRefusals(OFFERS_UPDATE),
      404: errorResponse("No such rule (`task_rule.not_found`)."),
      409: errorResponse("It changed since you loaded it (`task_rule.changed`)."),
      422: errorResponse(`${CANNOT_RUN}.`),
    },
  }),
  handler: async (c) => {
    const context = typesContext(await requestOf(c));
    const { version, on, remove, ...content } = c.req.valid("json");
    const change = { version, on, remove, content };
    const rule = await changeRule(context, c.req.valid("param").ruleId, change);
    return c.json(await ruleView(context, rule), 200);
  },
});

export const taskRuleRoutes: readonly ApiRoute[] = [
  listRulesRoute,
  createRuleRoute,
  changeRuleRoute,
];
