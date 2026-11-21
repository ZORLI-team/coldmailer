/**
 * A table of results by one group (angle, step or mailbox): sent, replies
 * and positive replies, each number opening the threads it counts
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
import { t } from "../../../messages/index.ts";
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
}: RateTableProps) {
  const replies = groups.reduce((sum, group) => sum + group.replied, 0);
  return (
    <Table className="ce-results__table">
      <TableCaption>{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{nameHeader}</TableHead>
          <TableHead>{t("results.column.sent")}</TableHead>
          <TableHead>{t("results.column.replied")}</TableHead>
          <TableHead>{t("results.column.positive")}</TableHead>
          <TableHead>
            {kind === "steps" ? t("results.column.replyShare") : t("results.column.positiveRate")}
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
              {MEASURES.map((measure) => (
                <TableCell key={measure}>
                  <ThreadLink
                    period={period}
                    target={target}
                    measure={measure}
                    label={t(`results.open.${measure}`, { name, count: countOf(group[measure]) })}
                  >
                    {countOf(group[measure])}
                  </ThreadLink>
                </TableCell>
              ))}
              <TableCell className="ce-results__rate">
                {kind === "steps"
                  ? shareOf(group.replied, replies)
                  : shareOf(group.positive, group.sent)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
