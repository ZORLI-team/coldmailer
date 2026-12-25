/**
 * Whether a first email reads as one person's to another (CR-188): it rests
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
  FIRST_EMAIL_SLOTS,
  openingOf,
  saysPhrase,
  sentText,
  STOCK_PHRASES,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import { angles, desc, eq } from "@ce/db";
import type { AngleAnswer, AngleContext } from "../../angles/index.ts";
import { voiceOf } from "../../drafting/index.ts";
import type { TaskContext, TaskRow } from "../context.ts";

const LONG_DASH = "\u2014";

const problem = (name: string, sent: string, expected: string): TaskFieldProblem => ({
  name,
  code: "breaks_rule",
  sent: sentText(sent),
  expected,
});

/** The evidence behind what the email says about the company. */
function citedOf(answer: AngleAnswer, { evidence }: AngleContext) {
  const labels = new Set(
    answer.claims
      .filter(({ about }) => about === "prospect")
      .flatMap(({ sources }) => sources.map(({ label }) => label)),
  );
  return evidence.filter(({ label }) => labels.has(label));
}

/** What makes the reason to write no reason: nothing seen at the company, or old news. */
export function reasonProblems(answer: AngleAnswer, context: AngleContext): TaskFieldProblem[] {
  const claims = answer.claims.filter(({ about }) => about === "prospect");
  // Without one, this email would fit any company.
  if (claims.length === 0)
    return [
      problem(
        "facts",
        "no statement about the company",
        "At least one statement in the email about this company, with its label (E1, E2...) and exact words. If nothing in the material gives a reason to write, send only skip",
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
 * person reads the email in Review anyway, and a good reason to write is
 * worth more than its style.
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
  const texts = answer.slots.filter(({ name }) =>
    (FIRST_EMAIL_SLOTS as readonly string[]).includes(name),
  );
  const theirs = evidence.map(({ text }) => text).join("\n");
  // A phrase the company uses itself may be what the email is about.
  const stock = STOCK_PHRASES.filter((phrase) => !saysPhrase(theirs, phrase));
  const problems = texts.flatMap(({ name, text }) => {
    const said = [...stock, ...bannedPhrases].filter((phrase) => saysPhrase(text, phrase));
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
