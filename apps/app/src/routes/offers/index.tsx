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
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import "./components/offers.css";
import { useOffers } from "./queries.ts";
import { formatDate } from "../../lib/format.ts";

export const Route = createFileRoute("/offers/")({
  component: OffersScreen,
});

function OffersScreen() {
  const [archived, setArchived] = useState(false);
  const offers = useOffers(archived);
  let body;
  if (offers.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("offers.loading")} />;
  else if (offers.isError) body = <ApiProblem area="offers" error={offers.error} />;
  else if (offers.data.items.length === 0)
    body = <EmptyState title={t("offers.emptyTitle")} text={t("offers.emptyText")} />;
  else
    body = (
      <Table>
        <TableCaption>{t("offers.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("offers.column.name")}</TableHead>
            <TableHead>{t("offers.column.version")}</TableHead>
            <TableHead>{t("offers.column.drafts")}</TableHead>
            <TableHead>{t("offers.column.updated")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {offers.data.items.map((offer) => (
            <TableRow key={offer.id}>
              <TableCell>
                <TextLink asChild>
                  <Link to="/offers/$id" params={{ id: offer.id }}>
                    {offer.name}
                  </Link>
                </TextLink>
              </TableCell>
              <TableCell>{t("offers.versionNumber", { version: offer.version })}</TableCell>
              <TableCell>
                {offer.usedForDrafts ? (
                  <StatusChip tone="positive">{t("offers.usedForDrafts")}</StatusChip>
                ) : (
                  <StatusChip quiet>{t("offers.notUsedForDrafts")}</StatusChip>
                )}
              </TableCell>
              <TableCell>{formatDate(offer.updatedAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <div className="ce-app-page">
<<<<<<< HEAD
      <div className="ce-offer__head">
        <div className="ce-offer__title">
          <h1 className="ui-display">{t("offers.title")}</h1>
          <p className="ui-body">{t("offers.text")}</p>
        </div>
        <Button asChild variant="primary">
          <Link to="/offers/new">{t("offers.new")}</Link>
        </Button>
      </div>
      <ShowArchived archived={archived} onChange={setArchived} />
=======
      <PageHeader
        title={t("offers.title")}
        text={t("offers.text")}
        actions={
          <Button asChild variant="primary">
            <Link to="/offers/new">{t("offers.new")}</Link>
          </Button>
        }
      />
>>>>>>> origin/claude/cool-allen-j9wuhm
      {body}
    </div>
  );
}
