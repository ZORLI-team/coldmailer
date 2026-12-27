/**
 * `PATCH /v1/contacts/{id}` (CR-163): changing a contact's name, title,
 * address or time zone. Needs `campaigns.launch`, as importing them does.
 */
import { createRoute } from "@hono/zod-openapi";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  INVALID_BODY,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { settingsOf } from "../../../http/routes/settings/service.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../../approval/written.ts";
import { contactView } from "../../import/http/views.ts";
import { runtimeOn } from "../../sequences/deps.ts";
import { contactsResolver } from "../context.ts";
import { editContact } from "../edit.ts";
import { contactFindingSection } from "../section.ts";
import { contactIdParamsSchema, editContactSchema, editedContactSchema } from "./schemas.ts";
import { emailView } from "./views.ts";

export const editContactRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "patch",
    path: "/{id}",
    operationId: "updateContact",
    tags: ["contacts"],
    summary: "Change a contact's name, title, address or time zone",
    description:
      "What is left out stays. A new name or time zone also reaches the sequences they are in, from the next email. " +
      "A new address is checked, and refused while a sequence is emailing them, when another contact has it, or when they opted out. " +
      "An address an agent gave stays marked as the agent's until a person saves it, changed or not.",
    request: {
      params: contactIdParamsSchema,
      body: jsonBody(editContactSchema),
    },
    responses: {
      200: jsonResponse("The contact as saved, and their address's check.", editedContactSchema),
      400: INVALID_BODY,
      ...signInRefusals(CAMPAIGNS_LAUNCH),
      404: errorResponse("The workspace has no such contact (`contacts.not_found`)."),
      409: errorResponse(
        "The address cannot change: a sequence is emailing them (`contacts.being_emailed`), another contact has it (`contacts.address_taken`), or they said they are not interested (`contacts.closed`).",
      ),
      422: errorResponse(
        "Not an address (`contacts.invalid_address`), or the old or new one may not be emailed (`suppression.suppressed`).",
      ),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await signedInUser(c);
    const runtime = runtimeOn(c.env);
    const logger = c.get("logger");
    const { contact, email } = await editContact(
      { runtime, logger, resolver: () => contactsResolver(runtime, logger) },
      workspaceId,
      c.req.valid("param").id,
      c.req.valid("json"),
      { byAgent: c.req.header(WRITTEN_BY_HEADER) === AGENT_WRITER },
    );
    const settings = await settingsOf(c).forWorkspace(workspaceId).value(contactFindingSection);
    return c.json(
      {
        contact: contactView(contact),
        email: email === null ? null : emailView(email, contact, settings, runtime.now()),
      },
      200,
    );
  },
});
