/** What people did of what the workspace's goals ask for, such as "Agreed to partner" (CR-255). */
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ce/ui";
import type { Results } from "../queries.ts";
import { countOf } from "./format.ts";
import { rsw } from "./messages.ts";

export function WinTable({ wins }: { wins: Results["byWin"] }) {
  return (
    <Table className="ce-results__table">
      <TableCaption>{rsw("results.wins.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{rsw("results.column.win")}</TableHead>
          <TableHead>{rsw("results.column.goal")}</TableHead>
          <TableHead>{rsw("results.column.people")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {wins.map(({ goal, goalName, win, label, count, times }) => (
          <TableRow key={`${goal}.${win}`}>
            <TableCell className="ce-results__name">{label}</TableCell>
            <TableCell>{goalName}</TableCell>
            <TableCell>
              {times > count
                ? rsw("results.wins.times", { count: countOf(count), times: countOf(times) })
                : countOf(count)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
