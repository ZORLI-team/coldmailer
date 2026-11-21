/**
 * `PUT /v1/deployment/buildbase`: an instance admin changes BuildBase's
 * details after setup (T-087). A client secret or org API token left out
 * keeps the saved one (replace-only: neither is ever answered). First-run
 * setup's credential test runs before anything is saved (AC-F009-2); each
 * change is audited by the settings and vault changes it makes. Sensitive:
 * it needs a recent sign-in. A new org API token is used from the next call.
 */
import { createRoute } from "@hono/zod-openapi";
import { forgetServiceSessions } from "../../../platform/buildbase/index.ts";
import { setupOf } from "../../../platform/setup/index.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { signInReturnUrl } from "../setup/buildbase.ts";
import { adminOf, deploymentOf, DEPLOYMENT_UPDATE } from "./overview.ts";
import { buildBaseChangesBodySchema, deploymentSchema } from "./schemas.ts";

export const saveDeploymentBuildBaseRoute = defineRoute({
  permission: DEPLOYMENT_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/buildbase",
    operationId: "saveDeploymentBuildBase",
    tags: ["deployment"],
    summary: "Test and change BuildBase's details after setup",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: buildBaseChangesBodySchema } },
      },
    },
    responses: {
      200: {
        description: "BuildBase accepted the details and they are saved; every section after it.",
        content: { "application/json": { schema: deploymentSchema } },
      },
      400: errorResponse("The body is not valid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin, or the sign-in is not recent enough."),
      409: errorResponse("Setup changed at the same time; load it again and retry."),
      422: errorResponse(
        "BuildBase refused the details, or a secret left out has no saved value; `details.fields` names which.",
      ),
      503: errorResponse("MASTER_KEY is not usable, or BuildBase did not answer."),
    },
  }),
  handler: async (c) => {
    const userId = await adminOf(c);
    const changes = c.req.valid("json");
    const setup = setupOf(c.env, c.get("logger"));
    const returnUrl = signInReturnUrl(c.req.header("origin"), c.req.url);
    await setup.updateBuildBase(changes, { via: "admin", userId }, returnUrl);
    if (changes.apiToken !== undefined) forgetServiceSessions();
    return c.json(await deploymentOf(c, setup, userId), 200);
  },
});
