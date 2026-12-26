/**
 * `/offers` (F-033 screens: Offer editor; T-043): what the workspace sells,
 * each offer with its current version and whether reply drafts use it, and
 * the way to describe a new one. Until personas have their screen (T-044),
 * Personas in the navigation opens this list (Onboarding: describe the
 * offer before building a persona).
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
import { Age } from "../../components/time-zone/age.tsx";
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
import { ofw } from "./components/messages.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { useOffersStyles } from "../../styles/screens/offers.ts";
import { useOffers } from "./queries.ts";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../lib/access.ts";

export const Route = createFileRoute("/offers/")({
  component: OffersScreen,
});

function OffersScreen() {
  useOffersStyles();
  const [archived, setArchived] = useState(false);
  const offers = useOffers(archived);
  const { may } = useArchiveMany("offer", archived);
  const selection = useSelection(offers.data?.items ?? [], ({ id }) => id);
  let body;
  if (offers.isPending) body = <Loading shape="list" label={ofw("offers.loading")} />;
  else if (offers.isLoadingError) body = <ApiProblem area="offers" error={offers.error} />;
  else if (offers.data.items.length === 0)
    body = archived ? (
      <NothingArchived />
    ) : (
      <EmptyState title={ofw("offers.emptyTitle")} text={ofw("offers.emptyText")} />
    );
  else
    body = (
      <Table>
        <TableCaption>{ofw("offers.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            {may ? <PickAllHead selection={selection} /> : null}
            <TableHead>{ofw("offers.column.name")}</TableHead>
            <TableHead>{ofw("offers.column.version")}</TableHead>
            <TableHead>{ofw("offers.column.drafts")}</TableHead>
            <TableHead>{ofw("offers.column.updated")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {offers.data.items.map((offer) => (
            <TableRow key={offer.id} aria-selected={selection.has(offer) || undefined}>
              {may ? <PickCell selection={selection} row={offer} name={offer.name} /> : null}
              <TableCell>
                <TextLink asChild>
                  <Link to={APP_ROUTES.offer} params={{ id: offer.id }}>
                    {offer.name}
                  </Link>
                </TextLink>
              </TableCell>
              <TableCell>{ofw("offers.versionNumber", { version: offer.version })}</TableCell>
              <TableCell>
                {offer.usedForDrafts ? (
                  <StatusChip tone="positive">{ofw("offers.usedForDrafts")}</StatusChip>
                ) : (
                  <StatusChip quiet>{ofw("offers.notUsedForDrafts")}</StatusChip>
                )}
              </TableCell>
              <TableCell>
                <Age at={offer.updatedAt} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <div className="ce-app-page">
      <PageHeader
        title={ofw("offers.title")}
        text={ofw("offers.text")}
        actions={
          useHolds(OFFERS_UPDATE) === false ? undefined : (
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.newOffer}>{ofw("offers.new")}</Link>
            </Button>
          )
        }
      />
      <ShowArchived archived={archived} onChange={setArchived} />
      {body}
      <ArchiveBar kind="offer" archived={archived} selection={selection} />
    </div>
  );
}
