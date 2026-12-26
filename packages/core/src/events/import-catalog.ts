/**
 * Events of a large import (F-036, CR-232), spread into the catalog through
 * `notification-catalog.ts` (`catalog.ts` is at its line limit). A file with
 * more than IMPORT_ROWS_MAX rows is imported in parts, one event each, so no
 * part holds up the queue for long. Ids and numbers only. Subject:
 * `import:<id>`. Topic: `system`.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

const importId = idSchema("cor");
const count = z.number().int().nonnegative();

export const IMPORT_EVENTS = Object.freeze({
  /** Someone imported a large file; its first part is next. */
  importRequested: defineEvent(
    "import.requested",
    1,
    z.strictObject({ importId, rows: count, parts: count }),
  ),
  /** Part `part` (from 0) is next; `tries` counts how often it met another import and starts over. */
  importContinued: defineEvent(
    "import.continued",
    1,
    z.strictObject({ importId, part: count, tries: count }),
  ),
  /** The last part is in, or the import stopped (`failed`, with the error code in `failureCode`). */
  importCompleted: defineEvent(
    "import.completed",
    1,
    z.strictObject({
      importId,
      status: z.enum(["done", "failed"]),
      failureCode: z.string().min(1).nullable(),
    }),
  ),
});
