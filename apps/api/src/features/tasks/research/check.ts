/**
 * What the product itself asks of a research result (CR-185), beside the
 * form: every rule of the persona is answered, a quote is short enough to
 * use, and each person is named on the page given for them.
 */
import { RESEARCH_SNIPPET_MAX_CHARACTERS } from "@ce/core/constants";
import { normalizeAddress } from "@ce/adapters/addresses";
import { unknownMustHaves } from "@ce/core/fit";
import {
  sentText,
  unanswered,
  verdictsOf,
  type TaskAnswers,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import type { TaskContext, TaskRow } from "../context.ts";
import type { PageLooker } from "../work/pages.ts";
import { asksOf, briefOfTask, personaOf } from "./asks.ts";
import { peopleIn, type NamedPerson } from "./people.ts";

function longQuotes(answers: TaskAnswers): TaskFieldProblem[] {
  return Object.entries(answers)
    .filter(([, { quote }]) => quote !== null && quote.length > RESEARCH_SNIPPET_MAX_CHARACTERS)
    .map(([name, { quote }]) => ({
      name,
      code: "too_long",
      sent: sentText(quote),
      expected: `A quote of one sentence, at most ${String(RESEARCH_SNIPPET_MAX_CHARACTERS)} characters`,
    }));
}

/** Whether the page names the person, and shows the address given for them. */
async function personProblem(
  pages: PageLooker,
  { name, page, address }: NamedPerson,
): Promise<TaskFieldProblem | null> {
  const wrong = (sent: string | null, expected: string): TaskFieldProblem => ({
    name: "people",
    code: "quote_not_on_page",
    sent: sentText(sent),
    expected,
  });
  if (page === null) return wrong(name, "For each person, the https:// page that names them");
  // A page nobody can open is no proof that the person exists.
  if ((await pages.quoteOnPage(page, name)) !== "yes")
    return wrong(name, "A name written as it is on the page given for them; else leave them out");
  if (address === null) return null;
  if (normalizeAddress(address) === null || (await pages.quoteOnPage(page, address)) !== "yes")
    return wrong(address, "Only an address that the page shows; else leave the address empty");
  return null;
}

export async function researchProblems(
  context: TaskContext,
  task: TaskRow,
  answers: TaskAnswers,
  { finish, pages }: { finish: boolean; pages: PageLooker },
): Promise<TaskFieldProblem[]> {
  const brief = await briefOfTask(context, task);
  const persona = brief === null ? null : await personaOf(context.repository, brief);
  if (persona === null) return [];
  const people = await Promise.all(peopleIn(answers).map((each) => personProblem(pages, each)));
  const first = people.find((problem) => problem !== null);
  const open = finish ? unanswered(asksOf(persona), answers) : [];
  return [
    ...longQuotes(answers),
    ...(first === undefined ? [] : [first]),
    ...open.map((name) => ({
      name,
      code: "missing" as const,
      sent: null,
      expected: "true or false with its page and quote, or not_found: true",
    })),
  ];
}

/**
 * Whether a person decides about the company: something it must have is
 * not known, and nothing else turned it away.
 */
export async function mustHaveUnknown(
  context: TaskContext,
  task: TaskRow,
  answers: TaskAnswers,
): Promise<boolean> {
  const brief = await briefOfTask(context, task);
  const persona = brief === null ? null : await personaOf(context.repository, brief);
  if (persona === null) return false;
  const verdicts = verdictsOf(asksOf(persona), answers);
  const away =
    verdicts.ruledOut.some(({ answer }) => answer === true) ||
    verdicts.mustHaves.some(({ answer }) => answer === false);
  return !away && unknownMustHaves(verdicts).length > 0;
}
