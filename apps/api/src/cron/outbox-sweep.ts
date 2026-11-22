/**
 * The outbox sweeper (AC-F005-1): sends outbox rows still unsent after
 * OUTBOX_SWEEP_SECONDS, from every workspace, oldest first, page by page
 * until none is left. It covers a Worker that stopped right after a commit,
 * or a send that failed; delivery is at least once and handlers skip repeats.
 */
import { OUTBOX_SWEEP_SECONDS } from "@ce/core/constants";
import type { Logger } from "@ce/core/logger";
import { dispatchEvents, eventFromRow } from "../events/dispatcher.ts";
import { QUEUE_SEND_BATCH_MESSAGES } from "../events/queues.ts";
import type { EventRuntime } from "../events/runtime.ts";

const MS_PER_SECOND = 1000;

/** Sends every unsent row older than OUTBOX_SWEEP_SECONDS; answers how many it sent. */
export async function sweepOutbox(runtime: EventRuntime, logger: Logger): Promise<number> {
  const createdBefore = runtime.now() - OUTBOX_SWEEP_SECONDS * MS_PER_SECOND;
  let sent = 0;
  for (;;) {
    const rows = await runtime.outbox.unsent({ createdBefore, limit: QUEUE_SEND_BATCH_MESSAGES });
    await dispatchEvents(runtime, rows.map(eventFromRow));
    sent += rows.length;
    if (rows.length < QUEUE_SEND_BATCH_MESSAGES) break;
  }
  if (sent > 0) logger.info("outbox sweep sent unsent events", { sent });
  return sent;
}
