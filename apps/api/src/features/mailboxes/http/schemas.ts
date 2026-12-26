/** Request and answer schemas of `/v1/mailboxes` (F-018). */
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { MAILBOX_STATUSES } from "../list.ts";
import { VISIBILITIES } from "../model.ts";

const visibility = z.enum(VISIBILITIES).openapi({
  description:
    "`personal`: private, its content its owner's alone; `shared`: every member sees it.",
});
/** The highest TCP port; anything above it is not a server to connect to (CR-123, SEC-7). */
const HIGHEST_PORT = 65_535;
const port = z.number().int().positive().max(HIGHEST_PORT).openapi({ example: 465 });
/** A host name: letters, digits, dots and hyphens, as DNS allows. */
const host = z
  .string()
  .trim()
  .min(1)
  .max(253)
  .regex(
    /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$/,
  )
  .openapi({ example: "smtp.fastmail.com" });
const server = z.strictObject({ host, port });

export const mailboxIdParamsSchema = z.object({
  id: z
    .string()
    .regex(idPattern("mbx"))
    .openapi({ param: { name: "id", in: "path" }, example: "mbx_01JD0000000000000000000001" }),
});

export const startOAuthSchema = z
  .strictObject({
    providerAppId: z
      .string()
      .regex(idPattern("app"))
      .openapi({ description: "The provider app to sign in through." }),
    visibility,
  })
  .openapi("StartMailboxOAuth");

export const authorizationSchema = z
  .object({
    authorizationUrl: z.string().openapi({
      description: "The provider's sign-in page; the app sends the person there.",
    }),
  })
  .openapi("MailboxAuthorization");

export const callbackQuerySchema = z.object({
  state: z.string().max(512).optional(),
  code: z.string().max(4096).optional(),
  error: z.string().max(512).optional(),
  error_description: z.string().max(2048).optional(),
  scope: z.string().max(4096).optional(),
});

export const smtpMailboxSchema = z
  .strictObject({
    address: z.email().max(320).openapi({ example: "sam@trybrightside.co" }),
    displayName: z.string().trim().min(1).max(200).nullable().optional(),
    username: z.string().min(1).max(320).optional().openapi({
      description: "The sign-in name, when it is not the address.",
    }),
    password: z.string().min(1).max(1024).openapi({
      description: "Often an app password. Stored in the vault and never answered back.",
    }),
    smtp: server.openapi({ description: "Port 465 (TLS) or 587 (STARTTLS)." }),
    imap: server.openapi({ description: "Port 993 (TLS)." }),
    visibility,
    verificationCode: z
      .string()
      .regex(/^\d{6}$/)
      .optional()
      .openapi({
        description:
          "Hosted mode: the 6-digit code from the check email, after a 409 `mailbox.address_unproven`.",
      }),
  })
  .openapi("SmtpMailbox");

export const mailboxSchema = z
  .object({
    id: z.string(),
    address: z.string(),
    displayName: z.string().nullable(),
    provider: z.enum(["google", "microsoft", "smtp"]).openapi({
      description:
        "`microsoft` only for a mailbox connected before CR-146: it no longer sends or reads, and can only be removed.",
    }),
    providerAppId: z.string().nullable(),
    visibility,
    mine: z.boolean().openapi({ description: "The viewer connected it and may remove it." }),
    status: z.enum(MAILBOX_STATUSES),
    connectedAt: z.number().int(),
  })
  .openapi("Mailbox");

export const mailboxListSchema = z.object({ items: z.array(mailboxSchema) }).openapi("MailboxList");

export const connectedSchema = z
  .object({ mailbox: mailboxSchema, reconnected: z.boolean() })
  .openapi("ConnectedMailbox");

export const removedSchema = z
  .object({
    removed: z.object({
      id: z.string(),
      revokedAtProvider: z.boolean().openapi({
        description: "The provider confirmed the tokens are revoked (false for SMTP and IMAP).",
      }),
    }),
  })
  .openapi("RemovedMailbox");

export const connectOptionsSchema = z
  .object({
    apps: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        provider: z.literal("google"),
        scope: z.enum(["workspace", "instance"]),
      }),
    ),
    available: z
      .object({ google: z.boolean(), smtp: z.boolean() })
      .openapi({ description: "Whether this server has the adapter to connect each kind." }),
    smtpPorts: z.array(z.number().int()),
    imapPorts: z.array(z.number().int()),
  })
  .openapi("MailboxConnectOptions");
