/**
 * Provider keys (D-024: kept in the vault, entered in Settings: models): a
 * workspace admin saves or forgets the workspace's key for a provider; the
 * instance admin the instance's. A key is a secret, so changes need a
 * recent sign-in, and it is answered only masked.
 */
import { modelProviders } from "@ce/adapters/models";
import { AppError } from "@ce/core/errors";
import { MODEL_ERRORS } from "@ce/core/models";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import { forgetKey, saveKey, type KeyAccount } from "../keys.ts";
import { actorOf, changeOf, modelsOf } from "./context.ts";
import { keyAnswerSchema, providerKeySchema, providerParamsSchema } from "./schemas.ts";
import { MODELS_UPDATE } from "./workspace-routes.ts";

export const INSTANCE_MODELS_UPDATE = "instance_settings.update";

function keyedProvider(id: string): string {
  const manifest = modelProviders.find(id);
  if (manifest === null)
    throw new AppError(MODEL_ERRORS.unknownProvider, { details: { provider: id } });
  if (manifest.key === "none")
    throw new AppError(MODEL_ERRORS.invalidProfile, {
      details: { reason: "this provider takes no key" },
    });
  return manifest.id;
}

const answer = (description: string) => ({
  description,
  content: { "application/json": { schema: keyAnswerSchema } },
});

function keyRoutes(scope: "workspace" | "instance") {
  const instance = scope === "instance";
  const prefix = instance ? "/instance/keys/{provider}" : "/keys/{provider}";
  const name = instance ? "InstanceModelProviderKey" : "ModelProviderKey";
  const permission = instance ? INSTANCE_MODELS_UPDATE : MODELS_UPDATE;
  const accountOf = async (c: Context<AppEnv>): Promise<KeyAccount> =>
    instance ? null : (await changeOf(c)).workspaceId;
  const refused = errorResponse(`Missing \`${permission}\`, or the sign-in is not recent enough.`);

  const save = defineRoute({
    permission,
    recentSignIn: true,
    route: createRoute({
      method: "put",
      path: prefix,
      operationId: `save${name}`,
      tags: ["models"],
      summary: instance
        ? "Save the instance's key for a model provider"
        : "Save this workspace's key for a model provider",
      request: {
        params: providerParamsSchema,
        body: { required: true, content: { "application/json": { schema: providerKeySchema } } },
      },
      responses: {
        200: answer("The key is saved; only its masked form is answered."),
        400: errorResponse("The body is not a key."),
        401: errorResponse("Not signed in."),
        403: refused,
        422: errorResponse("No such provider is installed, or it takes no key."),
        503: errorResponse("MASTER_KEY cannot open the vault."),
      },
    }),
    handler: async (c) => {
      const change = await actorOf(c);
      const provider = keyedProvider(c.req.valid("param").provider);
      const masked = await saveKey(
        modelsOf(c),
        await accountOf(c),
        provider,
        c.req.valid("json").key,
        change,
      );
      return c.json({ provider, masked }, 200);
    },
  });

  const forget = defineRoute({
    permission,
    recentSignIn: true,
    route: createRoute({
      method: "delete",
      path: prefix,
      operationId: `forget${name}`,
      tags: ["models"],
      summary: instance
        ? "Forget the instance's key for a model provider"
        : "Forget this workspace's key for a model provider",
      request: { params: providerParamsSchema },
      responses: {
        200: answer("No key is kept for the provider here."),
        401: errorResponse("Not signed in."),
        403: refused,
        422: errorResponse("No such provider is installed, or it takes no key."),
      },
    }),
    handler: async (c) => {
      const change = await actorOf(c);
      const provider = keyedProvider(c.req.valid("param").provider);
      await forgetKey(modelsOf(c), await accountOf(c), provider, change);
      return c.json({ provider, masked: null }, 200);
    },
  });
  return [save, forget] as const;
}

export const [saveModelKeyRoute, forgetModelKeyRoute] = keyRoutes("workspace");
export const [saveInstanceModelKeyRoute, forgetInstanceModelKeyRoute] = keyRoutes("instance");
