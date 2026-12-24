/**
 * Writing a drafting run: the draft row (inserted, or moved to its next
 * version), one `draft_versions` row per try, `draft.check_failed` for each
 * try that failed its checks and `draft.created` for where the draft landed:
 * `needs_approval` when the last try passed, else `needs_input` with why.
 * Everything goes into the caller's batch (a handler's, or a unit of work
 * for a rewrite), so the rows and their events commit together. A version
 * number is unique per draft, so two runs that race on one draft cannot
 * both commit. The row moves only from the state the run read: a draft a
 * person approved meanwhile keeps its approved version (CR-139), and the
 * next run numbers its versions after any the losing run stored.
 */
import { newId, type Id } from "@ce/core/ids";
import {
  and,
  desc,
  draftVersions,
  drafts,
  eq,
  type DraftReplyMode,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { failedChecks } from "./check/checker.ts";
import type { DraftingContext } from "./context/layers.ts";
import {
  emitCheckFailed,
  emitCreated,
  type DraftCause,
  type DraftInputReason,
  type EventSink,
} from "./events.ts";
import type { Generation } from "./generate.ts";
import { DRAFT_PROMPT_VERSION } from "./prompts/draft-v3.ts";
import { toDetails } from "./schema.ts";

export type DraftRow = Row<typeof drafts>;

/** Drafts that wait for input or approval (docs/REFERENCE.md, Approval), or are being redrafted. */
export const WAITING_STATUSES = Object.freeze([
  "drafting",
  "needs_input",
  "needs_approval",
] as const);

export interface BatchSink extends EventSink {
  add(query: ScopedQuery<unknown>): void;
}

export interface DraftBasis {
  readonly threadId: Id<"thr">;
  readonly mailboxId: Id<"mbx">;
  readonly messageId: Id<"msg">;
  readonly basisAt: number;
  readonly contactId: Id<"ct"> | null;
  readonly companyId: Id<"co"> | null;
  readonly intent: string;
  readonly mode: DraftReplyMode;
}

export interface DraftRun {
  /** The waiting draft this run replaces, or null for a new draft. */
  readonly existing: DraftRow | null;
  /** The highest version stored for `existing` (`latestVersionOf`), when the caller read it. */
  readonly latest?: number;
  readonly basis: DraftBasis;
  readonly context: DraftingContext;
  readonly generation: Generation;
  /** The prompt that wrote it; drafting's own unless named. */
  readonly promptVersion?: string | undefined;
  readonly cause: DraftCause;
  readonly requestedBy: string;
  readonly instruction: string | null;
}

/** The stored ids behind the context's labels. */
function sourcesOf(context: DraftingContext): Record<string, string> {
  const labelled: readonly { label: string; id: string }[] = [
    ...(context.company?.evidence ?? []),
    ...(context.offer?.facts ?? []),
    ...context.thread.messages,
    ...(context.results ?? []),
  ];
  return Object.fromEntries(labelled.map((item) => [item.label, item.id]));
}

export interface Landed {
  readonly draftId: Id<"drf">;
  readonly version: number;
  readonly status: "needs_approval" | "needs_input";
  readonly reason: DraftInputReason | null;
}

/** The highest version stored for a draft: above its row's when a run lost to an approval. */
export async function latestVersionOf(
  repository: ScopedRepository,
  draftId: string,
): Promise<number> {
  const [row] = await repository.select(draftVersions, {
    where: eq(draftVersions.draftId, draftId),
    orderBy: [desc(draftVersions.version)],
    limit: 1,
  });
  return row?.version ?? 0;
}

/** Adds the run's rows and events to `sink`; answers where the draft landed. */
export function writeRun(repository: ScopedRepository, sink: BatchSink, run: DraftRun): Landed {
  const { existing, basis, generation } = run;
  const draftId = (existing?.id ?? newId("drf")) as Id<"drf">;
  const start = Math.max(existing?.version ?? 0, run.latest ?? 0);
  const sources = sourcesOf(run.context);
  const attempts = generation.attempts;
  const last = attempts.at(-1);
  const version = start + attempts.length;
  const failed = last === undefined ? [] : failedChecks(last.failures);
  const passed = last !== undefined && failed.length === 0;
  const reason: DraftInputReason | null = passed
    ? null
    : last !== undefined
      ? "check_failed"
      : (generation.failure ?? "no_model");
  const status = passed ? "needs_approval" : "needs_input";
  const { mode, ...rest } = basis;
  const row = {
    ...rest,
    replyMode: mode,
    status,
    statusReason: reason,
    version,
    failedChecks: failed,
    outdatedAt: null,
  } as const;
  sink.add(
    existing === null
      ? repository.insert(drafts, { id: draftId, ...row })
      : repository.update(
          drafts,
          row,
          and(
            eq(drafts.id, existing.id),
            eq(drafts.version, existing.version),
            eq(drafts.status, existing.status),
          ),
        ),
  );
  const draft = { id: draftId, ...basis };
  attempts.forEach((attempt, at) => {
    const checks = failedChecks(attempt.failures);
    sink.add(
      repository.insert(draftVersions, {
        draftId,
        version: start + at + 1,
        attempt: attempt.attempt,
        status: checks.length === 0 ? "passed" : "failed",
        body: attempt.answer.body,
        details: toDetails(attempt.answer, sources),
        failedChecks: checks,
        trims: [...run.context.trims],
        instruction: run.instruction,
        provider: attempt.provider,
        model: attempt.model,
        promptVersion: run.promptVersion ?? DRAFT_PROMPT_VERSION,
        requestedBy: run.requestedBy,
      }),
    );
    if (checks.length > 0)
      emitCheckFailed(sink, draft, {
        version: start + at + 1,
        attempt: attempt.attempt,
        checks,
        regenerating: at < attempts.length - 1,
      });
  });
  emitCreated(sink, draft, { version, status, reason, cause: run.cause, failedChecks: failed });
  return { draftId, version, status, reason };
}
