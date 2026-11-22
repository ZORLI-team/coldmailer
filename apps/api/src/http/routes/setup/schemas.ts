/** Request and answer schemas of `/v1/setup` (F-009). */
import { APP_ORIGINS_MAX } from "@ce/core/constants";
import { z } from "@hono/zod-openapi";
import {
  buildBaseCredentialsSchema,
  buildBasePublicSchema,
} from "../../../platform/setup/index.ts";

const tokenField = z.string().min(1).optional().openapi({
  description:
    "The setup code from the API Worker's logs (or SETUP_TOKEN, when set), until the first admin signs in. Leave it out when signed in as an instance admin.",
});

export const verifyBodySchema = z.strictObject({ token: tokenField }).openapi("SetupVerify");

export const buildBaseBodySchema = z
  .strictObject({
    token: tokenField,
    recover: z
      .literal(true)
      .optional()
      .describe(
        "Break-glass (CR-117): with `token` set to the SETUP_TOKEN secret, replaces BuildBase's details even after the first admin, when nobody can sign in. Opens nothing else.",
      ),
    buildbase: buildBaseCredentialsSchema.describe(
      "BuildBase details from its console. The client secret and org API token go to the vault and are never answered.",
    ),
  })
  .openapi("SetupBuildBase");

const vaultHealthSchema = z.union([
  z.object({ status: z.literal("ok"), dataKeys: z.enum(["verified", "none"]) }),
  z.object({ status: z.literal("error"), code: z.string(), message: z.string() }),
]);

const accessSchema = z.enum(["setup_code", "setup_token", "admin"]).openapi({
  description:
    "What opens setup now: the setup code the API wrote to its Worker logs, the SETUP_TOKEN override, or only a signed-in instance admin.",
});

const appOriginsSchema = z
  .strictObject({
    source: z.enum(["variable", "settings", "derived"]).openapi({
      description:
        "`variable`: the APP_ORIGINS override; `settings`: saved in setup; `derived`: any https origin on `site`.",
    }),
    origins: z.array(z.string()).openapi({ description: "The exact origins allowed." }),
    site: z
      .string()
      .nullable()
      .openapi({ description: "For the derived default, the domain whose origins are allowed." }),
  })
  .openapi("SetupAppOrigins");

export const publicSetupStatusSchema = z
  .strictObject({
    status: z.enum(["required", "complete"]),
    adminClaimed: z.boolean(),
    access: accessSchema,
    vaultReady: z.boolean().openapi({
      description: "Whether MASTER_KEY is set and well formed; details follow the setup code.",
    }),
  })
  .openapi("PublicSetupStatus");

export const appOriginsBodySchema = z
  .strictObject({
    token: tokenField,
    origins: z.array(z.string().trim().min(1)).max(APP_ORIGINS_MAX).openapi({
      description:
        "Origins the app is served from, each an https origin on the API's domain. An empty list goes back to the default.",
    }),
  })
  .openapi("SetupAppOriginsBody");

export const setupStatusSchema = z
  .strictObject({
    status: z.enum(["required", "complete"]).openapi({
      description:
        "`required` until BuildBase details are saved; other routes answer 503 till then.",
    }),
    buildbase: buildBasePublicSchema.nullable(),
    adminClaimed: z.boolean().openapi({ description: "Whether the first admin has signed in." }),
    tokenAccepted: z
      .boolean()
      .openapi({ description: "Whether the setup code (or SETUP_TOKEN) still works." }),
    vault: vaultHealthSchema.openapi({ description: "Whether MASTER_KEY can open the vault." }),
    access: accessSchema,
    webhookSecret: z
      .boolean()
      .openapi({ description: "Whether BuildBase's webhook signing secret is saved." }),
    appOrigins: appOriginsSchema
      .nullable()
      .openapi({ description: "Which app origins may call the API; null when none can." }),
  })
  .openapi("SetupStatus");

export const setupAnswerSchema = z
  .strictObject({
    setup: setupStatusSchema,
    via: z.enum(["token", "admin"]).openapi({ description: "How this request was let in." }),
  })
  .openapi("SetupAnswer");
