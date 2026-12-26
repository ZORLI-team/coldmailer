/**
 * The rejected companies table (CR-139): the first page, then each page the
 * person asked for with "Show more"; each row moves its company back for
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
import { useEffect, useState } from "react";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { useMoveBack, useRejectedPage, type RejectedCompany } from "../queries.ts";
import { rjw } from "./messages.ts";

interface Page {
  readonly items: readonly RejectedCompany[];
  readonly nextCursor: string | null;
}

const keyOf = (row: RejectedCompany) => `${row.companyId}~${row.personaId}`;
const nameOf = (row: RejectedCompany) => row.companyName ?? row.companyDomain ?? row.companyId;

type OnMoved = (row: RejectedCompany) => void;

function MoveBack({ row, onMoved }: { row: RejectedCompany; onMoved: OnMoved }) {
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
              () => {
                onMoved(row);
                toast(rjw("rejected.moved", { name }));
              },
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

function Rows(props: { items: readonly RejectedCompany[]; mayMove: boolean; onMoved: OnMoved }) {
  return (
    <>
      {props.items.map((row) => (
        <TableRow key={keyOf(row)}>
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
          {props.mayMove ? (
            <TableCell>
              <MoveBack row={row} onMoved={props.onMoved} />
            </TableCell>
          ) : null}
        </TableRow>
      ))}
    </>
  );
}

function useLaterPages() {
  const [cursor, setCursor] = useState<string | null>(null);
  const [pages, setPages] = useState<readonly (Page & { cursor: string })[]>([]);
  const next = useRejectedPage(cursor, cursor !== null);
  useEffect(() => {
    if (cursor === null || next.data === undefined) return;
    const { data } = next;
    setPages((loaded) =>
      loaded.some((page) => page.cursor === cursor) ? loaded : [...loaded, { ...data, cursor }],
    );
  }, [cursor, next.data]);
  /** The later pages are kept here, so a row moved back is taken out here. */
  const drop = (moved: RejectedCompany) => {
    setPages((loaded) =>
      loaded.map((page) => ({
        ...page,
        items: page.items.filter((row) => keyOf(row) !== keyOf(moved)),
      })),
    );
  };
  return { pages, loading: next.isFetching, error: next.error, load: setCursor, drop };
}

export function RejectedRows({ first }: { first: Page }) {
  const later = useLaterPages();
  const mayMove = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const next =
    later.pages.at(-1)?.nextCursor ?? (later.pages.length === 0 ? first.nextCursor : null);
  return (
    <>
      <Table>
        <TableCaption>{rjw("rejected.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{rjw("rejected.column.company")}</TableHead>
            <TableHead>{rjw("rejected.column.persona")}</TableHead>
            <TableHead>{rjw("rejected.column.score")}</TableHead>
            <TableHead>{rjw("rejected.column.reason")}</TableHead>
            {mayMove ? <TableHead>{rjw("rejected.column.action")}</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          <Rows items={first.items} mayMove={mayMove} onMoved={later.drop} />
          {later.pages.map((page) => (
            <Rows key={page.cursor} items={page.items} mayMove={mayMove} onMoved={later.drop} />
          ))}
        </TableBody>
      </Table>
      <ApiProblem area="companies" error={later.error} />
      {next === null ? null : (
        <div className="ce-companies__more">
          <Button
            busy={later.loading}
            onClick={() => {
              later.load(next);
            }}
          >
            {rjw("rejected.more")}
          </Button>
        </div>
      )}
    </>
  );
}
