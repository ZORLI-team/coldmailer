/**
 * Suggested commitments (CR-131): what an agent, or re-reading old mail, read
 * in messages we sent that the fixed rules did not, waiting for a person.
 * Listing needs `resources.read`, like the account; keeping and
 * dismissing `threads.label`, like adding a commitment, so an agent may
 * keep one as it may add one. A suggestion from a mailbox you may not
 * read answers 404, as if it were not there.
 */
import { createRoute } from "@hono/zod-openapi";
import { RESOURCES_READ, THREADS_LABEL } from "@ce/core/permissions";
import {
  jsonResponse,
  NOT_SIGNED_IN,
  missingPermission,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { companyOf, fromMailboxes, suggestionsOf } from "../store.ts";
import { dismissSuggestion, keepSuggestion } from "../suggestions.ts";
import { accountsOf } from "./context.ts";
import {
  accountParamsSchema,
  keepSuggestionSchema,
  keptSuggestionSchema,
  suggestionListSchema,
  suggestionParamsSchema,
  suggestionSchema,
} from "./schemas.ts";
import { commitmentView, suggestionView } from "./views.ts";

const TAGS = ["companies"];
const forbidden = missingPermission(THREADS_LABEL);
const missing = errorResponse(
  "No such company, or no such suggestion on it that you may see (`company.not_found`, `account.suggestion_not_found`).",
);
const decided = errorResponse(
  "Someone already kept or dismissed it (`account.suggestion_decided`).",
);

export const listSuggestionsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/account/suggestions",
    operationId: "listAccountSuggestions",
    tags: TAGS,
    summary: "List the commitments suggested from messages we sent that wait for a person",
    description:
      "Promises, prices and terms the fixed rules missed (CR-131), named by an agent while it read a reply or found by re-reading old sent mail. Reply drafts and the checker ignore a suggestion until it is kept. Only suggestions read in mailboxes you may read in full are listed.",
    request: { params: accountParamsSchema },
    responses: {
      200: jsonResponse("The suggestions, newest first.", suggestionListSchema),
      ...signInRefusals(RESOURCES_READ),
      404: errorResponse("No such company in this workspace (`company.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { viewer, db, mailboxIds } = await accountsOf(c);
    const repository = db.forWorkspace(viewer.workspaceId);
    const { id } = c.req.valid("param");
    await companyOf(repository, id);
    const rows = await suggestionsOf(repository, id, fromMailboxes(mailboxIds));
    return c.json({ items: rows.map(suggestionView) }, 200);
  },
});

export const keepSuggestionRoute = defineRoute({
  permission: THREADS_LABEL,
  route: createRoute({
    method: "post",
    path: "/{id}/account/suggestions/{suggestionId}/confirm",
    operationId: "confirmAccountSuggestion",
    tags: TAGS,
    summary:
      "Keep a suggested commitment: it becomes a commitment reply drafts stay consistent with",
    description:
      "Send `kind`, `text` or `value` to correct it first. Left out, the figure is read from the text, else the suggestion's own is kept.",
    request: {
      params: suggestionParamsSchema,
      body: { required: false, content: { "application/json": { schema: keepSuggestionSchema } } },
    },
    responses: {
      200: jsonResponse(
        "The commitment it became, and the suggestion as kept.",
        keptSuggestionSchema,
      ),
      400: errorResponse("The text is too long, or the figure is not one a commitment states."),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: missing,
      409: decided,
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const { id, suggestionId } = c.req.valid("param");
    const kept = await keepSuggestion(edit, id, suggestionId, c.req.valid("json"));
    return c.json(
      { commitment: commitmentView(kept.commitment), suggestion: suggestionView(kept.suggestion) },
      200,
    );
  },
});

export const dismissSuggestionRoute = defineRoute({
  permission: THREADS_LABEL,
  route: createRoute({
    method: "post",
    path: "/{id}/account/suggestions/{suggestionId}/dismiss",
    operationId: "dismissAccountSuggestion",
    tags: TAGS,
    summary: "Dismiss a suggested commitment: it is never used, nor suggested again",
    request: { params: suggestionParamsSchema },
    responses: {
      200: jsonResponse("The suggestion as dismissed.", suggestionSchema),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: missing,
      409: decided,
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const { id, suggestionId } = c.req.valid("param");
    return c.json(suggestionView(await dismissSuggestion(edit, id, suggestionId)), 200);
  },
});
