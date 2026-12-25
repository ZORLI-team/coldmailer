/**
 * The facts research collects about a company (CR-188): any number of them,
 * each with its own page, its words, when it happened, and whether it was
 * seen or only guessed. An email may state a seen fact; a guess only helps
 * to think. The product adds this field to every research task, whatever
 * the workspace made of the type.
 */
import {
  RESEARCH_FACT_MAX_CHARACTERS,
  RESEARCH_FINDINGS_MAX,
  RESEARCH_SNIPPET_MAX_CHARACTERS,
} from "../constants/index.ts";
import type { TaskAnswers, TaskCell, TaskField } from "./form.ts";

/** What a fact tells, the most useful for a first email first. */
export const FINDING_TOPICS = Object.freeze({
  own_words: "what they say themselves about a problem or a goal",
  what_changed: "something new, with its date: a role, a launch, a place, a client, an event",
  how_they_work: "work they do by hand, again and again, or in large numbers",
  example_of_work: "one named project, client or product, and what was made",
  tools: "what they use or ask for today",
  people: "who does or decides what, in their work",
  size_and_money: "how big they are, what they charge, how many clients or open roles",
  reason_not_to_write: "anything that speaks against writing to them now",
  other: "anything else that helps to understand their work",
} as const);
export type FindingTopic = keyof typeof FINDING_TOPICS;
const TOPICS = Object.keys(FINDING_TOPICS) as FindingTopic[];
const isTopic = (text: string | null): text is FindingTopic =>
  text !== null && (TOPICS as readonly string[]).includes(text);

export const FINDING_COLUMNS = Object.freeze([
  "fact",
  "topic",
  "status",
  "date",
  "page",
  "quote",
] as const);
/** The column the product adds once it looked for the words on their page: `yes`, or `unknown`. */
export const FINDING_CHECKED = "checked";

const EXAMPLE = {
  fact: "They are hiring a bookkeeper",
  topic: "what_changed",
  status: "seen",
  date: "2026-03-14",
  page: "https://example.com/jobs/bookkeeper",
  quote: "We are looking for a bookkeeper to take over our monthly invoices",
};

export const FINDINGS: TaskField = Object.freeze({
  name: "findings",
  label: "Everything useful you found",
  kind: "table",
  required: false,
  source: false,
  help: [
    `Up to ${String(RESEARCH_FINDINGS_MAX)} facts, one row each. fact: one plain sentence.`,
    `topic: ${TOPICS.map((topic) => `${topic} (${FINDING_TOPICS[topic]})`).join("; ")}.`,
    "status: seen, with page and quote, words copied exactly from that page; or guessed, for what you conclude yourself.",
    "date: when it happened, as 2026-03-14, 2026-03 or 2026; null when no page says it.",
    `Send all rows each time: they replace the ones before. A row: ${JSON.stringify(EXAMPLE)}`,
  ].join(" "),
  options: [...FINDING_COLUMNS],
});

export interface Finding {
  readonly fact: string;
  readonly topic: FindingTopic;
  readonly seen: boolean;
  /** `2026`, `2026-03` or `2026-03-14`; null when no page says it. */
  readonly date: string | null;
  readonly page: string | null;
  readonly quote: string | null;
  /** Whether the words were found on the page; null when nobody looked. */
  readonly checked: boolean | null;
}

const textOf = (cell: TaskCell | undefined): string | null => {
  const text = cell === null || cell === undefined ? "" : String(cell).trim();
  return text === "" ? null : text;
};

const DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

/** The last moment of the day, month or year `date` names, in UTC; null when it names none. */
export function endOfDate(date: string): number | null {
  const [, year, month, day] = DATE.exec(date) ?? [];
  if (year === undefined) return null;
  const [y, m, d] = [Number(year), Number(month ?? "12"), Number(day ?? "1")];
  const start = new Date(Date.UTC(y, m - 1, d));
  if (start.getUTCMonth() !== m - 1 || start.getUTCDate() !== d) return null;
  return (day === undefined ? Date.UTC(y, m, 1) : Date.UTC(y, m - 1, d + 1)) - 1;
}

const isPage = (text: string) => URL.canParse(text) && new URL(text).protocol === "https:";

type Row = Readonly<Record<string, TaskCell>>;

/** One row as a fact, or what is wrong with it, in words an agent can act on. */
export function findingOf(row: Row): Finding | string {
  const cell = (name: string) => textOf(row[name]);
  const [fact, topic, status, date] = [cell("fact"), cell("topic"), cell("status"), cell("date")];
  const [page, quote, checked] = [cell("page"), cell("quote"), cell(FINDING_CHECKED)];
  if (fact === null) return "fact: one plain sentence";
  if (fact.length > RESEARCH_FACT_MAX_CHARACTERS)
    return `fact: at most ${String(RESEARCH_FACT_MAX_CHARACTERS)} characters`;
  if (!isTopic(topic)) return `topic: one of ${TOPICS.join(", ")}`;
  if (status !== "seen" && status !== "guessed") return "status: seen or guessed";
  if (date !== null && endOfDate(date) === null)
    return "date: a real date as 2026-03-14, 2026-03 or 2026, or null";
  if (page !== null && !isPage(page)) return "page: the https:// address of the page";
  if (quote !== null && quote.length > RESEARCH_SNIPPET_MAX_CHARACTERS)
    return `quote: one sentence, at most ${String(RESEARCH_SNIPPET_MAX_CHARACTERS)} characters`;
  const seen = status === "seen";
  if (seen && (page === null || quote === null))
    return "page and quote: a fact you saw needs both; one you conclude yourself is guessed";
  return {
    fact,
    topic,
    seen,
    date,
    page,
    quote,
    checked: checked === null ? null : checked === "yes",
  };
}

/** The rows of the field as they were sent; none when it holds no table. */
export function findingRows(answers: TaskAnswers): Row[] {
  const rows = answers[FINDINGS.name]?.value;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => (typeof row === "string" ? [] : [row]));
}

/** The facts that are well formed, the most useful topic first. */
export function findingsIn(answers: TaskAnswers): Finding[] {
  return findingRows(answers)
    .map(findingOf)
    .filter((finding) => typeof finding !== "string")
    .toSorted((one, other) => TOPICS.indexOf(one.topic) - TOPICS.indexOf(other.topic));
}
