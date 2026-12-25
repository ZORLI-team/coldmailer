/**
 * Account memory's Workers test harness, on drafting's (local D1 and R2, a
 * fake clock, recording queues, the fake SMTP and IMAP servers and the fake
 * model server): emails written to people at a company, their replies (with
 * colleagues copied in) delivered and read, the queued events run through
 * the Worker's handlers, and the API called as a member through guards that
 * let every workspace key through but `ownership.manage`. Every address is
 * on a reserved `.example` domain. Fake values only.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { asc, eq, threads, type Row } from "@ce/db";
import { gmailReply, type MimeParty } from "@ce/testing/fixtures/mime";
import type { ChatRequest } from "@ce/testing/models";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll } from "vitest";
import { API_ORIGIN, APP_ORIGIN, CONFIGURED, testApp } from "../../../http/fixtures/http.ts";
import { setPermissionGuard, type PermissionGuard } from "../../../http/registry.ts";
import { setCallerResolver, type CallerResolver } from "../../../http/routes/events/caller.ts";
import { useDrafting } from "../../drafting/fixtures/drafting.ts";
import {
  clock,
  db,
  runHandlers,
  server,
  type ReadableMailbox,
} from "../../triage/fixtures/triage.ts";
import {
  coldEmail,
  masterKey,
  messageRow,
  sendContext,
  servers,
} from "../../send/fixtures/send.ts";
import { send } from "../../send/index.ts";

export {
  connectedSmtp,
  logs,
  provisionedWorkspace,
  runHandlers,
  server,
} from "../../triage/fixtures/triage.ts";
export {
  defineSource,
  draftAnswer,
  draftingCalls,
  draftRows,
  draftWith,
  labelAs,
  offerFacts,
} from "../../drafting/fixtures/drafting.ts";
export { clock, db };

const WORKSPACE = "X-Test-Workspace";
const USER = "X-Test-User";
const { app } = testApp();
const bindings = { ...env, ...CONFIGURED, MASTER_KEY: masterKey };

export function useAccounts(): void {
  useDrafting();
  let guard: PermissionGuard | undefined;
  let resolver: CallerResolver | undefined;
  beforeAll(() => {
    guard = setPermissionGuard((_c, permission) =>
      permission === "ownership.manage"
        ? Promise.reject(new AppError(CORE_ERRORS.forbidden, { details: { permission } }))
        : Promise.resolve(),
    );
    resolver = setCallerResolver((c) =>
      Promise.resolve({
        userId: c.req.header(USER) ?? null,
        workspaceId: c.req.header(WORKSPACE) as Id<"ws">,
      }),
    );
  });
  afterAll(() => {
    if (guard !== undefined) setPermissionGuard(guard);
    if (resolver !== undefined) setCallerResolver(resolver);
  });
}

/** Calls the API as `userId` in `workspaceId`. */
export function api(
  method: string,
  path: string,
  as: { workspaceId: Id<"ws">; userId: string },
  body?: unknown,
) {
  const headers = new Headers({ Origin: APP_ORIGIN, "Content-Type": "application/json" });
  headers.set(USER, as.userId);
  headers.set(WORKSPACE, as.workspaceId);
  return app.request(
    `${API_ORIGIN}${path}`,
    { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    bindings,
  );
}

export interface Sent {
  readonly messageId: Id<"msg">;
  readonly rfcMessageId: string;
  readonly subject: string;
  readonly to: MimeParty;
}

/**
 * Our email to `to`, sent through `send` (a sequence's first step, or a
 * reply written `within` a thread), then threaded and linked.
 */
export async function writeTo(
  mailbox: ReadableMailbox,
  to: MimeParty,
  body: string,
  subject = "Supplier payments",
  within?: { readonly threadId: Id<"thr">; readonly after: Sent },
): Promise<Sent> {
  const message = coldEmail(mailbox, {
    to: [to],
    template: { kind: "inline", subject, body },
    values: { data: {}, ai: {} },
    ...(within === undefined
      ? {}
      : {
          purpose: "reply",
          thread: {
            threadId: within.threadId,
            inReplyTo: within.after.rfcMessageId,
            references: [within.after.rfcMessageId],
            providerThreadId: null,
          },
        }),
  });
  let outcome = await send(sendContext(), message);
  if (outcome.outcome === "deferred") {
    clock.set(outcome.retryAt);
    outcome = await send(sendContext(), message);
  }
  if (outcome.outcome !== "sent") throw new Error(`not sent: ${outcome.outcome}`);
  const row = await messageRow(mailbox.workspaceId, outcome.messageId);
  if (row === undefined) throw new Error("the sent message has no row");
  await settle(mailbox.workspaceId);
  return { messageId: outcome.messageId, rfcMessageId: row.rfcMessageId, subject: row.subject, to };
}

/** Their reply to `sent`, from `from` and copying `cc`, delivered and read. */
export async function replyFrom(
  mailbox: ReadableMailbox,
  sent: Sent,
  from: MimeParty,
  text: string,
  cc: readonly MimeParty[] = [],
): Promise<void> {
  clock.advance(60_000);
  const reply = gmailReply({
    from,
    to: mailbox.me,
    cc: [...cc],
    subject: sent.subject,
    inReplyTo: sent.rfcMessageId,
    text,
    quote: "Earlier message",
    at: clock.now(),
  });
  await servers.deliver(mailbox.address, reply.raw);
  await mailbox.read();
}

/** Runs the threading and account handlers on what is queued, until nothing new is. */
export async function settle(workspaceId: Id<"ws">): Promise<void> {
  for (let round = 0; round < 3; round += 1)
    await runHandlers(workspaceId, ["message.sent", "thread.matched"]);
}

export async function threadsOf(workspaceId: Id<"ws">): Promise<Row<typeof threads>[]> {
  return await db()
    .forWorkspace(workspaceId)
    .select(threads, { orderBy: [asc(threads.createdAt), asc(threads.id)] });
}

export async function threadOf(workspaceId: Id<"ws">, threadId: string) {
  const [row] = await db()
    .forWorkspace(workspaceId)
    .select(threads, { where: eq(threads.id, threadId), limit: 1 });
  return row;
}

/** Whether a model request is the suggested-commitments reader (CR-131). */
export function isSuggesting(request: ChatRequest): boolean {
  return JSON.stringify(request.messages).includes("what it commits their company to");
}

/** Scripts the suggested-commitments reader's next answer (CR-131). */
export function suggestWith(commitments: readonly Record<string, unknown>[]): void {
  server.reply({ match: isSuggesting, content: { commitments: [...commitments] } });
}

/** The suggested-commitments model calls this test made. */
export function suggestingCalls() {
  return server.calls.filter((call) =>
    JSON.stringify(call.body).includes("what it commits their company to"),
  );
}
