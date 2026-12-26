/**
 * The `table_statistics` job of the every-minute Cron Trigger (CR-230): at the
 * top of each hour it lets SQLite count again the tables whose size changed a
 * lot. Without it a database that grew from nothing keeps the statistics of an
 * empty one, and may answer from the wrong index.
 */
import type { EventRuntime } from "../events/runtime.ts";

/** Answers whether it ran. */
export async function refreshStatistics(runtime: EventRuntime): Promise<boolean> {
  if (new Date(runtime.now()).getUTCMinutes() !== 0) return false;
  await runtime.db.refreshStatistics();
  return true;
}
