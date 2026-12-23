/**
 * Assembling the drafting context (AC-F029-1): the ten layers of
 * docs/REFERENCE.md in their order, the company's account (CR-124) and the
 * attributes of the company, contact and sender (CR-127), from the mailbox, its signature, the
 * thread and its triage row, and the sources later features define; labels
 * are given to evidence (E), offer facts (F) and questions (Q) here, memory
 * is kept to MEMORY_TOP_K, and the whole is fitted into
 * DRAFT_CONTEXT_MAX_CHARACTERS in the documented trim order.
 */
import {
  DRAFT_REPLY_MAX_WORDS,
  DRAFT_SHORT_REPLY_MAX_WORDS,
  MEMORY_TOP_K,
} from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { emptySlots, renderBlock } from "@ce/core/templates";
import {
  eq,
  mailboxes,
  messages,
  signatures,
  threads,
  triageResults,
  type DraftReplyMode,
  type Row,
  type ScopedRepository,
  inJsonList,
} from "@ce/db";
import { mergeTagValues } from "../../merge-tags/values.ts";
import { ownerKeyOf } from "../../send/library.ts";
import type { BlobReader } from "../../triage/read.ts";
import { DRAFTING_ERRORS } from "../errors.ts";
import type { DraftingContext, SchedulingLayer } from "./layers.ts";
import { draftingSources, type DraftingSources, type SourceRequest } from "./sources.ts";
import { loadThread } from "./thread.ts";
import { fitContext } from "./trim.ts";

/** The reply being drafted: the prospect's message in its thread, and how triage labelled it. */
export interface DraftTarget {
  readonly workspaceId: Id<"ws">;
  readonly mailboxId: Id<"mbx">;
  readonly threadId: Id<"thr">;
  readonly messageId: Id<"msg">;
  readonly intent: string;
  readonly mode: DraftReplyMode;
}

export interface BuildDeps {
  readonly repository: ScopedRepository;
  readonly blobs: BlobReader;
  readonly sources?: DraftingSources | undefined;
}

export interface BuiltContext {
  readonly context: DraftingContext;
  readonly thread: Row<typeof threads>;
  readonly basis: Row<typeof messages>;
}

async function one<T>(rows: PromiseLike<T[]>, missing: string): Promise<T> {
  const [row] = await rows;
  if (row === undefined)
    throw new AppError(DRAFTING_ERRORS.threadMissing, { details: { missing } });
  return row;
}

async function signatureOf(
  repository: ScopedRepository,
  mailboxId: Id<"mbx">,
  userId: string,
): Promise<string | null> {
  const order = [
    ownerKeyOf(mailboxId, userId),
    ownerKeyOf(mailboxId, null),
    ownerKeyOf(null, userId),
  ];
  const rows = await repository.select(signatures, {
    where: inJsonList(signatures.ownerKey, order),
  });
  for (const key of order) {
    const text = rows.find((row) => row.ownerKey === key)?.text.trim() ?? "";
    if (text === "") continue;
    // Tags are filled as when it is sent, so the checker knows the signature in
    // a body (CR-164). A tag nobody has filled holds the send, not the draft.
    const values = await mergeTagValues(repository, mailboxId, [text]);
    return emptySlots([text], values).length === 0 ? renderBlock(text, values) : text;
  }
  return null;
}

const NO_SCHEDULING: SchedulingLayer = { bookingLink: null };

/** Builds the context for `target`, fitted into DRAFT_CONTEXT_MAX_CHARACTERS. */
export async function buildContext(deps: BuildDeps, target: DraftTarget): Promise<BuiltContext> {
  const { repository, blobs } = deps;
  const sources = deps.sources ?? draftingSources;
  const [mailbox, thread, basis, labels] = await Promise.all([
    one(
      repository.select(mailboxes, { where: eq(mailboxes.id, target.mailboxId), limit: 1 }),
      "mailbox",
    ),
    one(repository.select(threads, { where: eq(threads.id, target.threadId), limit: 1 }), "thread"),
    one(
      repository.select(messages, { where: eq(messages.id, target.messageId), limit: 1 }),
      "message",
    ),
    repository.select(triageResults, {
      where: eq(triageResults.messageId, target.messageId),
      limit: 1,
    }),
  ]);
  const label = labels[0] ?? null;
  const questions = label?.details?.questions ?? [];
  const request: SourceRequest = {
    repository,
    workspaceId: target.workspaceId,
    mailboxId: target.mailboxId,
    threadId: target.threadId,
    contactId: thread.contactId as Id<"ct"> | null,
    companyId: thread.companyId as Id<"co"> | null,
    prospectAddress: basis.fromAddress.toLowerCase(),
    questions,
  };
  const [
    loaded,
    signature,
    voice,
    offer,
    angle,
    company,
    contact,
    memory,
    scheduling,
    account,
    attributes,
  ] = await Promise.all([
    loadThread(repository, blobs, thread, target.messageId),
    signatureOf(repository, target.mailboxId, mailbox.connectedBy),
    sources.load("voice", request),
    sources.load("offer", request),
    sources.load("angle", request),
    sources.load("company", request),
    sources.load("contact", request),
    sources.load("memory", request),
    sources.load("scheduling", request),
    sources.load("account", request),
    sources.load("attributes", request),
  ]);
  const context: DraftingContext = {
    rules: {
      senderName: mailbox.displayName,
      senderAddress: mailbox.address,
      intent: target.intent,
      mode: target.mode,
      maxWords: target.mode === "short" ? DRAFT_SHORT_REPLY_MAX_WORDS : DRAFT_REPLY_MAX_WORDS,
      language: label?.details?.language ?? null,
    },
    voice: { tone: voice?.tone ?? null, bannedPhrases: voice?.bannedPhrases ?? [], signature },
    offer:
      offer === null
        ? null
        : {
            ...offer,
            facts: offer.facts.map((fact, at) => ({ ...fact, label: `F${String(at + 1)}` })),
          },
    angle,
    company:
      company === null
        ? null
        : {
            ...company,
            evidence: company.evidence.map((item, at) => ({
              ...item,
              label: `E${String(at + 1)}`,
            })),
          },
    contact: contact ?? { name: loaded.prospectName, title: null, timezone: null, outcomes: [] },
    thread: loaded.layer,
    triage: {
      intent: target.intent,
      summary: label?.summary ?? null,
      questions: questions.map((text, at) => ({ label: `Q${String(at + 1)}`, text })),
      proposedTimes: label?.details?.proposedTimes ?? [],
    },
    memory: memory === null ? null : { items: memory.items.slice(0, MEMORY_TOP_K) },
    scheduling: scheduling ?? NO_SCHEDULING,
    account:
      account === null
        ? null
        : {
            ...account,
            commitments: account.commitments.map((item, at) => ({
              ...item,
              label: `A${String(at + 1)}`,
            })),
          },
    attributes,
    trims: [],
  };
  return { context: fitContext(context), thread, basis };
}
