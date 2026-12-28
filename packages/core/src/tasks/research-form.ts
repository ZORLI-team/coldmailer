/**
 * The form of one research task (CR-185): the persona's own rules as
 * questions, before the fields of the type, and what their answers say. An
 * answer counts only when its quote was found on its page, or when a person
 * gave it.
 */
import { MAX_CONTACTS_PER_COMPANY, TASK_LABEL_MAX_CHARACTERS } from "../constants/index.ts";
import { FINDINGS } from "./findings.ts";
import type { TaskAnswer, TaskAnswers, TaskField } from "./form.ts";

/** What a persona version asks about a company. */
export interface ResearchAsks {
  readonly industries: readonly string[];
  readonly disqualifiers: readonly string[];
  readonly mustHaves: readonly string[];
  readonly signals: readonly string[];
}

export const RULES_OUT = "rules_out";
export const MUST_HAVE = "must_have";
export const SIGNAL = "signal";
const ASKED = [RULES_OUT, MUST_HAVE, SIGNAL] as const;

const nameOf = (kind: (typeof ASKED)[number], at: number) => `${kind}_${String(at + 1)}`;

const cut = (text: string) =>
  text.length > TASK_LABEL_MAX_CHARACTERS
    ? `${text.slice(0, TASK_LABEL_MAX_CHARACTERS - 1)}…`
    : text;

/** What the company must have, the persona's industries among it. */
export const mustHavesOf = ({ industries, mustHaves }: ResearchAsks): string[] => [
  ...(industries.length === 0 ? [] : [`Works in ${industries.join(" or ")}`]),
  ...mustHaves,
];

const question = (name: string, label: string, help: string): TaskField => ({
  name,
  label: cut(label),
  kind: "yes_no",
  required: false,
  source: true,
  help,
});

/**
 * Where in time the people work (CR-186), so emails to them go out in their
 * working hours without a person looking it up for each one.
 */
export const TIME_ZONE: TaskField = Object.freeze({
  name: "time_zone",
  label: "Their time zone",
  kind: "text",
  required: false,
  source: false,
  help: "The time zone of the place where the people you name work, by its own name, such as Europe/London. Leave it out when no page says where that is.",
});

/** What the company calls itself (CR-186): an import of domains knows only those, and emails name it. */
export const COMPANY_NAME: TaskField = Object.freeze({
  name: "company_name",
  label: "Their name",
  kind: "text",
  required: false,
  source: false,
  help: "The company's name as it writes it itself, without Ltd, Inc or a slogan, such as Copperleaf. Emails to them use it. Leave it out when no page says it.",
});

/**
 * People a tool of the agent's own found, such as Hunter (CR-250). Zorli
 * cannot look them up, so they stay the agent's word until a person
 * confirms the address or approves the email.
 */
export const TOOL_PEOPLE: TaskField = Object.freeze({
  name: "people_from_tools",
  label: "People your own tools found",
  kind: "table",
  required: false,
  source: false,
  options: ["name", "title", "address", "tool"],
  help: `Only when no page names the right person or shows their address, and the user gave you a tool that finds people, such as Hunter: up to ${String(MAX_CONTACTS_PER_COMPANY)} people who work there now, with the job titles in the material. Copy the name, title and address as the tool gave them, and name the tool. Leave out an address the tool calls invalid. Never send one you made up or worked out from others. A person approves each before any email.`,
});

/** The form for a company: what rules it out first, then what it must have, the type's fields, and signals. */
export function researchForm(type: readonly TaskField[], asks: ResearchAsks): TaskField[] {
  const own = [
    ...asks.disqualifiers.map((rule, at) =>
      question(
        nameOf(RULES_OUT, at),
        `Rules it out: ${rule}`,
        `true only when a page plainly shows this: ${rule}. Otherwise not_found: true.`,
      ),
    ),
    ...mustHavesOf(asks).map((rule, at) =>
      question(
        nameOf(MUST_HAVE, at),
        `Must have: ${rule}`,
        `true or false when a page says so: ${rule}. Otherwise not_found: true.`,
      ),
    ),
  ];
  const signals = asks.signals.map((signal, at) =>
    question(
      nameOf(SIGNAL, at),
      `Signal: ${signal}`,
      `true when a page shows this: ${signal}. Otherwise not_found: true.`,
    ),
  );
  const after = [FINDINGS, TOOL_PEOPLE, COMPANY_NAME, TIME_ZONE, ...signals];
  const taken = new Set([...own, ...after].map(({ name }) => name));
  return [...own, ...type.filter(({ name }) => !taken.has(name)), ...after];
}

export interface RuleAnswer {
  readonly rule: string;
  /** Null when it is not known: not found, not answered, or a page nobody could check. */
  readonly answer: boolean | null;
  readonly quote: string | null;
}

/** Whether an answer may be relied on: its quote is on its page, or a person gave it. */
export const isReliable = (answer: TaskAnswer | undefined): answer is TaskAnswer =>
  answer !== undefined && answer.value !== null && answer.checked !== false;

export interface ResearchVerdicts {
  readonly ruledOut: readonly RuleAnswer[];
  readonly mustHaves: readonly RuleAnswer[];
  readonly signals: readonly RuleAnswer[];
}

/** What the answers say about each of the persona's rules. */
export function verdictsOf(asks: ResearchAsks, answers: TaskAnswers): ResearchVerdicts {
  const read = (kind: (typeof ASKED)[number], rules: readonly string[]): RuleAnswer[] =>
    rules.map((rule, at) => {
      const answer = answers[nameOf(kind, at)];
      return isReliable(answer) && typeof answer.value === "boolean"
        ? { rule, answer: answer.value, quote: answer.quote }
        : { rule, answer: null, quote: null };
    });
  return {
    ruledOut: read(RULES_OUT, asks.disqualifiers),
    mustHaves: read(MUST_HAVE, mustHavesOf(asks)),
    signals: read(SIGNAL, asks.signals),
  };
}

/** The questions still to answer: none once something rules the company out. */
export function unanswered(asks: ResearchAsks, answers: TaskAnswers): string[] {
  if (verdictsOf(asks, answers).ruledOut.some(({ answer }) => answer === true)) return [];
  return [
    ...asks.disqualifiers.map((_, at) => nameOf(RULES_OUT, at)),
    ...mustHavesOf(asks).map((_, at) => nameOf(MUST_HAVE, at)),
  ].filter((name) => !(name in answers));
}

/** Whether the field is one of the persona's questions. */
export const isAsked = (name: string): boolean =>
  ASKED.some((kind) => new RegExp(`^${kind}_\\d+$`).test(name));
