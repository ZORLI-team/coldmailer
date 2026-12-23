/**
 * Saving how a batch's run ended on its company (CR-179). The company's
 * brief says so only until another run starts, so a finished batch would
 * later show researched companies as failed. Safe to repeat.
 */
import type { EventEnvelope } from "@ce/core/events";
import { parseWith } from "@ce/core/validation";
import type { ScopedRepository } from "@ce/db";
import { z } from "zod";
import { changeBatch, type BatchItem } from "./store.ts";

const completedSchema = z.object({ runId: z.string(), thinReason: z.string().nullable() });
const failedSchema = z.object({ runId: z.string(), reason: z.string() });

function endingOf(event: EventEnvelope): {
  runId: string;
  ended: NonNullable<BatchItem["ended"]>;
} {
  if (event.type === "research.failed") {
    const { runId, reason } = parseWith(failedSchema, event.payload, { source: event.type });
    return { runId, ended: { outcome: "failed", reason } };
  }
  const { runId, thinReason } = parseWith(completedSchema, event.payload, { source: event.type });
  return { runId, ended: { outcome: "researched", reason: thinReason } };
}

/** Saves the ending on the item its run was started for; nothing when no item names the run. */
export async function recordEnding(
  workspace: ScopedRepository,
  batchId: string,
  event: EventEnvelope,
): Promise<void> {
  const { runId, ended } = endingOf(event);
  await changeBatch(workspace, batchId, (batch) =>
    batch.items.some((item) => item.runId === runId && item.ended === undefined)
      ? { items: batch.items.map((item) => (item.runId === runId ? { ...item, ended } : item)) }
      : null,
  );
}
