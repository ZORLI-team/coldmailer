/**
 * The migration guard (AC-F004-4, CL-DATA-01). Every migration is locked by
 * the SHA-256 of its text when it is generated; `pnpm verify` fails when a
 * locked migration is edited, renamed or deleted, when one is not locked, or
 * when the numbering or drizzle-kit's journal disagree with the files.
 */

/** The migrations folder as text: file names (no folders) to contents. */
export interface MigrationFolder {
  /** `NNNN_name.sql` files. */
  sql: Readonly<Record<string, string>>;
  /** `NNNN_name.sql.sha256` files from `migrations/locks/`. */
  locks: Readonly<Record<string, string>>;
  /** drizzle-kit's `meta/_journal.json`. */
  journal: { entries: readonly { idx: number; tag: string }[] };
}

const MIGRATION_NAME = /^(\d{4})_[a-z0-9_]+\.sql$/;
export const LOCK_SUFFIX = ".sha256";

/** SHA-256 (hex) of a migration's text, with line endings normalised. */
export async function migrationHash(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text.replace(/\r\n/g, "\n"));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function numberingProblems(names: readonly string[]): string[] {
  const problems: string[] = [];
  names.forEach((name, index) => {
    const match = MIGRATION_NAME.exec(name);
    if (!match) problems.push(`${name} is not named NNNN_snake_case.sql.`);
    else if (Number(match[1]) !== index + 1)
      problems.push(`${name} is out of sequence: expected number ${String(index + 1)}.`);
  });
  return problems;
}

async function lockProblems(folder: MigrationFolder, names: readonly string[]): Promise<string[]> {
  const problems: string[] = [];
  for (const name of names) {
    const lock = folder.locks[`${name}${LOCK_SUFFIX}`];
    const text = folder.sql[name] ?? "";
    if (lock === undefined)
      problems.push(`${name} is not locked: run \`pnpm --filter @ce/db db:generate\`.`);
    else if (lock.trim() !== (await migrationHash(text)))
      problems.push(`${name} was changed after it was applied; add a new migration instead.`);
  }
  for (const lock of Object.keys(folder.locks)) {
    const name = lock.slice(0, -LOCK_SUFFIX.length);
    if (!lock.endsWith(LOCK_SUFFIX) || !(name in folder.sql))
      problems.push(`${name} was locked but is missing; migrations are never deleted or renamed.`);
  }
  return problems;
}

function journalProblems(folder: MigrationFolder, names: readonly string[]): string[] {
  const tags = folder.journal.entries.map((entry) => `${entry.tag}.sql`);
  if (tags.join("\n") === names.join("\n")) return [];
  return [`meta/_journal.json lists ${tags.join(", ")} but the folder has ${names.join(", ")}.`];
}

/** Everything wrong with the folder; empty when it is safe to ship. */
export async function checkMigrations(folder: MigrationFolder): Promise<string[]> {
  const names = Object.keys(folder.sql).sort();
  return [
    ...numberingProblems(names),
    ...(await lockProblems(folder, names)),
    ...journalProblems(folder, names),
  ];
}
