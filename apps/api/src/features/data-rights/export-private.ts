/**
 * Private mailbox content in the workspace export (AC-F013-4, CR-139). An
 * admin sees that a member's private mailbox exists, never its text; a bulk
 * export is not an audited one-off read, so the export leaves the text of
 * every personal mailbox out, except the requester's own. The rows stay (so
 * counts and links hold); their content columns, listed per table in the
 * manifest's `redactedColumns`, are null.
 */
import {
  and,
  drafts,
  eq,
  inJsonList,
  isNull,
  ne,
  or,
  resourceScopes,
  type ScopedRepository,
} from "@ce/db";

type Row = Record<string, unknown>;

/** A table's content columns, and the column that names the row's mailbox (or draft). */
interface ContentColumns {
  readonly by: "mailboxId" | "draftId";
  readonly columns: readonly string[];
}

export const PRIVATE_CONTENT_COLUMNS: Readonly<Record<string, ContentColumns>> = Object.freeze({
  messages: { by: "mailboxId", columns: ["subject", "addresses", "inReplyTo", "references"] },
  threads: { by: "mailboxId", columns: ["subject", "subjectKey"] },
  thread_participants: { by: "mailboxId", columns: ["address"] },
  inbox_threads: { by: "mailboxId", columns: ["subject", "participants"] },
  inbox_search_documents: {
    by: "mailboxId",
    columns: ["subject", "sender", "recipients", "body"],
  },
  triage_results: { by: "mailboxId", columns: ["summary", "details", "actions"] },
  draft_approvals: { by: "mailboxId", columns: ["diff"] },
  draft_versions: { by: "draftId", columns: ["body", "details", "trims", "instruction"] },
  account_commitments: { by: "mailboxId", columns: ["text", "value"] },
  account_history: { by: "mailboxId", columns: ["detail", "beforeValue", "afterValue"] },
  // CR-185: a task may quote the conversation it is about.
  tasks: {
    by: "mailboxId",
    columns: ["title", "details", "rewrite", "answers", "agentNote", "personNote"],
  },
  task_history: { by: "mailboxId", columns: ["note", "answers"] },
});

export type Redact = (table: string, row: Row) => Row;

/** The ids of the workspace's personal mailboxes that `requestedBy` does not own. */
async function othersPrivateMailboxes(
  repository: ScopedRepository,
  requestedBy: string,
): Promise<string[]> {
  const rows = await repository.select(resourceScopes, {
    where: and(
      eq(resourceScopes.resourceType, "mailbox"),
      eq(resourceScopes.scope, "personal"),
      or(isNull(resourceScopes.ownerId), ne(resourceScopes.ownerId, requestedBy)),
    ),
  });
  return rows.map((row) => row.resourceId);
}

/** What the export writes of each row: the row, with another member's private content nulled. */
export async function privateContentFilter(
  repository: ScopedRepository,
  requestedBy: string,
): Promise<Redact> {
  const mailboxes = new Set(await othersPrivateMailboxes(repository, requestedBy));
  if (mailboxes.size === 0) return (_table, row) => row;
  const draftRows = await repository.select(drafts, {
    where: inJsonList(drafts.mailboxId, [...mailboxes]),
  });
  const draftIds = new Set(draftRows.map((row) => row.id));
  return (table, row) => {
    const content = PRIVATE_CONTENT_COLUMNS[table];
    if (content === undefined) return row;
    const owner = row[content.by];
    const hidden = content.by === "mailboxId" ? mailboxes : draftIds;
    if (typeof owner !== "string" || !hidden.has(owner)) return row;
    return { ...row, ...Object.fromEntries(content.columns.map((column) => [column, null])) };
  };
}
