/** Request and answer schemas of `/v1/domains` (F-022). */
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { DNS_RECORDS } from "../model.ts";
import { WRITABLE_RECORDS } from "../cloudflare/write.ts";

export const domainIdParamsSchema = z.object({
  id: z
    .string()
    .regex(idPattern("dom"))
    .openapi({ param: { name: "id", in: "path" }, example: "dom_01JD0000000000000000000001" }),
});

const selector = z.string().trim().max(253).nullable().openapi({
  description: "The DKIM selector to check, such as `google`; null checks the usual ones.",
  example: "google",
});

export const newDomainSchema = z
  .strictObject({
    domain: z.string().trim().min(1).max(253).openapi({ example: "trybrightside.co" }),
    dkimSelector: selector.optional(),
  })
  .openapi("NewSendingDomain");

export const domainChangesSchema = z
  .strictObject({ dkimSelector: selector })
  .openapi("SendingDomainChanges");

const fixSchema = z
  .object({
    type: z.enum(["MX", "TXT", "CNAME"]),
    host: z.string(),
    value: z.string().nullable().openapi({
      description: "The value to enter, or null when only the mail provider can give it.",
    }),
    writable: z.boolean().openapi({ description: "Cloudflare can write it for you." }),
  })
  .openapi("DnsRecordFix");

const recordSchema = z
  .object({
    kind: z.enum(DNS_RECORDS),
    status: z.enum(["pass", "missing", "invalid", "lookup_failed"]),
    problem: z.string().nullable().openapi({
      description:
        "Why it is invalid: `null_mx`, `multiple_records`, `allows_anyone`, `no_policy` or `key_revoked`.",
    }),
    warning: z.enum(["no_reports"]).nullable().openapi({
      description:
        "What to improve on a record that passes, with the change in `fix`; it never pauses sends. `no_reports`: the DMARC record names no address for reports (`rua`).",
    }),
    found: z.array(z.string()),
    selector: z.string().nullable(),
    fix: fixSchema.nullable(),
  })
  .openapi("DnsRecordCheck");

const problems = z.number().int().nonnegative();

const deliverySchema = z
  .object({
    windowDays: z.number().int().positive().openapi({ description: "The days it covers." }),
    sent: problems.openapi({ description: "Emails its mailboxes sent." }),
    bounced: problems.openapi({ description: "Sent to an address that does not work." }),
    refused: problems.openapi({
      description:
        "Turned down by a spam filter or sender rule: an early sign of a damaged domain.",
    }),
    softBounced: problems.openapi({ description: "Delayed, or not delivered for another reason." }),
    complained: problems.openapi({
      description:
        "Reported as spam, in reports a provider sent. Gmail sends none, so this is not a spam rate: Gmail shows its own in Google Postmaster Tools.",
    }),
  })
  .openapi("DomainDelivery");

const blocklistSchema = z
  .object({
    list: z.enum(["nordspam"]),
    status: z.enum(["clear", "listed", "unknown"]).openapi({
      description:
        "`listed`: the list names the domain as seen in spam. `unknown`: the list did not answer. It never pauses sends.",
    }),
  })
  .openapi("DomainBlocklist");

export const domainSchema = z
  .object({
    id: z.string(),
    domain: z.string(),
    status: z.enum(["pending", "passing", "failing"]),
    dkimSelector: z.string().nullable(),
    checkedAt: z.number().int().nullable(),
    failingSince: z.number().int().nullable(),
    main: z.boolean().openapi({
      description: "The workspace's main domain, blocked for cold campaigns.",
    }),
    sendsPaused: z.boolean().openapi({
      description: "Its mailboxes may not send until all four records pass.",
    }),
    mailboxes: z.object({ addresses: z.array(z.string()), max: z.number().int() }),
    delivery: deliverySchema,
    records: z.array(recordSchema),
    blocklists: z.array(blocklistSchema),
  })
  .openapi("SendingDomain");

export const cloudflareConnectionSchema = z
  .object({ connected: z.boolean(), masked: z.string().nullable() })
  .openapi("CloudflareConnection");

export const domainListSchema = z
  .object({
    items: z.array(domainSchema),
    suggestions: z.array(z.string()).openapi({
      description: "Domains of connected mailboxes that are not sending domains yet.",
    }),
    mainDomain: z.string().nullable(),
    cloudflare: cloudflareConnectionSchema,
  })
  .openapi("SendingDomainList");

export const domainAnswerSchema = z.object({ domain: domainSchema }).openapi("SendingDomainAnswer");

export const removedDomainSchema = z
  .object({ removed: z.object({ id: z.string() }) })
  .openapi("RemovedSendingDomain");

export const writeRecordsSchema = z
  .strictObject({ records: z.array(z.enum(WRITABLE_RECORDS)).min(1).max(WRITABLE_RECORDS.length) })
  .openapi("DnsRecordWrite");

export const writtenRecordsSchema = z
  .object({
    domain: domainSchema,
    outcomes: z.array(
      z.object({ record: z.enum(WRITABLE_RECORDS), result: z.enum(["written", "present"]) }),
    ),
  })
  .openapi("DnsRecordsWritten");

export const cloudflareTokenSchema = z
  .strictObject({
    token: z.string().trim().min(1).max(512).openapi({
      description:
        "A Cloudflare API token with Zone, DNS, Edit. Stored in the vault, never shown again.",
    }),
  })
  .openapi("CloudflareToken");
