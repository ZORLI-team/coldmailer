/**
 * Data rights events (F-052, built by T-065), spread into the catalog
 * through `notification-catalog.ts` (`catalog.ts` is at its line limit).
 * Ids, counts and address hashes only: never an address, name or text.
 * Topic: `system`.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

const count = z.number().int().nonnegative();

export const DATA_RIGHTS_EVENTS = Object.freeze({
  /**
   * A person asked for an export of the workspace's tables; the export job
   * writes the zip. The export's id is this event's id. Subject: `export:<id>`.
   */
  exportRequested: defineEvent(
    "export.requested",
    1,
    z.strictObject({ exportId: idSchema("evt") }),
  ),
  /** An export needs another zip: `files` are written, and the next one is due (CR-234). */
  exportContinued: defineEvent(
    "export.continued",
    1,
    z.strictObject({ exportId: idSchema("evt"), files: count }),
  ),
  /**
   * The export job finished: every zip is in R2 (`ready`), or one could not
   * be written (`failed`, with the error code in `failureCode`, for example
   * `data_rights.export_too_large` past what a zip without ZIP64 holds).
   */
  exportCompleted: defineEvent(
    "export.completed",
    1,
    z.strictObject({
      exportId: idSchema("evt"),
      status: z.enum(["ready", "failed"]),
      tables: count,
      rows: count,
      bytes: count,
      failureCode: z.string().min(1).nullable(),
    }),
  ),
  /**
   * A person was deleted from the workspace (AC-F052-2): their contact,
   * threads, messages, drafts, tracking and evidence are gone, and each of
   * their addresses is suppressed (reason `deleted`), so only its hash is
   * kept. Subject: `person:<first address hash>`.
   */
  personDeleted: defineEvent(
    "person.deleted",
    1,
    z.strictObject({
      contactIds: z.array(idSchema("ct")),
      addressHashes: z.array(z.string().regex(/^[0-9a-f]{64}$/)),
      threads: count,
      messages: count,
      drafts: count,
      trackingEvents: count,
      enrollments: count,
      /** Only on events from before the built-in persona agent was removed (CR-186). */
      personaConversations: count.optional(),
    }),
  ),
});
