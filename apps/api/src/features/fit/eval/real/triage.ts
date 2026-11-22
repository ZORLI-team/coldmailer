/**
 * The triage part of `pnpm eval:real` (CR-052): each of the owner's
 * labelled replies (docs/EVALUATION-DATA.md) goes to the classifier with
 * triage's own versioned prompt, schema and confidence rule, and is scored
 * as `pnpm verify` scores the synthetic set (`scoreTriage`). The reply is
 * already the prospect's own words, so no mail is parsed; it is taken to
 * have arrived on `arrivedOn`, and our last email is the case's `last_sent`.
 */
import { newId } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import type { ModelRunner } from "../../../models/index.ts";
import { classifyReply, decide } from "../../../triage/classify.ts";
import {
  scoreTriage,
  setProblems,
  type EvalOutcome,
  type EvalScore,
} from "../../../triage/eval.ts";
import { CLASSIFIER_INTENTS } from "../../../triage/intents.ts";

const replySchema = z.object({
  id: z.string().min(1),
  language: z.string().min(2),
  last_sent: z.string(),
  reply: z.string().min(1),
  intent: z.string().refine((intent) => (CLASSIFIER_INTENTS as readonly string[]).includes(intent)),
  return_date: z.iso.date().nullable().optional(),
  referral_email: z.string().nullable().optional(),
  synthetic: z.boolean().optional(),
});
export type LabelledReply = z.output<typeof replySchema>;

/** The replies of a JSON Lines file, one per non-blank line. */
export function parseReplies(text: string, file: string): LabelledReply[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line, at) =>
      parseWith(replySchema, JSON.parse(line), { source: `${file} line ${String(at + 1)}` }),
    );
}

export interface TriageResult {
  readonly problems: readonly string[];
  readonly score: EvalScore;
}

export async function evaluateTriage(
  runner: ModelRunner,
  replies: readonly LabelledReply[],
  arrivedOn: string,
): Promise<TriageResult> {
  const workspaceId = newId("ws");
  const outcomes: EvalOutcome[] = [];
  for (const item of replies) {
    const decision = decide(
      await classifyReply(
        runner,
        { workspaceId, correlationId: newId("cor") },
        {
          arrivedOn,
          automatic: false,
          subject: "Re: Quick question",
          reply: item.reply,
          attachments: [],
          lastSent: item.last_sent,
        },
      ),
    );
    outcomes.push({
      id: item.id,
      intent: decision.intent,
      needsReview: decision.status === "needs_review",
      returnDate: decision.details?.returnDate ?? null,
      referralEmail: decision.details?.referral?.email ?? null,
    });
  }
  return { problems: setProblems(replies), score: scoreTriage(replies, outcomes) };
}
