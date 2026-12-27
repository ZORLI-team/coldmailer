/**
 * `/personas` (F-034 screens: Persona builder; T-044): the personas the
 * member may see (their own and the shared ones, AC-F034-4), each with its
 * offer, its current version and who sees it, and the way to build one.
 */
import {
  Button,
  EmptyState,
  Loading,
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
import { APP_ROUTES } from "@ce/core/app-routes";
import { OFFERS_UPDATE } from "@ce/core/permissions";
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
import { pew } from "./components/messages.ts";
import { usePersonasStyles } from "../../styles/screens/personas.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { usePersonas, type PersonaSummary } from "./queries.ts";

export const Route = createFileRoute("/personas/")({
  component: PersonasScreen,
});

function offerOf(persona: PersonaSummary) {
  if (persona.offer === null) return pew("personas.noOffer");
  return (
    <TextLink asChild>
      <Link to={APP_ROUTES.offer} params={{ id: persona.offer.id }}>
        {persona.offer.name ?? pew("personas.offerGone")}
      </Link>
    </TextLink>
  );
}

function PersonasScreen() {
  usePersonasStyles();
  const [archived, setArchived] = useState(false);
  const mayAdd = useHolds(OFFERS_UPDATE) !== false;
  const personas = usePersonas(archived);
  const { may } = useArchiveMany("persona", archived);
  const selection = useSelection(personas.data?.items ?? [], ({ id }) => id);
  let body;
  if (personas.isPending) body = <Loading shape="list" label={pew("personas.loading")} />;
  else if (personas.isLoadingError) body = <ApiProblem area="personas" error={personas.error} />;
  else if (personas.data.items.length === 0)
    body = archived ? (
      <NothingArchived />
    ) : (
      <EmptyState title={pew("personas.emptyTitle")} text={pew("personas.emptyText")} />
    );
  else
    body = (
      <Table>
        <TableCaption>{pew("personas.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            {may ? <PickAllHead selection={selection} /> : null}
            <TableHead>{pew("personas.column.name")}</TableHead>
            <TableHead>{pew("personas.column.offer")}</TableHead>
            <TableHead>{pew("personas.column.version")}</TableHead>
            <TableHead>{pew("personas.column.sharing")}</TableHead>
            <TableHead>{pew("personas.column.updated")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {personas.data.items.map((persona) => (
            <TableRow key={persona.id} aria-selected={selection.has(persona) || undefined}>
              {may ? <PickCell selection={selection} row={persona} name={persona.name} /> : null}
              <TableCell>
                <TextLink asChild>
                  <Link to={APP_ROUTES.persona} params={{ id: persona.id }}>
                    {persona.name}
                  </Link>
                </TextLink>
              </TableCell>
              <TableCell>{offerOf(persona)}</TableCell>
              <TableCell>{pew("personas.versionNumber", { version: persona.version })}</TableCell>
              <TableCell>
                {persona.scope === "shared" ? (
                  <StatusChip tone="positive">{pew("personas.shared")}</StatusChip>
                ) : (
                  <StatusChip>{pew("personas.personal")}</StatusChip>
                )}
              </TableCell>
              <TableCell>
                <Age at={persona.updatedAt} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <div className="ce-app-page">
      <PageHeader
        title={pew("personas.title")}
        text={pew("personas.text")}
        actions={
          <>
            <Button asChild>
              <Link to={APP_ROUTES.offers}>{pew("personas.offers")}</Link>
            </Button>
            {mayAdd ? (
              <Button asChild variant="primary">
                <Link to={APP_ROUTES.newPersona}>{pew("personas.new")}</Link>
              </Button>
            ) : null}
          </>
        }
      />
      <ShowArchived archived={archived} onChange={setArchived} />
      {body}
      <ArchiveBar kind="persona" archived={archived} selection={selection} />
    </div>
  );
}
