/**
 * The outbox sweeper (AC-F005-1): sends outbox rows still unsent after
 * OUTBOX_SWEEP_SECONDS, from every workspace, oldest first, page by page
 * until none is left or OUTBOX_SWEEP_PAGES_MAX pages went, so one run stays
 * short behind a large backlog; the next run takes the rest (CR-139). It covers a Worker that stopped right after a commit,
 * or a send that failed; delivery is at least once and handlers skip repeats.
 */
import { OUTBOX_SWEEP_PAGES_MAX, OUTBOX_SWEEP_SECONDS } from "@ce/core/constants";
import type { Logger } from "@ce/core/logger";
import { MS_PER_SECOND } from "@ce/core/time";
import { dispatchEvents, eventFromRow } from "../events/dispatcher.ts";
import { QUEUE_SEND_BATCH_MESSAGES } from "../events/queues.ts";
import type { EventRuntime } from "../events/runtime.ts";

/** Sends unsent rows older than OUTBOX_SWEEP_SECONDS, at most `pages` pages; answers how many it sent. */
export async function sweepOutbox(
  runtime: EventRuntime,
  logger: Logger,
  pages: number = OUTBOX_SWEEP_PAGES_MAX,
): Promise<number> {
  const createdBefore = runtime.now() - OUTBOX_SWEEP_SECONDS * MS_PER_SECOND;
  let sent = 0;
  for (let page = 0; page < pages; page += 1) {
    const rows = await runtime.outbox.unsent({ createdBefore, limit: QUEUE_SEND_BATCH_MESSAGES });
    await dispatchEvents(runtime, rows.map(eventFromRow));
    sent += rows.length;
    if (rows.length < QUEUE_SEND_BATCH_MESSAGES) break;
    if (page === pages - 1) logger.warn("outbox sweep left events for the next run", { sent });
  }
  if (sent > 0) logger.info("outbox sweep sent unsent events", { sent });
  return sent;
}
