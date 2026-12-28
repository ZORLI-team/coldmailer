/**
 * The rejected companies table (CR-139): page after page as it
 * scrolls (CR-237); each row, or every ticked one, moves its company back for
 * its persona, for people who may fill the prospect list (campaigns.launch).
 */
import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
  toast,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { useSelection, type Selection } from "../../../../lib/selection.ts";
import {
  MOVED_BACK,
  useMoveBack,
  type RejectedCompany,
  type useRejectedPages,
} from "../queries.ts";
import { useApiClient } from "@ce/client";
import { bulkAction, BulkBar } from "../../../../components/bulk/bulk-bar.tsx";
import { PickAllHead, PickCell } from "../../../../components/bulk/pick.tsx";
import { NextPageButton } from "../../../../components/next-page-button.tsx";
import { rjw } from "./messages.ts";

const keyOf = (row: RejectedCompany) => `${row.companyId}~${row.personaId}`;
const nameOf = (row: RejectedCompany) => row.companyName ?? row.companyDomain ?? row.companyId;

function MoveBack({ row }: { row: RejectedCompany }) {
  const move = useMoveBack();
  const name = nameOf(row);
  return (
    <>
      <Button
        size="sm"
        busy={move.isPending}
        aria-label={rjw("rejected.moveBackLabel", { name })}
        onClick={() => {
          // The promise: the row leaves the table before a callback would run (CR-225).
          move
            .mutateAsync({
              path: { companyId: row.companyId },
              query: { personaId: row.personaId },
            })
            .then(
              () => toast(rjw("rejected.moved", { name })),
              () => undefined,
            );
        }}
      >
        {rjw("rejected.moveBack")}
      </Button>
      <ApiProblem area="companies" error={move.error} />
    </>
  );
}

function Rows(props: {
  items: readonly RejectedCompany[];
  /** Null for someone who may not move one back. */
  selection: Selection<RejectedCompany> | null;
}) {
  const { selection } = props;
  return (
    <>
      {props.items.map((row) => (
        <TableRow key={keyOf(row)} aria-selected={selection?.has(row) === true || undefined}>
          {selection === null ? null : (
            <PickCell selection={selection} row={row} name={nameOf(row)} />
          )}
          <TableCell>
            <TextLink asChild size="label">
              <Link to={APP_ROUTES.company} params={{ id: row.companyId }}>
                {nameOf(row)}
              </Link>
            </TextLink>
            {row.companyDomain === null || row.companyName === null ? null : (
              <span className="ce-companies__secondary ui-small">{row.companyDomain}</span>
            )}
          </TableCell>
          <TableCell>{row.personaName ?? rjw("rejected.privatePersona")}</TableCell>
          <TableCell>
            {row.score === null
              ? rjw("rejected.rule")
              : rjw("rejected.score", { score: row.score, threshold: row.threshold })}
          </TableCell>
          <TableCell>{row.reason}</TableCell>
          {selection === null ? null : (
            <TableCell>
              <MoveBack row={row} />
            </TableCell>
          )}
        </TableRow>
      ))}
    </>
  );
}

export function RejectedRows({ pages }: { pages: ReturnType<typeof useRejectedPages> }) {
  const client = useApiClient();
  const mayMove = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const selection = useSelection(pages.items, keyOf);
  return (
    <>
      <Table
        end={
          <NextPageButton pages={pages} area="companies">
            {rjw("rejected.more")}
          </NextPageButton>
        }
      >
        <TableCaption>{rjw("rejected.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            {mayMove ? <PickAllHead selection={selection} /> : null}
            <TableHead>{rjw("rejected.column.company")}</TableHead>
            <TableHead>{rjw("rejected.column.persona")}</TableHead>
            <TableHead>{rjw("rejected.column.score")}</TableHead>
            <TableHead>{rjw("rejected.column.reason")}</TableHead>
            {mayMove ? <TableHead>{rjw("rejected.column.action")}</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          <Rows items={pages.items} selection={mayMove ? selection : null} />
        </TableBody>
      </Table>
      <BulkBar
        selection={selection}
        nameOf={nameOf}
        area="companies"
        refresh={MOVED_BACK}
        pages={pages}
        actions={[
          bulkAction<RejectedCompany>({
            label: rjw("rejected.moveBack"),
            run: ({ companyId, personaId }) =>
              client.call("moveBackCompany", { path: { companyId }, query: { personaId } }),
            done: (count) => rjw("rejected.movedMany", { count }),
          }),
        ]}
      />
    </>
  );
}
