/**
 * Gmail push (D-009, AC-F019-2): when the mailbox's provider app has a
 * Pub/Sub topic, the mailbox keeps a Gmail watch, started at its first read
 * and renewed every GMAIL_WATCH_RENEW_HOURS (Gmail ends a watch after seven
 * days). Pushes then wake the sync through `mail.notification_received`;
 * the reads every CATCHUP_SYNC_MINUTES still run in case a push is lost. A
 * watch that cannot start is logged by code and tried at the next read.
 */
import { toAppError } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import { MS_PER_SECOND } from "@ce/core/time";
import type { MailboxAdapter } from "@ce/adapters";
import { gmailSyncPlan } from "@ce/adapters/mail/gmail";
import { z } from "zod";
import type { CatchUpRequest } from "../../objects/mailbox-coordinator/pacing/catch-up.ts";
import type { OpenedReader } from "./reader.ts";
import { syncStateOf, updateSyncState } from "./sync-state.ts";

const watchSchema = z.strictObject({
  historyId: z.string().min(1),
  expiresAt: z.number().int().nonnegative(),
});

type Watching = MailboxAdapter & { watch(): Promise<unknown> };

function canWatch(adapter: MailboxAdapter): adapter is Watching {
  return typeof (adapter as Partial<Watching>).watch === "function";
}

/** Starts or renews the mailbox's Gmail watch when push is on and the renewal is due. */
export async function keepWatch(request: CatchUpRequest, opened: OpenedReader): Promise<void> {
  const { adapter, pushTopic } = opened;
  if (pushTopic === null || !canWatch(adapter)) return;
  const { runtime, workspaceId, mailboxId } = request;
  const state = await syncStateOf(runtime.db, workspaceId, mailboxId);
  const now = runtime.now();
  if (state === null || (state.watchRenewAt !== null && state.watchRenewAt > now)) return;
  const renewEverySeconds = gmailSyncPlan({ pushTopic }).renewWatchEverySeconds;
  if (renewEverySeconds === null) return;
  try {
    const watch = parseWith(watchSchema, await adapter.watch(), { source: "gmail watch" });
    await updateSyncState(runtime.db, workspaceId, mailboxId, {
      watchExpiresAt: watch.expiresAt,
      watchRenewAt: now + renewEverySeconds * MS_PER_SECOND,
    });
    request.logger.info("gmail watch kept", { renewed: state.watchRenewAt !== null });
  } catch (error) {
    const { code, kind } = toAppError(error);
    request.logger.warn("gmail watch could not start; the next read tries again", { code, kind });
  }
}
