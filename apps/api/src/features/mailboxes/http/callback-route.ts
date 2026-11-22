/**
 * `GET /v1/mailboxes/oauth/callback` (AC-F018-1): where Google and Microsoft
 * send the person after they sign in (PROVIDER_APP_REDIRECT_PATH, the
 * redirect URI registered on every provider app). It is `public`: the
 * one-time state, issued to a signed-in member with `mailboxes.connect`,
 * stands for them, and PKCE binds the code to the flow that state started.
 * The browser that comes back must be signed in as that member, or nothing
 * is connected (`mailbox.oauth_other_person`, CR-123).
 * The person is sent back to the app's connect screen with the mailbox or
 * the problem; a state that is unknown, used or expired answers 400. Not
 * in openapi.json: the typed client never calls it.
 */
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { defineRoute, PUBLIC } from "../../../http/registry.ts";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { completeOAuth } from "../oauth/callback.ts";
import { mailboxesOf, returnUrl } from "./context.ts";
import { callbackQuerySchema } from "./schemas.ts";

const FOUND = 302;

/** The signed-in person of this browser (the session cookie the redirect carries), or null. */
async function browserUser(c: Context<AppEnv>): Promise<string | null> {
  try {
    return (await callerOf(c)).userId;
  } catch {
    return null;
  }
}

export const oauthCallbackRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "get",
    path: "/oauth/callback",
    operationId: "completeMailboxOAuth",
    // A browser redirect for the provider, not an API call: left out of the
    // OpenAPI document and the typed client (it answers 302, never JSON).
    hide: true,
    tags: ["mailboxes"],
    summary: "The OAuth redirect URI: finish connecting a Google or Microsoft mailbox",
    request: { query: callbackQuerySchema },
    responses: {
      302: {
        description:
          "Back to the app's `/mailboxes/connect`, with `connected=<mailbox id>` (and " +
          "`reconnected=1`) or `problem=<error code>`.",
      },
      400: errorResponse("The state is missing, unknown, already used or expired."),
    },
  }),
  handler: async (c) => {
    const result = await completeOAuth(
      await mailboxesOf(c),
      c.req.valid("query"),
      await browserUser(c),
    );
    const outcome: Record<string, string> = {};
    if ("problem" in result) outcome["problem"] = result.problem;
    else {
      outcome["connected"] = result.mailboxId;
      if (result.reconnect) outcome["reconnected"] = "1";
    }
    return c.redirect(returnUrl(result.returnTo, outcome), FOUND);
  },
});
