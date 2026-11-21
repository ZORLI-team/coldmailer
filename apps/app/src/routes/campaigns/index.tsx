/**
 * `/campaigns` (F-042; T-053): the workspace's campaigns, each with its
 * state, the offer and persona version it targets and its sequence, the way
 * to start a new one, and the do-not-contact list.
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
import { t } from "../../messages/index.ts";
import { dateOf } from "../sequences/components/labels.ts";
import "../sequences/components/sequences.css";
import "./components/campaigns.css";
import { STATUS, targetLine } from "./components/labels.ts";
import { Problem } from "./components/problem.tsx";
import { useCampaigns } from "./queries.ts";

export const Route = createFileRoute("/campaigns/")({
  component: CampaignsScreen,
});

function CampaignsScreen() {
  const campaigns = useCampaigns();
  let body;
  if (campaigns.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("campaigns.loading")} />;
  else if (campaigns.isError) body = <Problem error={campaigns.error} />;
  else if (campaigns.data.items.length === 0)
    body = <EmptyState title={t("campaigns.emptyTitle")} text={t("campaigns.emptyText")} />;
  else
    body = (
      <Table className="ce-campaign__table">
        <TableCaption>{t("campaigns.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("campaigns.column.name")}</TableHead>
            <TableHead>{t("campaigns.column.status")}</TableHead>
            <TableHead>{t("campaigns.column.target")}</TableHead>
            <TableHead>{t("campaigns.column.sequence")}</TableHead>
            <TableHead>{t("campaigns.column.launched")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {campaigns.data.items.map((campaign) => (
            <TableRow key={campaign.id}>
              <TableCell>
                <Link to="/campaigns/$id" params={{ id: campaign.id }}>
                  {campaign.name}
                </Link>
              </TableCell>
              <TableCell>
                <StatusChip tone={STATUS[campaign.status].tone}>
                  {t(STATUS[campaign.status].label)}
                </StatusChip>
              </TableCell>
              <TableCell>{targetLine(campaign)}</TableCell>
              <TableCell>{campaign.sequence.name ?? t("campaigns.unnamed")}</TableCell>
              <TableCell>
                {campaign.launchedAt === null
                  ? t("campaigns.notLaunched")
                  : dateOf(campaign.launchedAt)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <div className="ce-app-page">
      <div className="ce-sequence__head">
        <div className="ce-sequence__title">
          <h1 className="ui-display">{t("campaigns.title")}</h1>
          <p className="ui-body">{t("campaigns.text")}</p>
        </div>
        <Button asChild variant="primary">
          <Link to="/campaigns/new">{t("campaigns.new")}</Link>
        </Button>
      </div>
      {body}
      <ul className="ce-sequence__list ui-small">
        <li>
          <Link to="/campaigns/do-not-contact">{t("campaigns.dnc.link")}</Link>
        </li>
        <li>
          <Link to="/sequences">{t("campaigns.sequencesLink")}</Link>
        </li>
      </ul>
    </div>
  );
}
