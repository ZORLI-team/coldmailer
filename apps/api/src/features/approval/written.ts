/**
 * Who wrote a reply's text the API was given (CR-139). A person's own text
 * is their edit and ready for approval. Text a person's agent wrote (an MCP
 * tool call, marked with WRITTEN_BY_HEADER) is stored as the agent's, not
 * the person's, and held to drafting's code checks: when one fails, the
 * draft needs the person's input, as a model draft that fails would.
 */
import type { Id } from "@ce/core/ids";
import type { DraftBasis, DraftCheck } from "../drafting/index.ts";
import type { ApprovalContext } from "./approve.ts";
import { PERSON_EDIT, PERSON_WRITER, type DraftRow } from "./store.ts";

/** Set by the MCP tools on the calls they make; it can only add checks, never skip one. */
export const WRITTEN_BY_HEADER = "X-Written-By";
/** `provider` and `model` of a version a person's agent wrote. */
export const AGENT_WRITER = "agent";
/** `prompt_version` of a version a person's agent wrote. */
export const AGENT_TEXT = "agent_text";

/** Runs drafting's checks on an agent's text; answers the checks that failed. */
export type TextChecker = (basis: DraftBasis, body: string) => Promise<DraftCheck[]>;

export interface Written {
  readonly written: "person" | "agent";
  readonly status: "needs_approval" | "needs_input";
  readonly statusReason: "check_failed" | null;
  readonly failedChecks: DraftCheck[];
  readonly version: {
    readonly status: "passed" | "failed";
    readonly provider: string;
    readonly model: string;
    readonly promptVersion: string;
  };
}

/** The message a waiting draft answers, as drafting builds its context. */
export function basisOfDraft(draft: DraftRow): DraftBasis {
  return {
    threadId: draft.threadId as Id<"thr">,
    mailboxId: draft.mailboxId as Id<"mbx">,
    messageId: draft.messageId as Id<"msg">,
    basisAt: draft.basisAt,
    contactId: draft.contactId as Id<"ct"> | null,
    companyId: draft.companyId as Id<"co"> | null,
    intent: draft.intent,
    mode: draft.replyMode,
  };
}

export async function writtenText(
  context: ApprovalContext,
  basis: DraftBasis,
  body: string,
): Promise<Written> {
  if (context.agentText === undefined)
    return {
      written: "person",
      status: "needs_approval",
      statusReason: null,
      failedChecks: [],
      version: {
        status: "passed",
        provider: PERSON_WRITER,
        model: PERSON_WRITER,
        promptVersion: PERSON_EDIT,
      },
    };
  const failed = await context.agentText(basis, body);
  const passed = failed.length === 0;
  return {
    written: "agent",
    status: passed ? "needs_approval" : "needs_input",
    statusReason: passed ? null : "check_failed",
    failedChecks: failed,
    version: {
      status: passed ? "passed" : "failed",
      provider: AGENT_WRITER,
      model: AGENT_WRITER,
      promptVersion: AGENT_TEXT,
    },
  };
}
