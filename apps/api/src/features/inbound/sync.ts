/**
 * One read of one mailbox (F-025), run by the mailbox's coordinator at its
 * catch-up and poll times and when a push or a connect asks (`syncNow`), so
 * a mailbox is never read twice at once (docs/REFERENCE.md, Mailbox sync):
 *
 * 1. `usableMailbox` first: an archived workspace or a removed or inactive
 *    mailbox is not read.
 * 2. The first run keeps the mailbox's current position: no history before
 *    the connect is read. Later runs read from the stored cursor, at most
 *    SYNC_READ_BATCH_MESSAGES at a time and SYNC_READS_PER_RUN times, and
 *    store the cursor after each batch; an expired cursor re-reads the
 *    outreach threads (`resync.ts`).
 * 3. Each message goes through `ingest`; what was skipped is counted in one
 *    `message.skipped` (AC-F025-1).
 * 4. Sends stuck in `sending` are looked for in the mailbox (`reconcile.ts`).
 * 5. Gmail with push keeps its watch, renewed every GMAIL_WATCH_RENEW_HOURS.
 * 6. The next read is asked for by the provider's plan: Gmail without push
 *    every GMAIL_POLL_SECONDS, IMAP every IMAP_POLL_SECONDS; at once when
 *    more changes wait.
 */
import { SYNC_READS_PER_RUN } from "@ce/core/constants";
import { isAppError, toAppError } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import { MS_PER_SECOND } from "@ce/core/time";
import { changeBatchSchema, MAIL_ERRORS, resyncResultSchema, type FetchedMail } from "@ce/adapters";
import { gmailSyncPlan } from "@ce/adapters/mail/gmail";
import { imapSyncPlan } from "@ce/adapters/mail/smtp-imap";
import { commitAndDispatch } from "../../events/publish.ts";
import type { CatchUpRequest } from "../../objects/mailbox-coordinator/pacing/catch-up.ts";
import type { Vault } from "../../platform/vault/index.ts";
import { MAILBOX_ERRORS, usableMailbox } from "../mailboxes/index.ts";
import type { OutreachDirectory } from "./directory.ts";
import { messageSkipped } from "./events.ts";
import { ingest, type IngestContext, type IngestOutcome } from "./ingest.ts";
import { passwordHealth } from "./password-health.ts";
import { openReader, type OpenedReader, type ReadMailbox, type ReadNetwork } from "./reader.ts";
import { readBatch } from "./read-batch.ts";
import { stuckCopies } from "./reconcile.ts";
import { resyncThreads } from "./resync.ts";
import {
  messageFailed,
  READ_OK,
  startSyncState,
  syncFailed,
  syncStateOf,
  updateSyncState,
} from "./sync-state.ts";
import { keepWatch } from "./watch.ts";

export interface SyncDeps {
  /** R2, for the raw copy of every stored message. */
  readonly blobs: R2Bucket;
  readonly vault: Vault;
  readonly network: ReadNetwork;
  readonly directory: OutreachDirectory;
}

export interface SyncSummary {
  readonly stored: number;
  readonly duplicates: number;
  readonly skipped: number;
}

type Counts = Record<IngestOutcome, number>;

const MAILBOX_GONE = new Set<string>([
  MAILBOX_ERRORS.notUsable.code,
  MAILBOX_ERRORS.workspaceInactive.code,
]);

function readEverySeconds(opened: OpenedReader, provider: string): number {
  return provider === "google"
    ? gmailSyncPlan({ pushTopic: opened.pushTopic }).readEverySeconds
    : imapSyncPlan().readEverySeconds;
}

type HeldState = Parameters<typeof messageFailed>[1];

/**
 * Stores each message. One that fails ends the run, so the next run reads it
 * again; after SYNC_MESSAGE_ATTEMPTS_MAX runs it is skipped and its code
 * logged (CR-139). A known passing failure (a retryable app error, such as
 * the provider being unavailable) is never counted against it.
 */
async function ingestAll(
  context: IngestContext,
  state: HeldState,
  mail: readonly FetchedMail[],
  counts: Counts,
) {
  for (const fetched of mail) {
    try {
      counts[await ingest(context, fetched)] += 1;
    } catch (error) {
      const { code, kind } = toAppError(error);
      if (isAppError(error) && kind === "retryable") throw error;
      if (!(await messageFailed(context.runtime.db, state, fetched.providerMessageId))) throw error;
      context.logger.warn("message skipped: it failed to store in every run", { code, kind });
      counts.skipped += 1;
    }
  }
}

/** Reads from the stored cursor (or starts it); answers true when more changes wait. */
async function read(
  request: CatchUpRequest,
  opened: OpenedReader,
  context: IngestContext,
  counts: Counts,
): Promise<boolean> {
  const { runtime, workspaceId, mailboxId } = request;
  const { db } = runtime;
  const state = await syncStateOf(db, workspaceId, mailboxId);
  if (state === null) {
    const cursor = await opened.adapter.currentPosition();
    await startSyncState(db, workspaceId, mailboxId, { cursor, lastReadAt: runtime.now() });
    return false;
  }
  const held = { ...state, workspaceId, mailboxId };
  let cursor = state.cursor;
  for (let reads = 0; reads < SYNC_READS_PER_RUN; reads += 1) {
    const batch = parseWith(changeBatchSchema, await readBatch(opened.adapter, cursor), {
      source: "mailbox changes",
      error: MAIL_ERRORS.badResponse,
    });
    if (batch.kind === "expired") {
      request.logger.info("mailbox cursor expired; re-reading its outreach threads");
      const result = parseWith(
        resyncResultSchema,
        await resyncThreads(db, opened.adapter, workspaceId, mailboxId),
        { source: "mailbox resync", error: MAIL_ERRORS.badResponse },
      );
      await ingestAll(context, held, result.messages, counts);
      const now = runtime.now();
      await updateSyncState(db, workspaceId, mailboxId, {
        cursor: result.cursor,
        lastReadAt: now,
        lastResyncAt: now,
        ...READ_OK,
      });
      return false;
    }
    await ingestAll(context, held, batch.messages, counts);
    cursor = batch.cursor;
    await updateSyncState(db, workspaceId, mailboxId, {
      cursor,
      lastReadAt: runtime.now(),
      ...READ_OK,
    });
    if (!batch.more) return false;
  }
  return true;
}

function isUnauthorized(error: unknown): boolean {
  return isAppError(error) && error.code === MAIL_ERRORS.unauthorized.code;
}

/** Reads the mailbox once; a token Gmail refuses is refreshed and the read tried once more. */
export async function syncMailbox(
  request: CatchUpRequest,
  deps: SyncDeps,
): Promise<SyncSummary | null> {
  const { runtime, workspaceId, mailboxId, logger } = request;
  let row;
  try {
    row = await usableMailbox(runtime.db, workspaceId, mailboxId);
  } catch (error) {
    if (!isAppError(error) || !MAILBOX_GONE.has(error.code)) throw error;
    logger.info("mailbox not read: it is not usable", { code: error.code });
    return null;
  }
  const mailbox: ReadMailbox = {
    id: mailboxId,
    workspaceId,
    address: row.address.toLowerCase(),
    provider: row.provider,
    providerAppId: row.providerAppId,
    providerAppScope: row.providerAppScope,
  };
  const opened = await openReader(
    {
      db: runtime.db,
      vault: deps.vault,
      network: deps.network,
      accessToken: request.accessToken,
      now: runtime.now,
    },
    mailbox,
  );
  const context: IngestContext = {
    runtime,
    logger,
    workspaceId,
    mailboxId,
    correlationId: request.correlationId,
    causationId: request.causationId,
    blobs: deps.blobs,
    mailboxAddress: mailbox.address,
    directory: deps.directory,
  };
  const counts: Counts = { stored: 0, duplicate: 0, skipped: 0 };
  try {
    let more: boolean;
    try {
      more = await read(request, opened, context, counts);
    } catch (error) {
      if (!isUnauthorized(error) || opened.tokenRefused === null) throw error;
      opened.tokenRefused();
      more = await read(request, opened, context, counts);
    }
    await passwordHealth(request, row, "healthy");
    for (const fetched of await stuckCopies(runtime.db, opened.adapter, request, runtime.now()))
      counts[await ingest(context, fetched)] += 1;
    await keepWatch(request, opened);
    const now = runtime.now();
    request.runAgainBy(
      more ? now : now + readEverySeconds(opened, mailbox.provider) * MS_PER_SECOND,
    );
  } catch (error) {
    const { code } = toAppError(error);
    const again = await syncFailed(runtime.db, workspaceId, mailboxId, code, runtime.now());
    if (again && isUnauthorized(error)) await passwordHealth(request, row, "reconnect_needed");
    throw error;
  } finally {
    await opened.adapter.close();
    if (counts.skipped > 0) {
      const uow = runtime.db.forWorkspace(workspaceId).unitOfWork();
      await commitAndDispatch(runtime, uow, [messageSkipped(context, counts.skipped)], logger);
    }
    logger.info("mailbox read", counts);
  }
  return { stored: counts.stored, duplicates: counts.duplicate, skipped: counts.skipped };
}
