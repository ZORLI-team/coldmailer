/**
 * What the product asks of a first email an agent wrote (CR-185): the
 * checks of every first email, each problem on the field that can put it
 * right, in words an agent can act on.
 */
import {
  ANGLE_SLOT_MAX_CHARACTERS,
  ANGLE_TEXT_MAX_CHARACTERS,
  TASK_RESULT_TRIES_MAX,
} from "@ce/core/constants";
import {
  FIRST_EMAIL_SLOTS,
  sentText,
  WRITTEN_SLOTS,
  skipIn,
  type TaskAnswers,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import { checkAngle, type AngleCheck, type AngleCheckFailure } from "../../angles/index.ts";
import type { TaskContext, TaskRow } from "../context.ts";
import { angleAnswerIn } from "./answers.ts";
import { reasonProblems, repeatedSentences, soundProblems, unlistedStatements } from "./human.ts";
import { emailOf } from "./plan.ts";

const FACTS: Partial<Record<AngleCheck, string>> = {
  claim_uncited:
    "For a statement about the company a label E1, E2 and so on; for one about the offer a label F1, F2 and so on",
  unknown_source: "Only labels that are in the material",
  quote_not_found: "Words copied exactly from the text behind the label",
  claim_not_in_email: "The statement's words exactly as they are in the email; leave out any other",
};

const problem = (
  name: string,
  sent: string | null,
  expected: string,
  code: TaskFieldProblem["code"] = "breaks_rule",
): TaskFieldProblem => ({ name, code, sent: sentText(sent), expected });

const textOf = (answers: TaskAnswers, name: string): string => {
  const value = answers[name]?.value;
  return typeof value === "string" ? value : "";
};

const longest = (answers: TaskAnswers): string =>
  FIRST_EMAIL_SLOTS.toSorted(
    (one, other) => textOf(answers, other).length - textOf(answers, one).length,
  )[0] ?? "opener";

/** The follow-up a limit was passed in, or undefined for the first email. */
const laterIn = (detail: string) => WRITTEN_SLOTS.find((slot) => detail.startsWith(`${slot}: `));

function problemOf(answers: TaskAnswers, { check, detail }: AngleCheckFailure): TaskFieldProblem[] {
  const facts = FACTS[check];
  if (facts !== undefined) return [problem("facts", detail, facts)];
  switch (check) {
    case "unsupported_figure": {
      const figure = detail.split(" ")[0] ?? "";
      const name = WRITTEN_SLOTS.find((slot) => textOf(answers, slot).includes(figure));
      return [
        problem(
          name ?? longest(answers),
          detail,
          "Only figures that are in the material; leave this one out",
        ),
      ];
    }
    case "sentence_incomplete": {
      const name = WRITTEN_SLOTS.find((slot) => detail.startsWith(`The ${slot} `));
      return [
        problem(name ?? "ask", detail, "Full sentences, each with an end; the ask is a question"),
      ];
    }
    case "too_many_words": {
      const later = laterIn(detail);
      return [
        problem(
          later ?? longest(answers),
          detail,
          later === undefined
            ? `A shorter email, greeting included: ${detail} words`
            : `A shorter follow-up, in words: ${detail}`,
          "too_long",
        ),
      ];
    }
    case "too_many_links":
      return [problem(laterIn(detail) ?? longest(answers), detail, `Fewer links: ${detail}`)];
    // A missing name is not the agent's to fix: the email waits in Review with that said.
    default:
      return [];
  }
}

function longTexts(answers: TaskAnswers): TaskFieldProblem[] {
  const over = (names: readonly string[], max: number) =>
    names
      .filter((name) => textOf(answers, name).length > max)
      .map((name) =>
        problem(name, textOf(answers, name), `At most ${String(max)} characters`, "too_long"),
      );
  return [
    ...over(["use_case", "pain"], ANGLE_TEXT_MAX_CHARACTERS),
    ...over(WRITTEN_SLOTS, ANGLE_SLOT_MAX_CHARACTERS),
  ];
}

export async function firstEmailProblems(
  context: TaskContext,
  task: TaskRow,
  answers: TaskAnswers,
  { finish }: { readonly finish: boolean },
): Promise<TaskFieldProblem[]> {
  const slots = WRITTEN_SLOTS.filter((name) => textOf(answers, name) !== "");
  const skip = skipIn(answers);
  // Nobody is written to, so there is no email to judge.
  if (skip !== null)
    return slots.length === 0
      ? []
      : [problem("skip", skip, "Either an email or skip: send skip alone, or leave it out")];
  const withSlot = slots.find((name) => textOf(answers, name).includes("{{"));
  if (withSlot !== undefined)
    return [
      problem(
        withSlot,
        textOf(answers, withSlot),
        "Plain text without {{slots}}: names are written out",
      ),
    ];
  const long = longTexts(answers);
  // The parts are read together, so a saved part is not judged yet.
  const whole = FIRST_EMAIL_SLOTS.every((name) => slots.includes(name));
  if (long.length > 0 || !finish || !whole) return long;
  const email = await emailOf(context, task);
  if (email === null) return [];
  const answer = angleAnswerIn(answers);
  const sound = await soundProblems(context, task, answer, email.context);
  return [
    ...checkAngle(answer, email.context).failures.flatMap((failure) => problemOf(answers, failure)),
    ...reasonProblems(answer, email.context),
    ...repeatedSentences(answer),
    // On the last try it goes to Review, marked, where a person must read it.
    ...(task.tries + 1 >= TASK_RESULT_TRIES_MAX
      ? []
      : unlistedStatements(answer, email.context.company.name).map((sentence) =>
          problem(
            WRITTEN_SLOTS.find((slot) => textOf(answers, slot).includes(sentence)) ?? "opener",
            sentence,
            "Something the material shows, listed in facts with its label and exact words; or said as a guess, such as my guess is; or left out",
          ),
        )),
    ...sound,
  ];
}
