/**
 * What an agent brought back (CR-185): each field with its answer and,
 * where the form asks for one, the page it is from and the words quoted
 * from it. What nobody could check is said, never passed over.
 */
import {
  Evidence,
  StatusChip,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
} from "@ce/ui";
import type { TaskAnswer, TaskDetail, TaskField } from "../queries.ts";
import { tkw } from "./messages.ts";

/** Only a page address opens; anything else an agent wrote stays text. */
function Page({ href, children }: { href: string; children: string }) {
  if (!href.startsWith("https://")) return children;
  return (
    <TextLink href={href} external externalHint={tkw("newTab")}>
      {children}
    </TextLink>
  );
}

function siteOf(address: string): string {
  return URL.canParse(address) ? new URL(address).hostname.replace(/^www\./, "") : address;
}

type Rows = readonly Readonly<Record<string, string | number | null>>[];

function Rows({ columns, rows }: { columns: readonly string[]; rows: Rows }) {
  return (
    <div className="ce-task__table">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column}>{column}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, at) => (
            <TableRow key={at}>
              {columns.map((column) => (
                <TableCell key={column}>{row[column]}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Value({ field, value }: { field: TaskField; value: TaskAnswer["value"] }) {
  if (value === null) return <p className="ce-task__quiet">{tkw("answer.notFound")}</p>;
  if (typeof value === "boolean") return <p>{tkw(value ? "answer.yes" : "answer.no")}</p>;
  if (!Array.isArray(value))
    return (
      <p className="ce-task__value">
        {field.kind === "link" ? <Page href={String(value)}>{String(value)}</Page> : String(value)}
      </p>
    );
  if (field.kind === "table") return <Rows columns={field.options ?? []} rows={value as Rows} />;
  return (
    <ul className="ce-task__items">
      {(value as readonly string[]).map((item, at) => (
        <li key={at}>{item}</li>
      ))}
    </ul>
  );
}

function Source({ answer, number }: { answer: TaskAnswer; number: number }) {
  const { sourceUrl, quote, checked } = answer;
  const unchecked =
    checked === false ? <p className="ce-task__unchecked">{tkw("answer.unchecked")}</p> : null;
  if (sourceUrl === null)
    return checked === true ? (
      <StatusChip tone="positive">{tkw("answer.linkChecked")}</StatusChip>
    ) : (
      unchecked
    );
  const source = <Page href={sourceUrl}>{tkw("source", { site: siteOf(sourceUrl) })}</Page>;
  return (
    <>
      {quote === null ? (
        <p className="ui-small">{source}</p>
      ) : (
        <Evidence
          number={number}
          quote={quote}
          source={source}
          checkLabel={checked === true ? tkw("answer.checked") : undefined}
        />
      )}
      {unchecked}
    </>
  );
}

export function TaskResult({ task }: { task: TaskDetail }) {
  if (Object.keys(task.answers).length === 0)
    return <p className="ce-task__quiet">{tkw("noResult")}</p>;
  return (
    <dl className="ce-task__answers">
      {task.fields.map((field, at) => {
        const answer = task.answers[field.name];
        return (
          <div key={field.name} className="ce-task__answer">
            <dt>{field.label}</dt>
            <dd>
              {answer === undefined ? (
                <p className="ce-task__quiet">{tkw("answer.missing")}</p>
              ) : (
                <>
                  <Value field={field} value={answer.value} />
                  <Source answer={answer} number={at + 1} />
                </>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
