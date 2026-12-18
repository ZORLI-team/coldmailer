/**
 * The fit API (F-038): the rejected list, one company's fit, and moving a
 * rejected company back (AC-F038-3). Reading needs `resources.read`;
 * moving back needs `campaigns.launch`, like filling the prospect list.
 */
import { AppError, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { startResearch } from "../../../workflows/research/index.ts";
import { personasById } from "../../personas/store.ts";
import { visiblePersonaIdsIn } from "../../personas/visible.ts";
import { starterOf } from "../../review/http/context.ts";
import { companiesById } from "../../review/store.ts";
import { FIT_ERRORS } from "../errors.ts";
import { moveBack } from "../move-back.ts";
import { fitOf, rejectedPage } from "../store.ts";
import {
  companyParamsSchema,
  personaQuerySchema,
  fitSchema,
  rejectedPageSchema,
  rejectedQuerySchema,
} from "./schemas.ts";
import { fitView } from "./views.ts";

export const RESOURCES_READ = "resources.read";
export const MOVE_BACK = "campaigns.launch";
const TAGS = ["fit"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const refusals = (permission: string) => ({
  401: errorResponse("Not signed in."),
  403: errorResponse(`Missing \`${permission}\`.`),
});

async function fitContext(c: Context<AppEnv>) {
  const member = await signedInUser(c);
  const runtime = createEventRuntime(c.env);
  return { member, runtime, workspace: runtime.db.forWorkspace(member.workspaceId) };
}

export const listRejectedRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/rejected",
    operationId: "listRejectedCompanies",
    tags: TAGS,
    summary: "The companies fit scoring rejected, newest first, each with its reason",
    request: { query: rejectedQuerySchema },
    responses: {
      200: json("A page of rejected companies.", rejectedPageSchema),
      ...refusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { member, runtime, workspace } = await fitContext(c);
    const page = await rejectedPage(workspace, c.req.valid("query").before ?? null);
    // Names to show the list by (CR-139); a persona private to someone else stays unnamed.
    const personaIds = page.items.map((row) => row.personaId);
    const [companyRows, visible, personaRows] = await Promise.all([
      companiesById(
        workspace,
        page.items.map((row) => row.companyId),
      ),
      visiblePersonaIdsIn(runtime.db, member, personaIds),
      personasById(workspace, [...new Set(personaIds)]),
    ]);
    const company = new Map(companyRows.map((row) => [row.id, row]));
    const persona = new Map(personaRows.map((row) => [row.id, row.name]));
    const items = page.items.map((row) => ({
      ...fitView(row),
      companyName: company.get(row.companyId)?.name ?? null,
      companyDomain: company.get(row.companyId)?.domain ?? null,
      personaName: visible.has(row.personaId) ? (persona.get(row.personaId) ?? null) : null,
    }));
    return c.json({ items, next: page.next }, 200);
  },
});

export const getFitRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{companyId}",
    operationId: "getCompanyFit",
    tags: TAGS,
    summary: "Where one company stands for a persona (by default, the one last scored)",
    request: { params: companyParamsSchema, query: personaQuerySchema },
    responses: {
      200: json("The company's fit.", fitSchema),
      ...refusals(RESOURCES_READ),
      404: errorResponse("The company has no fit score yet (`fit.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { workspace } = await fitContext(c);
    const row = await fitOf(
      workspace,
      c.req.valid("param").companyId,
      c.req.valid("query").personaId,
    );
    if (row === null) throw new AppError(FIT_ERRORS.notFound);
    return c.json(fitView(row), 200);
  },
});

export const moveBackRoute = defineRoute({
  permission: MOVE_BACK,
  route: createRoute({
    method: "post",
    path: "/{companyId}/move-back",
    operationId: "moveBackCompany",
    tags: TAGS,
    summary: "Move a rejected company back: accepted by a person, its reason kept",
    request: { params: companyParamsSchema, query: personaQuerySchema },
    responses: {
      200: json("The company's fit, accepted by a person.", fitSchema),
      ...refusals(MOVE_BACK),
      404: errorResponse("The company has no fit score yet (`fit.not_found`)."),
      409: errorResponse("The company is not rejected (`fit.not_rejected`)."),
    },
  }),
  handler: async (c) => {
    const { member, runtime } = await fitContext(c);
    const moved = await moveBack(
      runtime,
      {
        workspaceId: member.workspaceId,
        companyId: c.req.valid("param").companyId,
        personaId: c.req.valid("query").personaId,
        actor: member.userId,
        correlationId: c.get("correlationId"),
      },
      c.get("logger"),
    );
    // Research it again under the persona it was scored for, so its contacts and angles
    // reach review (CR-139). A run already going, or one that cannot start, is only logged.
    const starter = await starterOf(c);
    try {
      await startResearch(starter, {
        workspaceId: member.workspaceId,
        companyId: moved.companyId as Id<"co">,
        personaId: moved.personaId as Id<"prs">,
        personaVersion: moved.personaVersion,
        actor: member.userId,
        correlationId: c.get("correlationId"),
      });
    } catch (error) {
      if (!isAppError(error)) throw error;
      c.get("logger").warn("moved-back company not researched", { code: error.code });
    }
    return c.json(fitView(moved), 200);
  },
});
