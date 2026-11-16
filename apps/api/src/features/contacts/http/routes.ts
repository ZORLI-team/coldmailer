/**
 * The contacts API (F-039): which finders and verifiers the workspace may
 * run (turned on in the `contact_finding` settings and holding the
 * workspace's own key), saving or forgetting that key (`settings.update`,
 * recent sign-in; kept in the vault, answered only masked), and a
 * company's people's addresses with where each came from and what its last
 * check found (`resources.read`, AC-F039-4).
 */
import { AppError } from "@ce/core/errors";
import { companies, eq } from "@ce/db";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { defineRoute } from "../../../http/registry.ts";
import { settingsOf } from "../../../http/routes/settings/service.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { createVault } from "../../../platform/vault/index.ts";
import { CONTACT_ERRORS } from "../errors.ts";
import { providerStates, removeKey, saveKey } from "../providers/providers.ts";
import { contactFindingSection } from "../providers/section.ts";
import { emailsOfCompany, peopleOfCompany } from "../store.ts";
import {
  contactEmailListSchema,
  emailsQuerySchema,
  providerKeySchema,
  providerListSchema,
  providerParamsSchema,
} from "./schemas.ts";
import { emailView } from "./views.ts";

export const SETTINGS_READ = "settings.read";
export const SETTINGS_UPDATE = "settings.update";
export const RESOURCES_READ = "resources.read";
const TAGS = ["contacts"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const keyRefused = errorResponse(
  `Missing \`${SETTINGS_UPDATE}\`, or the sign-in is not recent enough.`,
);

let clock: () => number = Date.now;

/** Replaces the routes' clock; answers the previous one. Tests only. */
export function setContactsClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

async function accountOf(c: Context<AppEnv>) {
  const member = await signedInUser(c);
  const runtime = createEventRuntime(c.env, { now: () => clock() });
  const { MASTER_KEY } = setupSecretsOf(c.env);
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now });
  return {
    member,
    runtime,
    account: {
      settings: settingsOf(c).forWorkspace(member.workspaceId),
      vault: vault.forWorkspace(member.workspaceId),
    },
    change: { actor: member.userId, correlationId: c.get("correlationId") },
  };
}

export const listProvidersRoute = defineRoute({
  permission: SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: "/providers",
    operationId: "listContactProviders",
    tags: TAGS,
    summary: "The outside finders and verifiers, and whether this workspace may run each",
    responses: {
      200: json("Each provider: turned on or not, and its key masked.", providerListSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${SETTINGS_READ}\`.`),
    },
  }),
  handler: async (c) => {
    const { account } = await accountOf(c);
    return c.json({ items: await providerStates(account) }, 200);
  },
});

export const saveProviderKeyRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/providers/{provider}/key",
    operationId: "saveContactProviderKey",
    tags: TAGS,
    summary: "Save the workspace's own key for a finder or verifier",
    request: {
      params: providerParamsSchema,
      body: { required: true, content: { "application/json": { schema: providerKeySchema } } },
    },
    responses: {
      200: json("The providers; the key is answered only masked.", providerListSchema),
      400: errorResponse("No key in the body."),
      401: errorResponse("Not signed in."),
      403: keyRefused,
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) => {
    const { account, change } = await accountOf(c);
    await saveKey(account.vault, c.req.valid("param").provider, c.req.valid("json").key, change);
    return c.json({ items: await providerStates(account) }, 200);
  },
});

export const removeProviderKeyRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "delete",
    path: "/providers/{provider}/key",
    operationId: "removeContactProviderKey",
    tags: TAGS,
    summary: "Forget the workspace's key for a finder or verifier; it stops running",
    request: { params: providerParamsSchema },
    responses: {
      200: json("The providers.", providerListSchema),
      401: errorResponse("Not signed in."),
      403: keyRefused,
    },
  }),
  handler: async (c) => {
    const { account, change } = await accountOf(c);
    await removeKey(account.vault, c.req.valid("param").provider, change);
    return c.json({ items: await providerStates(account) }, 200);
  },
});

export const listEmailsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/emails",
    operationId: "listContactEmails",
    tags: TAGS,
    summary: "A company's people's addresses, with where each came from and its last check",
    request: { query: emailsQuerySchema },
    responses: {
      200: json("The company's checked addresses, by address.", contactEmailListSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: errorResponse("The workspace has no such company."),
    },
  }),
  handler: async (c) => {
    const { member, runtime, account } = await accountOf(c);
    const { companyId } = c.req.valid("query");
    const workspace = runtime.db.forWorkspace(member.workspaceId);
    const [company] = await workspace.select(companies, {
      where: eq(companies.id, companyId),
      limit: 1,
    });
    if (company === undefined) throw new AppError(CONTACT_ERRORS.companyNotFound);
    const settings = await account.settings.value(contactFindingSection);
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
