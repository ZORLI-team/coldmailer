/**
 * `/personas` (F-034 screens: Persona builder; T-044): the personas the
 * member may see (their own and the shared ones, AC-F034-4), each with its
 * offer, its current version and who sees it, and the way to build one.
 */
import {
  Button,
  EmptyState,
  Skeleton,
  StatusChip,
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
import "./components/personas.css";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { usePersonas, type PersonaSummary } from "./queries.ts";
import { formatDate } from "../../lib/format.ts";

export const Route = createFileRoute("/personas/")({
  component: PersonasScreen,
});

function offerOf(persona: PersonaSummary) {
  if (persona.offer === null) return t("personas.noOffer");
  return (
    <TextLink asChild>
      <Link to="/offers/$id" params={{ id: persona.offer.id }}>
        {persona.offer.name ?? t("personas.offerGone")}
      </Link>
    </TextLink>
  );
}

function PersonasScreen() {
  const [archived, setArchived] = useState(false);
  const personas = usePersonas(archived);
  let body;
  if (personas.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("personas.loading")} />;
  else if (personas.isError) body = <ApiProblem area="personas" error={personas.error} />;
  else if (personas.data.items.length === 0)
    body = <EmptyState title={t("personas.emptyTitle")} text={t("personas.emptyText")} />;
  else
    body = (
      <Table>
        <TableCaption>{t("personas.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("personas.column.name")}</TableHead>
            <TableHead>{t("personas.column.offer")}</TableHead>
            <TableHead>{t("personas.column.version")}</TableHead>
            <TableHead>{t("personas.column.sharing")}</TableHead>
            <TableHead>{t("personas.column.updated")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {personas.data.items.map((persona) => (
            <TableRow key={persona.id}>
              <TableCell>
                <TextLink asChild>
                  <Link to="/personas/$id" params={{ id: persona.id }}>
                    {persona.name}
                  </Link>
                </TextLink>
              </TableCell>
              <TableCell>{offerOf(persona)}</TableCell>
              <TableCell>{t("personas.versionNumber", { version: persona.version })}</TableCell>
              <TableCell>
                {persona.scope === "shared" ? (
                  <StatusChip tone="positive">{t("personas.shared")}</StatusChip>
                ) : (
                  <StatusChip>{t("personas.personal")}</StatusChip>
                )}
              </TableCell>
              <TableCell>{formatDate(persona.updatedAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <div className="ce-app-page">
<<<<<<< HEAD
      <div className="ce-persona__head">
        <div className="ce-persona__title">
          <h1 className="ui-display">{t("personas.title")}</h1>
          <p className="ui-body">{t("personas.text")}</p>
        </div>
        <div className="ce-app-form__actions">
          <Button asChild>
            <Link to="/offers">{t("personas.offers")}</Link>
          </Button>
          <Button asChild variant="primary">
            <Link to="/personas/new">{t("personas.new")}</Link>
          </Button>
        </div>
      </div>
      <ShowArchived archived={archived} onChange={setArchived} />
=======
      <PageHeader
        title={t("personas.title")}
        text={t("personas.text")}
        actions={
          <>
            <Button asChild>
              <Link to="/offers">{t("personas.offers")}</Link>
            </Button>
            <Button asChild variant="primary">
              <Link to="/personas/new">{t("personas.new")}</Link>
            </Button>
          </>
        }
      />
>>>>>>> origin/claude/cool-allen-j9wuhm
      {body}
    </div>
  );
}
