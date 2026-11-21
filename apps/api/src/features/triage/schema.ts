/**
 * What the classifier answers (docs/REFERENCE.md, Triage step 3;
 * AC-F027-2), validated by the model runner, which asks again once and then
 * fails (CL-AI-03): intent, confidence, summary, questions, proposed times,
 * return date, referral, follow-up date and language. `toDetails` keeps the
 * parts the triage row stores, with a referral's address only when it is one.
 */
import {
  TRIAGE_LIST_MAX_ITEMS,
  TRIAGE_SUMMARY_MAX_CHARACTERS,
  TRIAGE_TEXT_MAX_CHARACTERS,
} from "@ce/core/constants";
import type { TriageDetails } from "@ce/db";
import { z } from "zod";
import { CLASSIFIER_INTENTS } from "./intents.ts";

const day = z.iso.date();
const item = z.string().trim().min(1).max(TRIAGE_TEXT_MAX_CHARACTERS);
const list = z.array(item).max(TRIAGE_LIST_MAX_ITEMS);

export const classifierAnswerSchema = z.object({
  intent: z.enum(CLASSIFIER_INTENTS),
  confidence: z.number().min(0).max(1),
  summary: z.string().trim().max(TRIAGE_SUMMARY_MAX_CHARACTERS),
  questions: list,
  proposed_times: list,
  return_date: day.nullable(),
  referral: z
    .object({
      name: z.string().trim().min(1).max(TRIAGE_SUMMARY_MAX_CHARACTERS).nullable(),
      email: z.string().trim().max(TRIAGE_SUMMARY_MAX_CHARACTERS).nullable(),
    })
    .nullable(),
  follow_up_date: day.nullable(),
  language: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
    .nullable(),
});
export type ClassifierAnswer = z.output<typeof classifierAnswerSchema>;

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** The parts of an answer the triage row keeps. */
export function toDetails(answer: ClassifierAnswer): TriageDetails {
  const email = answer.referral?.email?.toLowerCase() ?? null;
  const referral =
    answer.referral === null
      ? null
      : { name: answer.referral.name, email: email !== null && EMAIL.test(email) ? email : null };
  return {
    questions: answer.questions,
    proposedTimes: answer.proposed_times,
    returnDate: answer.return_date,
    referral: referral?.name === null && referral.email === null ? null : referral,
    followUpDate: answer.follow_up_date,
    language: answer.language,
  };
}
