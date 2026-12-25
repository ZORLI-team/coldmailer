/**
 * The sentences of a first email that no source stands behind (CR-186). The
 * API checks each claim the writer listed; a sentence it did not list is
 * only found here, so a person never reads "every claim is checked" beside
 * one that was not. A question states nothing.
 */
import type { ReviewItem } from "../queries.ts";
import { textOf } from "./changed-email.ts";

const SENTENCE_BREAK = /(?<=[.!?]["'”’)]*)\s+/;
const QUESTION = /\?["'”’)]*$/;

const flat = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
/** Without its end, so "clients." and "clients" are the same words. */
const words = (text: string) => flat(text).replace(/[.!?"'”’)]+$/, "");

export function unsourced({
  slots,
  claims,
  email,
  followUps,
}: Pick<ReviewItem, "slots" | "claims" | "email" | "followUps">): readonly string[] {
  const stated = claims.map((claim) => words(claim.text));
  return (
    Object.entries(slots)
      .filter(([name]) => name !== "subject")
      .flatMap(([, text]) => text.trim().split(SENTENCE_BREAK))
      .filter((sentence) => sentence !== "" && !QUESTION.test(sentence))
      // Nobody reads a sentence the campaign's own wording leaves out.
      .filter((sentence) => email === null || textOf(email, followUps).includes(sentence))
      .filter((sentence) => {
        const own = words(sentence);
        return !stated.some((claim) => own.includes(claim) || claim.includes(own));
      })
  );
}
