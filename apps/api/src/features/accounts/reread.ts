/**
 * Re-reading old account memory with today's rules (CR-131), once, by an
 * Owner or Admin: what was stored before CR-128 and CR-130 read more.
 *
 * 1. A price lock kept as a promise ("the price is locked for 12 months")
 *    becomes the term `price_lock_months` with its length, so the checker
 *    compares drafts with it (CR-130). Its dedupe key becomes the one the
 *    rules give it now, so reading the message again adds nothing.
 * 2. A pending introduction that names someone on our own team is dropped
 *    (CR-130), when BuildBase can be read; otherwise they are left as they
 *    are and the answer says so.
 * 3. Old sent mail is read again for commitments without figures (CR-128:
 *    a cost waived, a start committed to with a time, a price held) that
 *    are not recorded for that message. They are kept as suggestions for a
 *    person (origin `reread`), not as commitments, so nothing a person once
 *    removed comes back on its own, and a dismissed one never returns.
 *
 * Steps 1 and 2 run on the first call; old mail is read
 * ACCOUNT_REREAD_MESSAGES_PER_RUN messages a call, oldest first, and `next`
 * continues. Every step is idempotent: a second run changes nothing.
 * Following the repository's one-off backfills (the provisioning backfill,
 * T-078), it runs when a person asks, never on deploy.
 */
import { ACCOUNT_REREAD_MESSAGES_PER_RUN } from "@ce/core/constants";
import type { Logger } from "@ce/core/logger";
import {
  accountCommitments,
  accountIntroductions,
  and,
  asc,
  eq,
  gt,
  inJsonList,
  isNotNull,
  messages,
  threads,
  type Database,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { textsOf } from "../inbox/thread.ts";
import type { BlobReader } from "../triage/read.ts";
import { namesTeammate } from "./introductions.ts";
import { commitmentsIn, termsIn, valueKey, type ParsedCommitment } from "./parse.ts";
import { foldText } from "./suggest.ts";
import { suggestionWrites } from "./suggest-message.ts";

export interface RereadDeps {
  readonly db: Database;
  readonly workspaceId: string;
  readonly blobs: BlobReader;
  readonly logger: Logger;
  /** Our team's names; null when BuildBase cannot be read. */
  readonly team: () => Promise<readonly string[] | null>;
}

export interface RereadResult {
  /** Promises that were price locks, now `price_lock_months` terms. */
  readonly priceLocks: number;
  /** Pending introductions that named a teammate, dropped. */
  readonly introductionsDropped: number;
  /** Commitments without figures found in old sent mail, kept as suggestions. */
  readonly suggested: number;
  /** Sent messages read in this call. */
  readonly messagesRead: number;
  /** False when the team could not be read, so introductions were left as they are. */
  readonly teamRead: boolean;
  /** Pass as `after` to read the next sent messages; null when all are read. */
  readonly next: string | null;
}

/** Step 1: price locks kept as promises, as terms. */
async function priceLocks(repository: ScopedRepository): Promise<ScopedQuery<unknown>[]> {
  const rows = await repository.select(accountCommitments, {
    where: eq(accountCommitments.kind, "promise"),
  });
  const keys = new Set(
    (await repository.select(accountCommitments, {})).map((row) => row.dedupeKey),
  );
  const writes: ScopedQuery<unknown>[] = [];
  for (const row of rows) {
    if (row.value != null) continue;
    const lock = termsIn(row.text).find((term) => term.term === "price_lock_months");
    if (lock === undefined) continue;
    const dedupeKey =
      row.source === "extracted" && row.messageId !== null
        ? `${row.messageId}:${valueKey(lock)}`
        : row.dedupeKey;
    // The message was read again since, and the term is already there: the promise is its double.
    if (dedupeKey !== row.dedupeKey && keys.has(dedupeKey))
      writes.push(repository.delete(accountCommitments, eq(accountCommitments.id, row.id)));
    else
      writes.push(
        repository.update(
          accountCommitments,
          { kind: "term", value: lock, dedupeKey },
          and(eq(accountCommitments.id, row.id), eq(accountCommitments.kind, "promise")),
        ),
      );
    keys.add(dedupeKey);
  }
  return writes;
}

/** Step 2: pending introductions that name a teammate; null when the team cannot be read. */
async function teammateIntroductions(
  repository: ScopedRepository,
  team: readonly string[] | null,
): Promise<ScopedQuery<unknown>[] | null> {
  if (team === null) return null;
  if (team.length === 0) return [];
  const rows = await repository.select(accountIntroductions, {});
  return rows
    .filter((row) => namesTeammate(row.nameKey, team))
    .map((row) =>
      repository.delete(
        accountIntroductions,
        and(
          eq(accountIntroductions.companyId, row.companyId),
          eq(accountIntroductions.nameKey, row.nameKey),
          eq(accountIntroductions.introducedBy, row.introducedBy),
        ),
      ),
    );
}

/** What today's rules read in old mail that has no figure: promises, and price locks. */
function figureless(parsed: readonly ParsedCommitment[]): ParsedCommitment[] {
  return parsed.filter(
    (each) =>
      (each.kind === "promise" && each.value === null) ||
      (each.value?.type === "term" && each.value.term === "price_lock_months"),
  );
}

/** Step 3: old sent mail, one page, oldest first. */
async function oldMail(deps: RereadDeps, repository: ScopedRepository, after: string | undefined) {
  const page = await repository.select(messages, {
    where: and(
      eq(messages.direction, "outbound"),
      isNotNull(messages.threadId),
      isNotNull(messages.rawKey),
      ...(after === undefined ? [] : [gt(messages.id, after)]),
    ),
    orderBy: [asc(messages.id)],
    limit: ACCOUNT_REREAD_MESSAGES_PER_RUN + 1,
  });
  const rows = page.slice(0, ACCOUNT_REREAD_MESSAGES_PER_RUN);
  const next = page.length > rows.length ? (rows.at(-1)?.id ?? null) : null;
  if (rows.length === 0) return { writes: [], read: 0, next };
  const threadIds = [...new Set(rows.map((row) => row.threadId ?? ""))];
  const [linked, recorded] = await Promise.all([
    repository.select(threads, { where: inJsonList(threads.id, threadIds) }),
    repository.select(accountCommitments, {
      where: inJsonList(
        accountCommitments.messageId,
        rows.map((row) => row.id),
      ),
    }),
  ]);
  const companyOf = new Map(linked.map((row) => [row.id, row.companyId]));
  const texts = await textsOf(
    deps.blobs,
    rows.map((row) => row.rawKey),
  );
  const writes: ScopedQuery<unknown>[] = [];
  for (const [at, message] of rows.entries()) {
    const companyId = companyOf.get(message.threadId ?? "") ?? null;
    const text = texts[at] ?? null;
    if (companyId === null || text === null) continue;
    const said = recorded.filter((row) => row.messageId === message.id);
    const missing = figureless(commitmentsIn(text)).filter(
      (each) =>
        !said.some(
          (row) =>
            row.dedupeKey === `${message.id}:${each.key}` ||
            foldText(row.text) === foldText(each.text),
        ),
    );
    writes.push(
      ...(await suggestionWrites(repository, {
        message,
        companyId,
        suggestions: missing.map(({ kind, text: words, value, key }) => ({
          kind,
          text: words,
          value,
          key,
        })),
        origin: "reread",
      })),
    );
  }
  return { writes, read: rows.length, next };
}

/** Counts the rows each group of writes changed, in one batch. */
async function run(db: Database, groups: readonly (readonly ScopedQuery<unknown>[])[]) {
  const all = groups.flat();
  const results: unknown[] = all.length === 0 ? [] : await db.batch(all);
  const changed = results.map((rows) => (Array.isArray(rows) && rows.length > 0 ? 1 : 0));
  let at = 0;
  return groups.map((group) => {
    const count = changed.slice(at, at + group.length).reduce<number>((sum, one) => sum + one, 0);
    at += group.length;
    return count;
  });
}

/** One call of the re-read: steps 1 and 2 on the first, then a page of old sent mail. */
export async function rereadMemory(
  deps: RereadDeps,
  options: { readonly after?: string | undefined } = {},
): Promise<RereadResult> {
  const repository = deps.db.forWorkspace(deps.workspaceId);
  const first = options.after === undefined;
  const [locks, dropped] = first
    ? await Promise.all([
        priceLocks(repository),
        teammateIntroductions(repository, await deps.team()),
      ])
    : [[], []];
  const mail = await oldMail(deps, repository, options.after);
  const [priceLockCount = 0, droppedCount = 0, suggested = 0] = await run(deps.db, [
    locks,
    dropped ?? [],
    mail.writes,
  ]);
  const result: RereadResult = {
    priceLocks: priceLockCount,
    introductionsDropped: droppedCount,
    suggested,
    messagesRead: mail.read,
    teamRead: dropped !== null,
    next: mail.next,
  };
  deps.logger.info("accounts.memory_reread", { ...result, next: result.next !== null });
  return result;
}
