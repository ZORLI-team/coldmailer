/** Request and answer schemas of `/v1/tracking-domains` (F-045). */
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { TRACKING_PROBLEMS } from "../model.ts";

export const trackingDomainIdParamsSchema = z.object({
  id: z
    .string()
    .regex(idPattern("dom"))
    .openapi({ param: { name: "id", in: "path" }, example: "dom_01JD0000000000000000000001" }),
});

const website = z.string().trim().max(2048).nullable().openapi({
  description:
    "Where the hostname's root path redirects: the company's website (https). Null or empty: the hostname's parent domain.",
  example: "https://brightside.com",
});

export const newTrackingDomainSchema = z
  .strictObject({
    hostname: z.string().trim().min(1).max(253).openapi({ example: "track.brightside.com" }),
    websiteUrl: website.optional(),
  })
  .openapi("NewTrackingDomain");

export const trackingDomainChangesSchema = z
  .strictObject({ websiteUrl: website })
  .openapi("TrackingDomainChanges");

export const trackingDomainSchema = z
  .object({
    id: z.string(),
    hostname: z.string(),
    websiteUrl: z.string(),
    status: z.enum(["pending", "active", "paused"]).openapi({
      description:
        "`pending` until Cloudflare sees the CNAME and issues the certificate; `active` while new emails may use it; `paused` when a check found it broken after it was active.",
    }),
    problem: z.enum(TRACKING_PROBLEMS).nullable(),
    hostnameStatus: z.string().nullable().openapi({ description: "Cloudflare's hostname status." }),
    certificateStatus: z
      .string()
      .nullable()
      .openapi({ description: "Cloudflare's certificate status." }),
    checkedAt: z.number().int().nullable(),
    activeSince: z.number().int().nullable(),
    pausedSince: z.number().int().nullable(),
    cname: z
      .object({ type: z.literal("CNAME"), host: z.string(), value: z.string().nullable() })
      .openapi({ description: "The record to add at the company's DNS host." }),
    tracking: z.boolean().openapi({ description: "New emails are tracked through it." }),
  })
  .openapi("TrackingDomain");

export const trackingDomainListSchema = z
  .object({
    items: z.array(trackingDomainSchema),
    max: z.number().int(),
    setup: z.object({ configured: z.boolean(), cnameTarget: z.string().nullable() }).openapi({
      description: "Whether the instance has Cloudflare for SaaS set up, and the CNAME target.",
    }),
  })
  .openapi("TrackingDomainList");

export const trackingDomainAnswerSchema = z
  .object({ domain: trackingDomainSchema })
  .openapi("TrackingDomainAnswer");

export const removedTrackingDomainSchema = z
  .object({ removed: z.object({ id: z.string() }) })
  .openapi("RemovedTrackingDomain");

export const saasConnectionSchema = z
  .object({
    configured: z.boolean(),
    zoneId: z.string().nullable(),
    zoneName: z.string().nullable(),
    cnameTarget: z.string().nullable(),
    masked: z.string().nullable().openapi({ description: "The token, masked." }),
  })
  .openapi("TrackingDomainsSetup");

export const saasSetupSchema = z
  .strictObject({
    zoneId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]{1,64}$/)
      .openapi({
        description: "The Cloudflare for SaaS zone's id.",
        example: "023e105f4ecef8ad9ca31a8372d0c353",
      }),
    token: z.string().trim().min(1).max(512).openapi({
      description:
        "A Cloudflare API token with Zone, SSL and Certificates, Edit on the zone. Stored in the vault, never shown again.",
    }),
    cnameTarget: z.string().trim().max(253).nullable().optional().openapi({
      description: "The hostname customers CNAME to; the zone's fallback origin when left out.",
      example: "track.example.com",
    }),
  })
  .openapi("TrackingDomainsSetupChange");
