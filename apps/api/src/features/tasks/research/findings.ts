/**
 * Checking the facts of a research result (CR-189): each row's form, and
 * its words on its page. Every row that is wrong is named at once. On the
 * last try the wrong rows are left out and the others kept, so one bad quote
 * never costs the agent everything else it found.
 */
import {
  RESEARCH_DATE_AHEAD_DAYS,
  RESEARCH_FINDINGS_MAX,
  TASK_RESULT_TRIES_MAX,
} from "@ce/core/constants";
import {
  endOfDate,
  FINDING_CHECKED,
  FINDINGS,
  findingOf,
  findingRows,
  sentText,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import { MS_PER_DAY } from "@ce/core/time";
import { type TaskRow } from "../context.ts";
import type { Checked } from "../work/check.ts";
import type { Looked, PageLooker } from "../work/pages.ts";

const isResearch = ({ runId, contactId, aboutTypeId }: TaskRow): boolean =>
  runId !== null && contactId === null && aboutTypeId === null;

type Row = ReturnType<typeof findingRows>[number];

interface Read {
  readonly row: Row;
  readonly wrong: { readonly notOnPage: boolean; readonly expected: string } | null;
}

/** The row with whether its words are on its page, or what is wrong with it. */
async function readRow(pages: PageLooker, row: Row, now: number): Promise<Read> {
  const finding = findingOf(row);
  if (typeof finding === "string") return { row, wrong: { notOnPage: false, expected: finding } };
  const { date, page, quote } = finding;
  const end = date === null ? null : endOfDate(date);
  if (end !== null && end > now + RESEARCH_DATE_AHEAD_DAYS * MS_PER_DAY)
    return {
      row,
      wrong: { notOnPage: false, expected: "date: the day a page gives, not so far in the future" },
    };
  if (page === null || quote === null) return { row, wrong: null };
  const found: Looked = await pages.quoteOnPage(page, quote);
  if (found === "no")
    return {
      row,
      wrong: { notOnPage: true, expected: "quote: words copied exactly from the page given" },
    };
  return { row: { ...row, [FINDING_CHECKED]: found }, wrong: null };
}

function problemOf(rows: readonly Read[]): TaskFieldProblem | null {
  const bad = rows.flatMap(({ row, wrong }, at) => (wrong === null ? [] : [{ row, wrong, at }]));
  const [first] = bad;
  if (first === undefined) return null;
  return {
    name: FINDINGS.name,
    code: bad.every(({ wrong }) => wrong.notOnPage) ? "quote_not_on_page" : "wrong_form",
    sent: sentText(first.row),
    expected: `Correct or leave out these rows, then send all rows again. ${bad
      .map(({ wrong, at }) => `Row ${String(at + 1)}: ${wrong.expected}.`)
      .join(" ")}`,
  };
}

/** `checked` with its facts looked up; the same when the task is no research, or none were sent. */
export async function withFindingsRead(
  task: TaskRow,
  checked: Checked,
  pages: PageLooker,
  now: number,
): Promise<Checked> {
  const answer = checked.accepted[FINDINGS.name];
  if (!isResearch(task) || answer === undefined || answer.value === null) return checked;
  const others = Object.fromEntries(
    Object.entries(checked.accepted).filter(([name]) => name !== FINDINGS.name),
  );
  const refused = (problem: TaskFieldProblem): Checked => ({
    accepted: others,
    problems: [...checked.problems, problem],
  });
  const sent = findingRows(checked.accepted);
  if (sent.length > RESEARCH_FINDINGS_MAX)
    return refused({
      name: FINDINGS.name,
      code: "too_long",
      sent: `${String(sent.length)} rows`,
      expected: `At most ${String(RESEARCH_FINDINGS_MAX)} rows: keep the ones most useful for a first email`,
    });
  const rows = await Promise.all(sent.map((row) => readRow(pages, row, now)));
  const problem = problemOf(rows);
  const good = rows.filter(({ wrong }) => wrong === null).map(({ row }) => row);
  const last = task.tries + 1 >= TASK_RESULT_TRIES_MAX;
  if (problem !== null && (!last || good.length === 0)) return refused(problem);
  return { ...checked, accepted: { ...others, [FINDINGS.name]: { ...answer, value: good } } };
}
