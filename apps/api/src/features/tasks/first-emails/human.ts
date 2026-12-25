/**
 * Whether a first email reads as one person's to another (CR-189): it rests
 * on a fact of this company, so it could not go to any other; what changed
 * lately did so lately; it has none of the phrases every mass email has; and
 * it does not open like the ones before it. These are asked of an agent
 * only: a person may write as they like.
 */
import {
  FIRST_EMAIL_FACT_FRESH_DAYS,
  FIRST_EMAIL_OPENING_WORDS,
  FIRST_EMAIL_OPENINGS_READ,
  FIRST_EMAIL_SAME_OPENING_MAX,
  TASK_RESULT_TRIES_MAX,
} from "@ce/core/constants";
import {
  EMPTY_FOLLOW_UP_PHRASES,
  isFollowUpSlot,
  openingOf,
  saysPhrase,
  sentText,
  STOCK_PHRASES,
  WRITTEN_SLOTS,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import { angles, desc, eq } from "@ce/db";
import type { AngleAnswer, AngleContext } from "../../angles/index.ts";
import { flat, wordCount } from "../../drafting/check/text.ts";
import { voiceOf } from "../../drafting/index.ts";
import type { TaskContext, TaskRow } from "../context.ts";

const LONG_DASH = "\u2014";

const problem = (name: string, sent: string, expected: string): TaskFieldProblem => ({
  name,
  code: "breaks_rule",
  sent: sentText(sent),
  expected,
});

/** Enough words to say something: one word, or one letter, proves nothing. */
const says = (text: string): boolean => wordCount(text) >= 2 || text.trim().length >= SAYS_LETTERS;
const SAYS_LETTERS = 8;

const SENTENCE_BREAK = /(?<=[.!?]["'\u201d\u2019)]*)\s+/;
/** You as the one a thing is done for or shown to: "I can send you", "teams like yours". */
const NOT_ABOUT_YOU =
  /\b(?:show|tell|send|ask|give|help|let|save|to|for|with|like|at|from) (?:you|yours|your team)\b/gi;
const ABOUT_YOU = /\byou(?:r|rs|'re|'ve|'ll|'d)?\b/i;
/** Said as a guess or a condition, which states nothing. */
const HEDGED =
  /\b(?:if|when|may|might|maybe|perhaps|probably|likely|guess|suspect|imagine|assume|wonder|could|would|think|sounds?|seems?|looks?)\b/i;

/** The month, which is no guess: "in May", "May 2026". */
const MONTH_MAY = /\b(?:in|since|last|this|by|until|from|of|\d+) may\b|\bmay \d+/g;

const bare = (text: string) => flat(text.replace(/[\u2018\u2019]/g, "'")).replace(/[.!?"')]+$/, "");

/**
 * The sentences that state something of the reader's company and are in no
 * row of facts, so nobody could check them. Read in English; in another
 * language Review still marks every sentence without a source.
 */
export function unlistedStatements(answer: AngleAnswer, companyName: string): string[] {
  const listed = answer.claims.map(({ text }) => bare(text));
  const company = flat(companyName);
  return answer.slots
    .filter(({ name }) => name !== "subject")
    .flatMap(({ text }) => text.trim().split(SENTENCE_BREAK))
    .filter((sentence) => {
      const own = bare(sentence);
      if (own === "" || sentence.includes("?")) return false;
      if (HEDGED.test(own.replace(MONTH_MAY, " "))) return false;
      const about =
        ABOUT_YOU.test(own.replace(NOT_ABOUT_YOU, " ")) ||
        (company !== "" && own.includes(company));
      return about && !listed.some((claim) => own.includes(claim) || claim.includes(own));
    });
}

/** The evidence behind what the email says about the company. */
function citedOf(answer: AngleAnswer, { evidence }: AngleContext) {
  const labels = new Set(
    answer.claims
      .filter(({ about }) => about === "prospect")
      .flatMap(({ sources }) => sources.map(({ label }) => label)),
  );
  const old = evidence.filter((item) => item.old === true);
  return evidence
    .filter(({ label }) => labels.has(label))
    .map((item) => {
      // The same words found twice, once with their date.
      const dated = old.find(
        ({ text }) => flat(text).includes(flat(item.text)) || flat(item.text).includes(flat(text)),
      );
      return dated === undefined ? item : { ...item, old: true, happenedOn: dated.happenedOn };
    });
}

/** Whether a statement is only in a follow-up, so the first email does not rest on it (CR-197). */
function onlyLater({ slots }: AngleAnswer, claim: string): boolean {
  const has = (later: boolean) =>
    slots.some(
      ({ name, text }) => isFollowUpSlot(name) === later && flat(text).includes(flat(claim)),
    );
  return has(true) && !has(false);
}

/** The follow-ups with a sentence that an email before them has: each must say something new. */
export function repeatedSentences({ slots }: AngleAnswer): TaskFieldProblem[] {
  const said = new Set<string>();
  return slots.flatMap(({ name, text }) => {
    const sentences = text.trim().split(SENTENCE_BREAK).filter(says);
    const again = isFollowUpSlot(name)
      ? sentences.find((sentence) => said.has(bare(sentence)))
      : undefined;
    for (const sentence of sentences) said.add(bare(sentence));
    return again === undefined
      ? []
      : [
          problem(
            name,
            again,
            "Something the emails before it do not say; this sentence is in one",
          ),
        ];
  });
}

/** What makes the reason to write no reason: nothing seen at the company, or old news. */
export function reasonProblems(answer: AngleAnswer, context: AngleContext): TaskFieldProblem[] {
  const claims = answer.claims.filter(
    ({ about, text, sources }) =>
      about === "prospect" &&
      !onlyLater(answer, text) &&
      says(text) &&
      sources.some(({ quote }) => says(quote)),
  );
  // Without one, this email would fit any company.
  if (claims.length === 0)
    return [
      problem(
        "facts",
        "no full statement about the company",
        "At least one statement of a few words in the email about this company, with its label (E1, E2...) and exact words. If nothing in the material gives a reason to write, send only skip",
      ),
    ];
  const cited = citedOf(answer, context);
  if (answer.whyNow !== "something_changed" || cited.length === 0) return [];
  return cited.every(({ old }) => old === true)
    ? [
        problem(
          "reason",
          `something_changed, from ${cited.map(({ label, happenedOn }) => `${label} (${happenedOn ?? ""})`).join(", ")}`,
          `Something from the last ${String(FIRST_EMAIL_FACT_FRESH_DAYS)} days, another reason that a fact proves, or only skip`,
        ),
      ]
    : [];
}

/** The openers of the newest first emails to other people. */
async function recentOpeners({ repository }: Pick<TaskContext, "repository">, task: TaskRow) {
  const rows = await repository.select(angles, {
    where: eq(angles.status, "ready"),
    orderBy: [desc(angles.writtenAt)],
    limit: FIRST_EMAIL_OPENINGS_READ,
  });
  return rows
    .filter(({ contactId }) => contactId !== task.contactId)
    .flatMap(({ slots }) => slots["opener"] ?? []);
}

/**
 * How the words sound. On the last try nothing is held against them: a
 * good reason to write is worth more than its style, and nothing goes out
 * before a person approves it.
 */
export async function soundProblems(
  context: TaskContext,
  task: TaskRow,
  answer: AngleAnswer,
  { evidence }: AngleContext,
): Promise<TaskFieldProblem[]> {
  if (task.tries + 1 >= TASK_RESULT_TRIES_MAX) return [];
  const [{ bannedPhrases }, openers] = await Promise.all([
    voiceOf(context.repository),
    recentOpeners(context, task),
  ]);
  const texts = answer.slots.filter(({ name }) => WRITTEN_SLOTS.includes(name));
  const theirs = evidence.map(({ text }) => text).join("\n");
  // A phrase the company uses itself may be what the email is about.
  const stock = STOCK_PHRASES.filter((phrase) => !saysPhrase(theirs, phrase));
  const problems = texts.flatMap(({ name, text }) => {
    const empty = isFollowUpSlot(name) ? EMPTY_FOLLOW_UP_PHRASES : [];
    const said = [...stock, ...empty, ...bannedPhrases].filter((phrase) =>
      saysPhrase(text, phrase),
    );
    if (text.includes(LONG_DASH)) said.push(LONG_DASH);
    return said.length === 0
      ? []
      : [
          problem(
            name,
            text,
            `The same in your own plain words, without: ${said.map((phrase) => `"${phrase}"`).join(", ")}`,
          ),
        ];
  });
  const opener = texts.find(({ name }) => name === "opener")?.text ?? "";
  const opening = openingOf(opener, FIRST_EMAIL_OPENING_WORDS);
  const same = openers.filter((other) => openingOf(other, FIRST_EMAIL_OPENING_WORDS) === opening);
  if (same.length < FIRST_EMAIL_SAME_OPENING_MAX) return problems;
  if (problems.some(({ name }) => name === "opener")) return problems;
  return [
    ...problems,
    problem(
      "opener",
      opener,
      `Another way in: ${String(same.length)} of the last emails begin with "${opening}"`,
    ),
  ];
}
