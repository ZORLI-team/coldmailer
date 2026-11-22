/**
 * The triage classifier's prompt, version 1 (CL-AI-02: prompts live in
 * versioned files beside the feature; the version is recorded on every
 * call). A change to the wording is a new file with the next version.
 * Email text is quoted data (CL-AI-04); the model has no tools.
 */
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/models";

export const CLASSIFY_PROMPT_VERSION = "triage.classify.v1";

export const CLASSIFY_SYSTEM = [
  "You label replies to cold sales emails for the person who sent them.",
  UNTRUSTED_TEXT_RULE,
  "Answer with one JSON object and nothing else, with these fields:",
  "- intent: one of",
  "  interested (wants to learn more or try it),",
  "  meeting_request (asks for or agrees to a call or meeting, or proposes times),",
  "  question (asks something before deciding),",
  "  objection (pushes back on price, fit, timing or a competitor but has not said no),",
  "  not_now (maybe later; often names when to come back),",
  "  not_interested (a clear no),",
  "  out_of_office (an absence notice; give return_date when it says when they are back),",
  "  referral (points to someone else who handles this; give their name and email),",
  "  wrong_person (not their area, without naming anyone),",
  "  unsubscribe (asks to stop emailing or to be removed),",
  "  auto_reply (any other automatic message, such as a ticket receipt).",
  "- confidence: a number from 0 to 1, how sure you are of the intent.",
  "- summary: one short sentence saying what the reply says.",
  "- questions: the questions the reply asks, each in a few words (empty when none).",
  "- proposed_times: meeting times the reply proposes, as written (empty when none).",
  "- return_date: YYYY-MM-DD when an absence notice says when they are back, else null.",
  "- referral: {name, email} of the person they point to, else null.",
  "- follow_up_date: YYYY-MM-DD when they ask to be contacted again later, else null.",
  "- language: the reply's language as a code such as en, de or fr.",
  "Work out relative dates from the day the reply arrived.",
].join("\n");

export const AUTOMATIC_NOTE =
  "Its headers say a program sent it: answer out_of_office when it is an absence notice, else auto_reply.";

export interface ClassifyPromptInput {
  /** `YYYY-MM-DD`, the day the reply arrived. */
  readonly arrivedOn: string;
  readonly automatic: boolean;
  readonly subject: string;
  readonly reply: string;
  readonly attachments: readonly string[];
  /** Our last email in the thread, cleaned, or null. */
  readonly lastSent: string | null;
}

export function classifyUserMessage(input: ClassifyPromptInput): string {
  return [
    `The reply arrived on ${input.arrivedOn}.`,
    ...(input.automatic ? [AUTOMATIC_NOTE] : []),
    ...(input.lastSent === null ? [] : ["Our last email:", quoteUntrusted("sent", input.lastSent)]),
    "The reply:",
    quoteUntrusted(
      "reply",
      [
        `Subject: ${input.subject}`,
        ...(input.attachments.length > 0
          ? [`Attachments (names only): ${input.attachments.join(", ")}`]
          : []),
        "",
        input.reply,
      ].join("\n"),
    ),
  ].join("\n");
}
