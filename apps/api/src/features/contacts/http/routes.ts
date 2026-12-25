/**
 * The contacts API (F-039): a company's people's addresses with where each
 * came from and what its last check found (`resources.read`, AC-F039-4).
 */
import { itemsOf } from "../../../http/lists/index.ts";
import { AppError } from "@ce/core/errors";
import { RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { companies, eq } from "@ce/db";
import { createRoute } from "@hono/zod-openapi";
import { createEventRuntime } from "../../../events/runtime.ts";
import { defineRoute } from "../../../http/registry.ts";
import { settingsOf } from "../../../http/routes/settings/service.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { CONTACT_ERRORS } from "../errors.ts";
import { contactFindingSection } from "../section.ts";
import { emailsOfCompany, peopleOfCompany } from "../store.ts";
import { contactEmailListSchema, emailsQuerySchema } from "./schemas.ts";
import { emailView } from "./views.ts";

const TAGS = ["contacts"];

let clock: () => number = Date.now;

/** Replaces the routes' clock; answers the previous one. Tests only. */
export function setContactsClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

export const listEmailsRoute = defineRoute({
  chooses: itemsOf(contactEmailListSchema, "address"),
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/emails",
    operationId: "listContactEmails",
    tags: TAGS,
    summary: "A company's people's addresses, with where each came from and its last check",
    request: { query: emailsQuerySchema },
    responses: {
      200: jsonResponse("The company's checked addresses, by address.", contactEmailListSchema),
      ...signInRefusals(RESOURCES_READ),
      404: errorResponse("The workspace has no such company."),
    },
  }),
  handler: async (c) => {
    const member = await signedInUser(c);
    const runtime = createEventRuntime(c.env, { now: () => clock() });
    const { companyId } = c.req.valid("query");
    const workspace = runtime.db.forWorkspace(member.workspaceId);
    const [company] = await workspace.select(companies, {
      where: eq(companies.id, companyId),
      limit: 1,
    });
    if (company === undefined) throw new AppError(CONTACT_ERRORS.companyNotFound);
    const settings = await settingsOf(c)
      .forWorkspace(member.workspaceId)
      .value(contactFindingSection);
    const people = new Map(
      (await peopleOfCompany(workspace, companyId)).map((row) => [row.id, row]),
    );
    const rows = await emailsOfCompany(workspace, companyId);
    const now = runtime.now();
    return c.json(
      {
        items: rows.map((row) => emailView(row, people.get(row.contactId) ?? null, settings, now)),
      },
      200,
    );
  },
});
