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
} from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ShowArchived } from "../../components/archive-control.tsx";
import { t } from "../../messages/index.ts";
import { Problem } from "./components/problem.tsx";
import "./components/offers.css";
import { useOffers } from "./queries.ts";

export const Route = createFileRoute("/offers/")({
  component: OffersScreen,
});

const dateOf = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function OffersScreen() {
  const [archived, setArchived] = useState(false);
  const offers = useOffers(archived);
  let body;
  if (offers.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("offers.loading")} />;
  else if (offers.isError) body = <Problem error={offers.error} />;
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
                <Link to="/offers/$id" params={{ id: offer.id }}>
                  {offer.name}
                </Link>
              </TableCell>
              <TableCell>{t("offers.versionNumber", { version: offer.version })}</TableCell>
              <TableCell>
                {offer.usedForDrafts ? (
                  <StatusChip tone="positive">{t("offers.usedForDrafts")}</StatusChip>
                ) : (
                  <StatusChip quiet>{t("offers.notUsedForDrafts")}</StatusChip>
                )}
              </TableCell>
              <TableCell>{dateOf(offer.updatedAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <div className="ce-app-page">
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
      {body}
    </div>
  );
}
