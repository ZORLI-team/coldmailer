/**
 * `/sequences` (F-032 screens: Campaign sequence; T-040): the workspace's
 * sequences with their current version, and the way to write a new one.
 * Campaigns (T-053) will run them; until then contacts are enrolled by hand
 * from a sequence's screen.
 */
import {
  Button,
  EmptyState,
  Loading,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
} from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { Age } from "../../components/time-zone/age.tsx";
import { useHolds } from "../../lib/access.ts";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { useState } from "react";
import {
  ArchiveBar,
  NothingArchived,
  ShowArchived,
  useArchiveMany,
} from "../../components/archive-control.tsx";
import { PickAllHead, PickCell } from "../../components/bulk/pick.tsx";
import { useSelection } from "../../lib/selection.ts";
import { sqw } from "./components/messages.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { useSequencesStyles } from "../../styles/screens/sequences.ts";
import { useSequences } from "./queries.ts";

export const Route = createFileRoute("/sequences/")({
  component: SequencesScreen,
});

function SequencesScreen() {
  useSequencesStyles();
  const [archived, setArchived] = useState(false);
  const sequences = useSequences(archived);
  const { may } = useArchiveMany("sequence", archived);
  const selection = useSelection(sequences.data?.items ?? [], ({ id }) => id);
  let body;
  if (sequences.isPending) body = <Loading shape="list" label={sqw("sequences.loading")} />;
  else if (sequences.isLoadingError) body = <ApiProblem area="sequences" error={sequences.error} />;
  else if (sequences.data.items.length === 0)
    body = archived ? (
      <NothingArchived />
    ) : (
      <EmptyState title={sqw("sequences.emptyTitle")} text={sqw("sequences.emptyText")} />
    );
  else
    body = (
      <Table>
        <TableCaption>{sqw("sequences.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            {may ? <PickAllHead selection={selection} /> : null}
            <TableHead>{sqw("sequences.column.name")}</TableHead>
            <TableHead>{sqw("sequences.column.version")}</TableHead>
            <TableHead>{sqw("sequences.column.updated")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sequences.data.items.map((sequence) => (
            <TableRow key={sequence.id} aria-selected={selection.has(sequence) || undefined}>
              {may ? <PickCell selection={selection} row={sequence} name={sequence.name} /> : null}
              <TableCell>
                <TextLink asChild>
                  <Link to={APP_ROUTES.sequence} params={{ id: sequence.id }}>
                    {sequence.name}
                  </Link>
                </TextLink>
              </TableCell>
              <TableCell>{sqw("sequences.versionNumber", { version: sequence.version })}</TableCell>
              <TableCell>
                <Age at={sequence.updatedAt} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <div className="ce-app-page">
      <PageHeader
        title={sqw("sequences.title")}
        text={sqw("sequences.text")}
        actions={
          useHolds(CAMPAIGNS_LAUNCH) === false ? undefined : (
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.newSequence}>{sqw("sequences.new")}</Link>
            </Button>
          )
        }
      />
      <ShowArchived archived={archived} onChange={setArchived} />
      {body}
      <ArchiveBar kind="sequence" archived={archived} selection={selection} />
    </div>
  );
}
