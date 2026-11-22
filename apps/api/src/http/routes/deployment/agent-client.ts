/**
 * `PUT /v1/deployment/agent-client` and `DELETE /v1/deployment/agent-client`
 * (CR-111): an instance admin saves or removes the BuildBase auth client AI
 * agents sign in with (type "OAuth 2.0 provider"). Its secret is
 * replace-only: left out, the saved one is kept, and it is never answered
 * (only masked). The secret's change is audited by the vault, the client
 * id's by the settings section `mcp_agent_client`. Sensitive: both need a
 * recent sign-in. Without an agent client, agents cannot sign in (the
 * owner's decision: MCP never uses the web sign-in client).
 */
import { createRoute } from "@hono/zod-openapi";
import { placeOf, removeAgentClient, saveAgentClient } from "../../../mcp/index.ts";
import { setupOf } from "../../../platform/setup/index.ts";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { adminOf, deploymentOf, DEPLOYMENT_UPDATE } from "./overview.ts";
import { agentClientBodySchema, deploymentSchema } from "./schemas.ts";

const answered = {
  description: "Saved; every section after it.",
  content: { "application/json": { schema: deploymentSchema } },
} as const;

export const saveAgentClientRoute = defineRoute({
  permission: DEPLOYMENT_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: "/agent-client",
    operationId: "saveDeploymentAgentClient",
    tags: ["deployment"],
    summary: "Save the BuildBase auth client AI agents sign in with",
    description:
      "The client id and secret of the BuildBase auth client of type OAuth 2.0 provider whose " +
      "application token URL is `<api>/v1/mcp/token`. BuildBase signs its agent token requests " +
      "with this secret. Leave the secret out to keep the saved one; it is never answered.",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: agentClientBodySchema } },
      },
    },
    responses: {
      200: answered,
      400: errorResponse("The body is not valid."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin, or the sign-in is not recent enough."),
      409: errorResponse("The agent client changed at the same time; load it again and retry."),
      422: errorResponse("The secret was left out and none is saved; `details.fields` names it."),
      503: errorResponse("MASTER_KEY is not usable."),
    },
  }),
  handler: async (c) => {
    const userId = await adminOf(c);
    await saveAgentClient(placeOf(c), c.req.valid("json"), userId);
    return c.json(await deploymentOf(c, setupOf(c.env, c.get("logger")), userId), 200);
  },
});

export const removeAgentClientRoute = defineRoute({
  permission: DEPLOYMENT_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "delete",
    path: "/agent-client",
    operationId: "removeDeploymentAgentClient",
    tags: ["deployment"],
    summary: "Remove the agent client; agents cannot sign in until one is saved again",
    responses: {
      200: { ...answered, description: "Removed; every section after it." },
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin, or the sign-in is not recent enough."),
      409: errorResponse("The agent client changed at the same time; load it again and retry."),
      503: errorResponse("MASTER_KEY is not usable."),
    },
  }),
  handler: async (c) => {
    const userId = await adminOf(c);
    await removeAgentClient(placeOf(c), userId);
    return c.json(await deploymentOf(c, setupOf(c.env, c.get("logger")), userId), 200);
  },
});
