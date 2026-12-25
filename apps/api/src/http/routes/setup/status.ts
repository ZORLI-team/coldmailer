/**
 * `GET /v1/setup/status`: what anyone may know before entering the setup
 * code (D-024): whether setup is done, whether the first admin exists, what
 * opens setup now and whether MASTER_KEY is usable, so the setup page can
 * show its checklist and explain a missing MASTER_KEY at once.
 *
 * It is also the instance's first boot as far as setup is concerned: the
 * first call issues the one-time setup code and writes it to the Worker's
 * logs (never to the answer). Later calls never replace it.
 */
import { createRoute } from "@hono/zod-openapi";
import { setupOf } from "../../../platform/setup/index.ts";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { publicSetupStatusSchema } from "./schemas.ts";
import { jsonResponse } from "../platform/responses.ts";

export const setupStatusRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "get",
    path: "/status",
    operationId: "getSetupStatus",
    tags: ["setup"],
    summary: "Where first-run setup stands, without the setup code",
    responses: {
      200: jsonResponse(
        "Where setup stands; the setup code, if just issued, is in the Worker's logs.",
        publicSetupStatusSchema,
      ),
    },
  }),
  handler: async (c) => {
    const setup = setupOf(c.env, c.get("logger"));
    await setup.issueSetupCode();
    c.header("Cache-Control", "no-store");
    return c.json(await setup.publicStatus(), 200);
  },
});
