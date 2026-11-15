/** Request and answer schemas of `/v1/setup` (F-009). */
import { z } from "@hono/zod-openapi";
import {
  buildBaseCredentialsSchema,
  buildBasePublicSchema,
} from "../../../platform/setup/index.ts";

const tokenField = z.string().min(1).optional().openapi({
  description:
    "SETUP_TOKEN, until the first admin signs in. Leave it out when signed in as an instance admin.",
});

export const verifyBodySchema = z.strictObject({ token: tokenField }).openapi("SetupVerify");

export const buildBaseBodySchema = z
  .strictObject({
    token: tokenField,
    buildbase: buildBaseCredentialsSchema.describe(
      "BuildBase details from its console. The client secret and org API token go to the vault and are never answered.",
    ),
  })
  .openapi("SetupBuildBase");

const vaultHealthSchema = z.union([
  z.object({ status: z.literal("ok"), dataKeys: z.enum(["verified", "none"]) }),
  z.object({ status: z.literal("error"), code: z.string(), message: z.string() }),
]);

export const setupStatusSchema = z
  .strictObject({
    status: z.enum(["required", "complete"]).openapi({
      description:
        "`required` until BuildBase details are saved; other routes answer 503 till then.",
    }),
    buildbase: buildBasePublicSchema.nullable(),
    adminClaimed: z.boolean().openapi({ description: "Whether the first admin has signed in." }),
    tokenAccepted: z.boolean().openapi({ description: "Whether SETUP_TOKEN still works." }),
    vault: vaultHealthSchema.openapi({ description: "Whether MASTER_KEY can open the vault." }),
  })
  .openapi("SetupStatus");

export const setupAnswerSchema = z
  .strictObject({
    setup: setupStatusSchema,
    via: z.enum(["token", "admin"]).openapi({ description: "How this request was let in." }),
  })
  .openapi("SetupAnswer");
