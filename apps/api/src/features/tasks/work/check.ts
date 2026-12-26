/**
 * Checking what an agent sends for a task (CR-185): the form of every field,
 * then its quotes and links. All problems come back at once, and every
 * field that passes is kept, so it need not be sent again.
 */
import {
  checkAnswer,
  sentText,
  type TaskAnswer,
  type TaskAnswerInput,
  type TaskAnswers,
  type TaskField,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import type { PageLooker } from "./pages.ts";

export interface Checked {
  readonly accepted: TaskAnswers;
  readonly problems: readonly TaskFieldProblem[];
}

/** Looks at the page or link an answer names; answers the problem, or the answer with what was found. */
async function looked(
  pages: PageLooker,
  field: TaskField,
  answer: TaskAnswer,
): Promise<TaskAnswer | TaskFieldProblem> {
  const { value, sourceUrl, quote } = answer;
  let checked: boolean | null = null;
  if (field.kind === "link" && typeof value === "string") {
    const opens = await pages.linkOpens(value);
    if (opens === "no")
      return {
        name: field.name,
        code: "link_does_not_open",
        sent: sentText(value),
        expected: "A public https:// link that opens without signing in",
      };
    checked = opens === "yes";
  }
  if (sourceUrl !== null && quote !== null) {
    const found = await pages.quoteOnPage(sourceUrl, quote);
    if (found === "no")
      return {
        name: field.name,
        code: "quote_not_on_page",
        sent: sentText(quote),
        expected: "Words copied exactly from the page at source_url, or not_found: true",
      };
    checked = found === "yes" && checked !== false;
  }
  return { ...answer, checked };
}

export async function checkAnswers(
  form: readonly TaskField[],
  inputs: readonly TaskAnswerInput[],
  pages: PageLooker | null,
): Promise<Checked> {
  const accepted: Record<string, TaskAnswer> = {};
  const problems: TaskFieldProblem[] = [];
  // A field sent twice counts as it was sent last.
  const latest = new Map(inputs.map((input) => [input.name, input]));
  await Promise.all(
    [...latest.values()].map(async (input) => {
      const field = form.find(({ name }) => name === input.name);
      if (field === undefined) {
        const expected = `One of: ${form.map(({ name }) => name).join(", ")}`;
        problems.push({ name: input.name, code: "unknown_field", sent: null, expected });
        return;
      }
      const checked = checkAnswer(field, input, { sourced: pages !== null });
      if (!checked.ok) {
        problems.push(checked.problem);
        return;
      }
      const result = pages === null ? checked.answer : await looked(pages, field, checked.answer);
      if ("code" in result) problems.push(result);
      else accepted[field.name] = result;
    }),
  );
  const order = new Map(form.map(({ name }, index) => [name, index]));
  const place = ({ name }: TaskFieldProblem) => order.get(name) ?? form.length;
  return { accepted, problems: problems.sort((one, other) => place(one) - place(other)) };
}

/** What is recorded for a field nobody could answer. */
export const NOT_FOUND: TaskAnswer = { value: null, sourceUrl: null, quote: null, checked: null };

/** The required fields that have no accepted answer and no problem of their own yet. */
export function missingFields(
  form: readonly TaskField[],
  answers: TaskAnswers,
  problems: readonly TaskFieldProblem[],
): TaskFieldProblem[] {
  const known = new Set([...Object.keys(answers), ...problems.map(({ name }) => name)]);
  return form
    .filter(({ name, required }) => required && !known.has(name))
    .map(({ name, label }) => ({
      name,
      code: "missing" as const,
      sent: null,
      expected: `${label}: this field is required`,
    }));
}
