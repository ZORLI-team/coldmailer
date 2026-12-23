/**
 * A table of results by one group (angle, subject line, step or mailbox):
 * sent, replies and positive replies, and bounces where asked (CR-163), each number opening the threads it counts
 * (AC-F043-3), with the positive rate, or for steps each step's share of
 * the replies (which step got the reply).
 */
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ce/ui";
import { rsw } from "./messages.ts";
import type { Dimension, Period, RateMeasure, ResultGroup } from "../queries.ts";
import { countOf, shareOf } from "./format.ts";
import { ThreadLink } from "./thread-link.tsx";

export interface RateTableProps {
  caption: string;
  nameHeader: string;
  dimension: Exclude<Dimension, "total" | "model">;
  groups: ResultGroup[];
  period: Period;
  /** How each group is named in the table. */
  nameOf?: (group: ResultGroup) => string;
  /** `steps`: each step's share of all replies instead of the positive rate. */
  kind?: "rates" | "steps";
  /** Adds how many people's emails bounced. */
  bounces?: boolean;
}

const MEASURES: readonly RateMeasure[] = ["sent", "replied", "positive"];

export function RateTable({
  caption,
  nameHeader,
  dimension,
  groups,
  period,
  nameOf = (group) => group.label,
  kind = "rates",
  bounces = false,
}: RateTableProps) {
  const measures = bounces ? [...MEASURES, "bounced" as const] : MEASURES;
  const replies = groups.reduce((sum, group) => sum + group.replied, 0);
  return (
    <Table className="ce-results__table">
      <TableCaption>{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{nameHeader}</TableHead>
          <TableHead>{rsw("results.column.sent")}</TableHead>
          <TableHead>{rsw("results.column.replied")}</TableHead>
          <TableHead>{rsw("results.column.positive")}</TableHead>
          {bounces ? <TableHead>{rsw("results.column.bounced")}</TableHead> : null}
          <TableHead>
            {kind === "steps"
              ? rsw("results.column.replyShare")
              : rsw("results.column.positiveRate")}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((group) => {
          const name = nameOf(group);
          const target = { dimension, key: group.key, label: name };
          return (
            <TableRow key={group.key}>
              <TableCell className="ce-results__name">{name}</TableCell>
              {measures.map((measure) => (
                <TableCell key={measure}>
                  <ThreadLink
                    period={period}
                    target={target}
                    measure={measure}
                    label={rsw(`results.open.${measure}`, { name, count: countOf(group[measure]) })}
                  >
                    {countOf(group[measure])}
                  </ThreadLink>
                </TableCell>
              ))}
              <TableCell className="ce-results__rate">
                {kind === "steps"
                  ? shareOf(group.replied, replies)
                  : shareOf(group.positive, group.contacted)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
