/**
 * Stuck sends (T-053 step 7): list the messages of a thread, or of some
 * idempotency keys (an enrolment's `<id>:<position>`, a draft's
 * `<id>:<version>`), that have been `sending` longer than
 * SEND_STUCK_MINUTES (Needs a look), and let a person mark one sent or
 * failed. Only mailboxes the member may use count: their own and shared
 * ones. Reading needs `threads.read_shared`; settling `campaigns.launch`.
 */
import { CAMPAIGNS_PAGE_SIZE } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { CAMPAIGNS_LAUNCH, THREADS_READ_SHARED } from "@ce/core/permissions";
import { idPattern } from "@ce/core/ids";
import {
  jsonResponse,
  jsonBody,
  INVALID_BODY,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { createRoute, z } from "@hono/zod-openapi";
import { eq, mailboxes, messages, type Database, type Row } from "@ce/db";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { runtimeOn } from "../../sequences/deps.ts";
import { findResource } from "../../../platform/ownership/index.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { settleStuck, stuckByKeys, stuckInThread, STUCK_ERRORS } from "../stuck.ts";

const TAGS = ["sends"];

const stuckQuerySchema = z.object({
  threadId: z.string().regex(idPattern("thr")).optional(),
  keys: z
    .string()
    .optional()
    .transform((value) => (value === undefined || value === "" ? [] : value.split(",")))
    .pipe(z.array(z.string().min(1).max(200)).max(CAMPAIGNS_PAGE_SIZE))
    .openapi({
      description: "Idempotency keys, comma-separated (`<enrolment>:<step>`, `<draft>:<version>`).",
    }),
});
const messageParamsSchema = z.object({ id: z.string().regex(idPattern("msg")) });
const settleSchema = z
  .strictObject({ outcome: z.enum(["sent", "failed"]) })
  .openapi("StuckSendSettle", {
    description:
      "`sent` when it reached the prospect (check the mailbox's Sent folder), `failed` when it did not.",
  });
const stuckSchema = z
  .object({
    id: z.string(),
    mailboxId: z.string(),
    mailboxAddress: z.string().nullable().openapi({
      description: "The mailbox it was sent from; null once the mailbox is gone.",
    }),
    to: z.array(z.string()).openapi({ description: "Who it is written to." }),
    threadId: z.string().nullable(),
    purpose: z.enum(["cold", "reply"]).nullable(),
    idempotencyKey: z.string().nullable(),
    status: z.enum(["sending", "sent", "failed", "received"]),
    createdAt: z.number().int(),
  })
  .openapi("StuckSend");
const stuckListSchema = z.object({ items: z.array(stuckSchema) }).openapi("StuckSends");

type MessageRow = Row<typeof messages>;

const view = (row: MessageRow, mailboxAddress: string | null) => ({
  id: row.id,
  mailboxId: row.mailboxId,
  mailboxAddress,
  to: row.addresses.to,
  threadId: row.threadId,
  purpose: row.purpose,
  idempotencyKey: row.idempotencyKey,
  status: row.status,
  createdAt: row.createdAt,
});

async function addressOf(db: Database, workspaceId: Id<"ws">, mailboxId: string) {
  const [mailbox] = await db
    .forWorkspace(workspaceId)
    .select(mailboxes, { where: eq(mailboxes.id, mailboxId), limit: 1 });
  return mailbox?.address ?? null;
}

/** Whether the member may act for the mailbox: their own or a shared one. */
async function mayUse(
  db: Database,
  member: { workspaceId: Id<"ws">; userId: string },
  mailboxId: string,
) {
  const owner = await findResource(db, member.workspaceId, {
    resourceType: "mailbox",
    resourceId: mailboxId,
  });
  return owner !== null && (owner.scope !== "personal" || owner.ownerId === member.userId);
}

export const listStuckRoute = defineRoute({
  permission: THREADS_READ_SHARED,
  route: createRoute({
    method: "get",
    path: "/stuck",
    operationId: "listStuckSends",
    tags: TAGS,
    summary: "Messages stuck in sending (Needs a look) in a thread or under some idempotency keys",
    request: { query: stuckQuerySchema },
    responses: {
      200: jsonResponse("The stuck messages.", stuckListSchema),
      400: errorResponse("Name a thread or keys."),
      ...signInRefusals(THREADS_READ_SHARED),
    },
  }),
  handler: async (c) => {
    const member = await signedInUser(c);
    const runtime = runtimeOn(c.env);
    const { threadId, keys } = c.req.valid("query");
    const now = runtime.now();
    const rows = [
      ...(threadId === undefined
        ? []
        : await stuckInThread(runtime.db, member.workspaceId, threadId, now)),
      ...(await stuckByKeys(runtime.db, member.workspaceId, keys, now)),
    ];
    const seen = new Set<string>();
    const items = [];
    for (const row of rows) {
      if (seen.has(row.id) || !(await mayUse(runtime.db, member, row.mailboxId))) continue;
      seen.add(row.id);
      items.push(view(row, await addressOf(runtime.db, member.workspaceId, row.mailboxId)));
    }
    return c.json({ items }, 200);
  },
});

export const settleStuckRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/{id}/settle",
    operationId: "settleStuckSend",
    tags: TAGS,
    summary: "Mark a stuck message sent or failed; it is never sent again automatically",
    request: {
      params: messageParamsSchema,
      body: jsonBody(settleSchema),
    },
    responses: {
      200: jsonResponse("The message, settled.", stuckSchema),
      400: INVALID_BODY,
      ...signInRefusals(CAMPAIGNS_LAUNCH),
      404: errorResponse("No such message, or not one of your mailboxes or a shared one."),
      409: errorResponse("The message is not stuck (`send.not_stuck`)."),
    },
  }),
  handler: async (c) => {
    const member = await signedInUser(c);
    const runtime = runtimeOn(c.env);
    const [row] = await runtime.db.forWorkspace(member.workspaceId).select(messages, {
      where: eq(messages.id, c.req.valid("param").id),
      limit: 1,
    });
    if (
      row === undefined ||
      row.direction !== "outbound" ||
      !(await mayUse(runtime.db, member, row.mailboxId))
    )
      throw new AppError(STUCK_ERRORS.notFound);
    const settled = await settleStuck(
      {
        runtime,
        logger: c.get("logger"),
        actor: member.userId,
        correlationId: c.get("correlationId"),
      },
      row,
      c.req.valid("json").outcome,
    );
    return c.json(
      view(settled, await addressOf(runtime.db, member.workspaceId, settled.mailboxId)),
      200,
    );
  },
});
