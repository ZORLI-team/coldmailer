/**
 * Triage's Workers test harness, on the inbound sync's (local D1 and R2, a
 * fake clock, recording queues, the fake SMTP and IMAP servers and Gmail):
 * the model network replaced by a fake Workers AI binding over a fake model
 * server from @ce/testing, either scripted per test (`server`) or answering
 * with the reference stand-in (`useReference`). No test reaches Workers AI,
 * a model provider or a real mail host. Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { asc, modelUsage, triageResults } from "@ce/db";
import type { MimeParty } from "@ce/testing/fixtures/mime";
import { gmailReply } from "@ce/testing/fixtures/mime";
import { referenceTriageServer } from "@ce/testing/fixtures/triage";
import {
  createFakeModelServer,
  fakeWorkersAiBinding,
  type FakeModelServer,
} from "@ce/testing/models";
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { createSettings, type SettingsCache } from "../../../platform/settings/index.ts";
import { vault } from "../../mailboxes/fixtures/mailboxes-api.ts";
import type { ModelsContext } from "../../models/context.ts";
import { setModelNetwork, type ModelNetwork } from "../../models/network.ts";
import {
  clock,
  db,
  logs,
  queues,
  servers,
  useInbound,
  type ReadableMailbox,
  type SentCold,
} from "../../inbound/fixtures/inbound.ts";

export {
  connectedSmtp,
  eventsOfType,
  later,
  provisionedWorkspace,
  runHandlers,
  sendCold,
  syncedRows,
  threadRows,
  type ReadableMailbox,
  type SentCold,
} from "../../inbound/fixtures/inbound.ts";
export { clock, db, logs, queues, servers };

/** The scripted model server (the default for each test). */
export const server = createFakeModelServer();
/** The reference stand-in, for tests that read many replies. */
export const reference = referenceTriageServer();

let current: FakeModelServer = server;

function network(): ModelNetwork {
  return {
    fetch: () => Promise.resolve(new Response("no gateway in triage tests", { status: 404 })),
    binding: () => fakeWorkersAiBinding(current),
  };
}

export function useTriage(): void {
  useInbound();
  let previous: ModelNetwork | null = null;
  beforeAll(() => {
    previous = setModelNetwork(network());
  });
  afterEach(() => {
    current = server;
    server.reset();
    reference.reset();
  });
  afterAll(() => {
    if (previous !== null) setModelNetwork(previous);
  });
}

/** Answers this test's model calls with the reference stand-in. */
export function useReference(): void {
  current = reference;
}

/** The model calls this test made, through whichever server answered. */
export function modelCalls() {
  return [...server.calls, ...reference.calls];
}

const NO_CACHE: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

/** The model layer as the handler builds it, on the harness. */
export function modelsContext(): ModelsContext {
  const runtime = createEventRuntime(env, { now: () => clock.now(), producers: queues.producers });
  const logger = createLogger({
    correlationId: newId("cor"),
    sink: (_level, line) => logs.push(line),
  });
  return {
    runtime,
    vault: vault(),
    logger,
    settings: createSettings({ runtime, cache: NO_CACHE, logger }),
    network: network(),
    binding: fakeWorkersAiBinding(current),
    elapsed: () => clock.now(),
  };
}

export const PROSPECT_NAME = "Priya Shah";

/** The prospect's reply to a cold email, as Gmail sends it, delivered to the mailbox. */
export async function replyTo(
  mailbox: ReadableMailbox,
  cold: SentCold,
  text: string,
  options: { from?: MimeParty; quote?: string } = {},
): Promise<string> {
  const reply = gmailReply({
    from: options.from ?? cold.to,
    to: mailbox.me,
    subject: cold.subject,
    inReplyTo: cold.rfcMessageId,
    text,
    quote: options.quote ?? "Hi Priya, worth a quick look?",
    at: clock.now(),
  });
  await servers.deliver(mailbox.address, reply.raw);
  await mailbox.read();
  return reply.messageId;
}

/** The workspace's triage rows, oldest first. */
export async function triageRows(workspaceId: Id<"ws">) {
  return await db()
    .forWorkspace(workspaceId)
    .select(triageResults, { orderBy: [asc(triageResults.createdAt)] });
}

/** The workspace's model usage rows, oldest first. */
export async function usageRows(workspaceId: Id<"ws">) {
  return await db()
    .forWorkspace(workspaceId)
    .select(modelUsage, { orderBy: [asc(modelUsage.id)] });
}
