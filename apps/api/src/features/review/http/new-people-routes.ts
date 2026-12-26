/**
 * People added to a company after its research (CR-175), beside the
 * persona's research under `/v1/personas`: reading them needs
 * `resources.read`; asking for their first emails `offers.update`, as
 * asking for research does. Each email is written on the research queue,
 * costs credits in hosted mode and waits in Review: nothing is sent.
 */
import { createRoute } from "@hono/zod-openapi";
import { OFFERS_UPDATE, RESOURCES_READ } from "@ce/core/permissions";
import {
  jsonResponse,
  INVALID_BODY,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute, type Permission } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { NewPeople } from "../new-people/find.ts";
import { newPeopleView, requestFirstEmails } from "../new-people/request.ts";
import { reviewContextOf } from "./context.ts";
import {
  firstEmailsInputSchema,
  firstEmailsSchema,
  newPeopleSchema,
} from "./new-people-schemas.ts";
import { personaParamsSchema } from "./schemas.ts";

const TAGS = ["review"];
const refusals = (permission: Permission) => ({
  ...signInRefusals(permission),
  404: errorResponse("No such persona you may see (`persona.not_found`)."),
});

const viewOf = (personaId: string, found: NewPeople) => ({
  personaId,
  items: found.people.map(({ contact, company, blocked, why }) => ({
    contactId: contact.id,
    name: contact.name,
    title: contact.title,
    email: contact.email,
    companyId: company.id,
    companyName: company.name ?? company.domain,
    blocked,
    why,
  })),
  more: found.more,
});

export const listNewPeopleRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/new-people",
    operationId: "listNewPeople",
    tags: TAGS,
    summary: "People added to companies after their research, who have no first email yet",
    request: { params: personaParamsSchema },
    responses: {
      200: jsonResponse("The people, oldest first.", newPeopleSchema),
      ...refusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { member, runtime } = await reviewContextOf(c);
    const { id } = c.req.valid("param");
    return c.json(viewOf(id, await newPeopleView(runtime, member, id)), 200);
  },
});

export const writeFirstEmailsRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/new-people/first-emails",
    operationId: "writeFirstEmails",
    tags: TAGS,
    summary: "Write first emails for people added after their company's research",
    description:
      "Writes each person's first email from the research their company already has; the site is not read again and nobody else there is written to again. The emails wait in Review and nothing is sent. In hosted mode each costs credits.",
    request: {
      params: personaParamsSchema,
      body: {
        required: false,
        content: { "application/json": { schema: firstEmailsInputSchema } },
      },
    },
    responses: {
      202: jsonResponse("The people, and whose first emails are being written.", firstEmailsSchema),
      400: INVALID_BODY,
      ...refusals(OFFERS_UPDATE),
      409: errorResponse(
        "The workspace is archived (`research.workspace_inactive`), or first emails are not given to agents (`email_group.no_agents`).",
      ),
      422: errorResponse("Nobody waits for a first email (`new_people.nothing_to_write`)."),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { id } = c.req.valid("param");
    const asked = await requestFirstEmails(context, context.member, {
      personaId: id,
      contactIds: c.req.valid("json").contactIds,
      correlationId: context.correlationId,
    });
    return c.json({ ...viewOf(id, asked), requested: [...asked.requested] }, 202);
  },
});
