/** Request and answer schemas of `/v1/provider-apps` (F-017). */
import { z } from "@hono/zod-openapi";
import { HEALTH_STATUSES } from "../health.ts";
import { AUDIENCES, DAY_PATTERN, PROVIDERS, PUBLISHING_STATUSES } from "../model.ts";

const provider = z.enum(PROVIDERS).openapi({ description: "Google or Microsoft." });
const audience = z.enum(AUDIENCES).openapi({
  description:
    "Google: `internal` (one Google Workspace) or `external`. Microsoft: `single_tenant` or `multi_tenant`.",
});
const publishingStatus = z.enum(PUBLISHING_STATUSES).openapi({
  description:
    "External Google apps only: `testing` (Google ends sign-ins after 7 days) or `production`.",
});
const text = z.string().trim().min(1);
const day = z.string().regex(DAY_PATTERN);

const tenantId = text.nullable().openapi({
  description: "Single-tenant Microsoft apps only: the directory (tenant) id or domain.",
});
const pubsubTopic = text.nullable().openapi({
  description: "Google apps only, optional: `projects/<project>/topics/<topic>` for Gmail push.",
  example: "projects/acme-mail/topics/gmail-push",
});
const secretExpiresOn = day.nullable().openapi({
  description: "Microsoft apps only, optional: the day the client secret expires (`YYYY-MM-DD`).",
  example: "2027-05-31",
});
const clientSecret = z.string().min(1).openapi({
  description: "Stored in the vault and never answered back; only its masked form is.",
});

export const newProviderAppSchema = z
  .strictObject({
    provider,
    name: text.openapi({
      description: "What members pick the app by.",
      example: "Client X Google",
    }),
    clientId: text,
    clientSecret,
    audience,
    publishingStatus: publishingStatus.nullable().optional(),
    tenantId: tenantId.optional(),
    pubsubTopic: pubsubTopic.optional(),
    secretExpiresOn: secretExpiresOn.optional(),
  })
  .openapi("NewProviderApp");

export const providerAppChangesSchema = z
  .strictObject({
    name: text.optional(),
    clientId: text.optional(),
    clientSecret: clientSecret.optional(),
    audience: audience.optional(),
    publishingStatus: publishingStatus.nullable().optional(),
    tenantId: tenantId.optional(),
    pubsubTopic: pubsubTopic.optional(),
    secretExpiresOn: secretExpiresOn.optional(),
    disabled: z.boolean().optional().openapi({
      description: "True disables the app: no new mailbox connects through it.",
    }),
  })
  .openapi("ProviderAppChanges");

export const providerAppParamsSchema = z.object({
  id: z
    .string()
    .regex(/^app_[0-9A-HJKMNP-TV-Z]{26}$/)
    .openapi({ param: { name: "id", in: "path" }, example: "app_01JD0000000000000000000000" }),
});

export const providerAppSchema = z
  .object({
    id: z.string(),
    provider,
    name: z.string(),
    scope: z.enum(["workspace", "instance"]).openapi({
      description: "`workspace`: this workspace's own app. `instance`: every workspace may use it.",
    }),
    clientId: z.string(),
    secretMasked: z.string().openapi({ example: "••••4f2a" }),
    audience,
    publishingStatus: publishingStatus.nullable(),
    tenantId: z.string().nullable(),
    pubsubTopic: z.string().nullable(),
    secretExpiresOn: z.string().nullable(),
    disabled: z.boolean(),
    brokenAt: z.number().int().nullable(),
    redirectUri: z.string().openapi({
      description: "The redirect URI to register with the provider for this app.",
    }),
    pushEndpoint: z.string().nullable().openapi({
      description:
        "A Google app with a Pub/Sub topic: the push endpoint to give its push subscription. Null otherwise.",
    }),
    health: z.object({
      status: z.enum(HEALTH_STATUSES),
      usable: z.boolean().openapi({ description: "Whether mailboxes may connect through it." }),
      mailboxes: z.number().int().nonnegative(),
      refreshFailures: z.number().int().nonnegative().openapi({
        description: "Token refreshes that failed in the last 24 hours.",
      }),
      secretExpiresInDays: z.number().int().nullable(),
    }),
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
  })
  .openapi("ProviderApp");

export const providerAppListSchema = z
  .object({
    items: z.array(providerAppSchema),
    redirectUri: z.string().openapi({
      description: "The redirect URI to register with the provider for any app added here.",
      example: "https://api.example.com/v1/mailboxes/oauth/callback",
    }),
  })
  .openapi("ProviderAppList");

export const providerAppAnswerSchema = z
  .object({ providerApp: providerAppSchema })
  .openapi("ProviderAppAnswer");
