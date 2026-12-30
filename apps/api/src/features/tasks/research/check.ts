/**
 * What the product itself asks of a research result (CR-185), beside the
 * form: every rule of the persona is answered, a quote is short enough to
 * use, and each person is named on the page given for them. Everyone who is
 * wrong is named at once, and the last try keeps the others (CR-221).
 */
import { RESEARCH_SNIPPET_MAX_CHARACTERS, TASK_RESULT_TRIES_MAX } from "@ce/core/constants";
import { normalizeAddress } from "@ce/adapters/addresses";
import { unknownMustHaves } from "@ce/core/fit";
import type { GoalKeep } from "@ce/core/goals";
import {
  keepName,
  sentText,
  TIME_ZONE,
  TOOL_PEOPLE,
  unanswered,
  verdictsOf,
  type TaskAnswers,
  type TaskCell,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import { companies, eq } from "@ce/db";
import type { TaskContext, TaskRow } from "../context.ts";
import { personaRank, type PersonaTargets } from "../../contacts/find/titles.ts";
import { NOT_FOUND, type Checked } from "../work/check.ts";
import type { PageLooker } from "../work/pages.ts";
import { asksOf, briefOfTask, personaOf, type Persona } from "./asks.ts";
import {
  givenTimeZone,
  peopleIn,
  timeZoneIn,
  toolPeopleIn,
  type NamedPerson,
  type ToolPerson,
} from "./people.ts";
import { keepsOf } from "./keeps.ts";
import { isHttps } from "../../attributes/validate.ts";
import { isSharedAddress } from "../../contacts/find/shared.ts";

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

function timeZoneProblem(answers: TaskAnswers): TaskFieldProblem[] {
  const given = givenTimeZone(answers);
  if (given === null || timeZoneIn(answers) !== null) return [];
  return [
    {
      name: TIME_ZONE.name,
      code: "breaks_rule",
      sent: sentText(given),
      expected: "The time zone's own name, such as Europe/London; else leave it out",
    },
  ];
}

const targetsOf = ({ titles, seniority, untitled }: Persona): PersonaTargets => ({
  titles: titles.values,
  seniority: seniority.values,
  untitled: untitled ?? false,
});

function titlesWanted({ titles, seniority }: PersonaTargets): string {
  const one = [
    ...(titles.length === 0 ? [] : [`with one of these titles: ${titles.join(", ")}`]),
    ...(seniority.length === 0 ? [] : [`at one of these levels: ${seniority.join(", ")}`]),
  ];
  return one.length === 0
    ? "For each person, their job title as the page gives it"
    : `Someone ${one.join(", or ")}. Leave everyone else out`;
}

/**
 * What is wrong with the people a tool found (CR-250), as far as can be told
 * without the tool: a cell left empty, a title the persona does not look
 * for, or an address that is nobody's own or not at the company. On the last
 * try nothing is: contact finding leaves out the wrong ones itself.
 */
function toolPeopleProblems(
  task: TaskRow,
  answers: TaskAnswers,
  persona: Persona,
  domain: string,
): TaskFieldProblem[] {
  const answer = answers[TOOL_PEOPLE.name];
  if (answer === undefined || !Array.isArray(answer.value)) return [];
  if (task.tries + 1 >= TASK_RESULT_TRIES_MAX) return [];
  const wanted = targetsOf(persona);
  const wrongWith = ({ name, title, address }: ToolPerson): string | null => {
    const own = normalizeAddress(address);
    if (own === null || !own.endsWith(`@${domain}`))
      return `${name}: an address at ${domain}; else leave them out`;
    if (isSharedAddress(own)) return `${name}: their own address, not a shared inbox`;
    return personaRank(title, wanted) === null ? `${name}: ${titlesWanted(wanted)}` : null;
  };
  const people = toolPeopleIn(answers);
  const expected = [
    ...(people.length < answer.value.length
      ? ["For each person, their name, address and the tool that gave it"]
      : []),
    ...people.flatMap((person) => wrongWith(person) ?? []),
  ];
  if (expected.length === 0) return [];
  return [
    {
      name: TOOL_PEOPLE.name,
      code: "breaks_rule",
      sent: sentText(answer.value),
      expected: expected.join(". "),
    },
  ];
}

/** Whether the page names the person, the persona looks for them, and the page shows the address given for them. */
async function personProblem(
  pages: PageLooker,
  { name, title, page, address }: NamedPerson,
  persona: Persona,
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
  // Contact finding keeps only the people the persona looks for: say so while the agent can look on.
  const wanted = targetsOf(persona);
  if (personaRank(title, wanted) === null)
    return {
      ...wrong(`${name}, ${title ?? "no title"}`, titlesWanted(wanted)),
      code: "breaks_rule",
    };
  if (address === null) return null;
  if (normalizeAddress(address) === null || (await pages.quoteOnPage(page, address)) !== "yes")
    return wrong(address, "Only an address that the page shows; else leave the address empty");
  return null;
}

/** Whether an address kept for the person (CR-255) is not one, or does not open. */
async function keptLinkProblem(
  pages: PageLooker,
  person: string,
  row: Readonly<Record<string, TaskCell>>,
  links: readonly GoalKeep[],
): Promise<TaskFieldProblem | null> {
  for (const keep of links) {
    const cell = row[keepName(keep)];
    if (cell === undefined || cell === null || cell === "") continue;
    const address = String(cell);
    if (isHttps(address) && (await pages.linkOpens(address)) !== "no") continue;
    return {
      name: "people",
      code: "link_does_not_open",
      sent: sentText(`${person}: ${address}`),
      expected: `${keep.title}: a public https:// address that opens; else leave it empty`,
    };
  }
  return null;
}

const peopleRows = (rows: readonly (string | Record<string, TaskCell>)[]) =>
  rows.filter((row) => typeof row !== "string");

/** `checked` with its people looked up; the same when the task is no research, or names nobody. */
export async function withPeopleRead(
  context: TaskContext,
  task: TaskRow,
  checked: Checked,
  pages: PageLooker,
): Promise<Checked> {
  const { people: answer, ...others } = checked.accepted;
  if (answer === undefined || !Array.isArray(answer.value)) return checked;
  const brief = await briefOfTask(context, task);
  const persona = brief === null ? null : await personaOf(context.repository, brief);
  if (persona === null) return checked;
  const keeps = await keepsOf(context, context.workspaceId, persona);
  const links = keeps.filter((each) => each.appliesTo === "contact" && each.valueType === "link");
  const read = await Promise.all(
    peopleRows(answer.value).map(async (row) => {
      const [person] = peopleIn({ people: { ...answer, value: [row] } });
      const wrong =
        person === undefined
          ? null
          : ((await personProblem(pages, person, persona)) ??
            (await keptLinkProblem(pages, person.name, row, links)));
      return { row, wrong };
    }),
  );
  const wrong = read.flatMap((each) => each.wrong ?? []);
  const [first] = wrong;
  if (first === undefined) return checked;
  if (task.tries + 1 >= TASK_RESULT_TRIES_MAX) {
    const good = read.filter((each) => each.wrong === null).map(({ row }) => row);
    const people = good.length > 0 ? { ...answer, value: good } : NOT_FOUND;
    return { ...checked, accepted: { ...others, people } };
  }
  const expected = wrong.map((each) => `${String(each.sent)}: ${each.expected}`);
  const all = {
    ...first,
    expected: `Correct or leave out these people, then send everyone again. ${expected.join(". ")}`,
  };
  return { accepted: others, problems: [...checked.problems, wrong.length === 1 ? first : all] };
}

export async function researchProblems(
  context: TaskContext,
  task: TaskRow,
  answers: TaskAnswers,
  { finish }: { finish: boolean },
): Promise<TaskFieldProblem[]> {
  const brief = await briefOfTask(context, task);
  const persona = brief === null ? null : await personaOf(context.repository, brief);
  if (persona === null) return [];
  const open = finish ? unanswered(asksOf(persona), answers) : [];
  const [company] = await context.repository.select(companies, {
    where: eq(companies.id, brief?.companyId ?? ""),
    limit: 1,
  });
  return [
    ...longQuotes(answers),
    ...timeZoneProblem(answers),
    ...(company === undefined ? [] : toolPeopleProblems(task, answers, persona, company.domain)),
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
