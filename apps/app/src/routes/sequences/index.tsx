/**
 * `/sequences` (F-032 screens: Campaign sequence; T-040): the workspace's
 * sequences with their current version, and the way to write a new one.
 * Campaigns (T-053) will run them; until then contacts are enrolled by hand
 * from a sequence's screen.
 */
import {
  Button,
  EmptyState,
  Skeleton,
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
<<<<<<< HEAD
import { useState } from "react";
import { ShowArchived } from "../../components/archive-control.tsx";
=======
import { PageHeader } from "../../components/layout/page-header.tsx";
>>>>>>> origin/claude/cool-allen-j9wuhm
import { t } from "../../messages/index.ts";
import { dateOf } from "./components/labels.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import "./components/sequences.css";
import { useSequences } from "./queries.ts";

export const Route = createFileRoute("/sequences/")({
  component: SequencesScreen,
});

function SequencesScreen() {
  const [archived, setArchived] = useState(false);
  const sequences = useSequences(archived);
  let body;
  if (sequences.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("sequences.loading")} />;
  else if (sequences.isError) body = <ApiProblem area="sequences" error={sequences.error} />;
  else if (sequences.data.items.length === 0)
    body = <EmptyState title={t("sequences.emptyTitle")} text={t("sequences.emptyText")} />;
  else
    body = (
      <Table>
        <TableCaption>{t("sequences.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("sequences.column.name")}</TableHead>
            <TableHead>{t("sequences.column.version")}</TableHead>
            <TableHead>{t("sequences.column.updated")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sequences.data.items.map((sequence) => (
            <TableRow key={sequence.id}>
              <TableCell>
                <TextLink asChild>
                  <Link to="/sequences/$id" params={{ id: sequence.id }}>
                    {sequence.name}
                  </Link>
                </TextLink>
              </TableCell>
              <TableCell>{t("sequences.versionNumber", { version: sequence.version })}</TableCell>
              <TableCell>{dateOf(sequence.updatedAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <div className="ce-app-page">
<<<<<<< HEAD
      <div className="ce-sequence__head">
        <div className="ce-sequence__title">
          <h1 className="ui-display">{t("sequences.title")}</h1>
          <p className="ui-body">{t("sequences.text")}</p>
        </div>
        <Button asChild variant="primary">
          <Link to="/sequences/new">{t("sequences.new")}</Link>
        </Button>
      </div>
      <ShowArchived archived={archived} onChange={setArchived} />
=======
      <PageHeader
        title={t("sequences.title")}
        text={t("sequences.text")}
        actions={
          <Button asChild variant="primary">
            <Link to="/sequences/new">{t("sequences.new")}</Link>
          </Button>
        }
      />
>>>>>>> origin/claude/cool-allen-j9wuhm
      {body}
    </div>
  );
}
