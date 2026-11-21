// @ts-check
/**
 * What must outlive a restore (T-067, CR-094): `keep` saves the suppressions
 * and person deletions made since the restore point, `reapply` puts the
 * suppressions back afterwards and lists the deletions to make again. The
 * file holds address hashes and ids only, never an address.
 */
import { count } from "./database.mjs";

/** The format of the file `keep` writes. */
export const KEEP_FORMAT = 1;
/** Rows put back per statement: D1 binds at most 100 parameters, a suppression has 7. */
const SUPPRESSIONS_PER_INSERT = 14;

/**
 * @typedef {import("./database.mjs").Database} Database
 * @typedef {import("./database.mjs").Row} Row
 * @typedef {import("./drill.mjs").Io} Io
 */

/**
 * A time given as ISO date-time or Unix seconds, in milliseconds (the unit of
 * every `created_at`), or null when it is neither.
 * @param {string} text
 */
export function parseTime(text) {
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Saves the suppressions and person deletions made since `since` (CR-094).
 * @param {Database} db
 * @param {Io} io
 * @param {{ database: string, since: number, out: string }} options
 */
export async function keep(db, io, { database, since, out }) {
  const suppressions = await db.sql(
    "SELECT workspace_id, created_at, updated_at, address_hash, reason, source_workspace_id, suppressed_at FROM suppressions WHERE created_at >= ? ORDER BY created_at",
    [since],
  );
  const events = await db.sql(
    "SELECT id, workspace_id, created_at, payload FROM outbox_events WHERE type = 'person.deleted' AND created_at >= ? ORDER BY created_at",
    [since],
  );
  const deletions = events.map((row) => {
    const payload = JSON.parse(String(row["payload"]));
    return {
      eventId: String(row["id"]),
      workspaceId: String(row["workspace_id"]),
      at: count(row["created_at"]),
      contactIds: Array.isArray(payload?.contactIds) ? payload.contactIds.map(String) : [],
    };
  });
  const kept = {
    format: KEEP_FORMAT,
    database,
    since: new Date(since).toISOString(),
    takenAt: new Date(io.now()).toISOString(),
    suppressions,
    deletions,
  };
  io.write(out, `${JSON.stringify(kept, null, 2)}\n`);
  io.say(
    `Wrote ${out}: ${suppressions.length} suppression(s) and ${deletions.length} person deletion(s) since ${kept.since}. It holds address hashes and ids only.`,
  );
  return 0;
}

/**
 * Puts the kept suppressions back (an address suppressed again keeps its
 * first reason) and lists the deletions to make again.
 * @param {Database} db
 * @param {Io} io
 * @param {string} file
 */
export async function reapply(db, io, file) {
  const kept = JSON.parse(io.readFile(file));
  if (
    kept?.format !== KEEP_FORMAT ||
    !Array.isArray(kept.suppressions) ||
    !Array.isArray(kept.deletions)
  ) {
    io.say(`${file} is not a file written by \`keep\`.`);
    return 2;
  }
  /** @type {Row[]} */
  const rows = kept.suppressions;
  const columns = [
    "workspace_id",
    "created_at",
    "updated_at",
    "address_hash",
    "reason",
    "source_workspace_id",
    "suppressed_at",
  ];
  const [before] = await db.sql("SELECT COUNT(*) AS n FROM suppressions");
  for (let at = 0; at < rows.length; at += SUPPRESSIONS_PER_INSERT) {
    const chunk = rows.slice(at, at + SUPPRESSIONS_PER_INSERT);
    await db.sql(
      `INSERT OR IGNORE INTO suppressions (${columns.join(", ")}) VALUES ${chunk
        .map(() => `(${columns.map(() => "?").join(", ")})`)
        .join(", ")}`,
      chunk.flatMap((row) => columns.map((column) => row[column] ?? null)),
    );
  }
  const [after] = await db.sql("SELECT COUNT(*) AS n FROM suppressions");
  io.say(
    `Suppressions: ${rows.length} kept, ${count(after?.["n"]) - count(before?.["n"])} put back (the rest were already there).`,
  );
  /** @type {{ workspaceId: string, contactIds: string[] }[]} */
  const deletions = kept.deletions;
  const contacts = deletions.flatMap((d) =>
    d.contactIds.map((id) => ({ workspaceId: d.workspaceId, id })),
  );
  if (contacts.length === 0) {
    io.say("No person deletions to make again.");
    return 0;
  }
  const present = [];
  for (const contact of contacts) {
    const found = await db.sql("SELECT id FROM contacts WHERE workspace_id = ? AND id = ?", [
      contact.workspaceId,
      contact.id,
    ]);
    if (found.length > 0) present.push(contact);
  }
  if (present.length === 0) {
    io.say(`Person deletions: none of the ${contacts.length} deleted contact(s) came back.`);
    return 0;
  }
  io.say(
    `Person deletions to make again: ${present.length} contact(s) came back with the restore. As an Owner or Admin of each workspace, signed in, send POST /v1/people/delete with each contactId, X-Workspace-Id being the BuildBase workspace id (docs/operations/restore.md):`,
  );
  for (const contact of present) {
    const [record] = await db.sql(
      "SELECT json_extract(value, '$.buildBaseWorkspaceId') AS b FROM settings WHERE workspace_id = ? AND section = 'workspace'",
      [contact.workspaceId],
    );
    const buildBase = record?.["b"] == null ? "unknown" : String(record["b"]);
    io.say(
      `  workspace ${contact.workspaceId} (X-Workspace-Id ${buildBase})  {"contactId":"${contact.id}"}`,
    );
  }
  return 0;
}
