/**
 * The campaigns list in the redesign's three shapes (T-094, CR-114; boards
 * Campaigns and MobileCampaigns): on a phone stacked rows (the name, its
 * status chip, what it targets, and one action for a draft: continue
 * setting it up); on a tablet the key columns (campaign with what it
 * targets, status, launched, action); on a desktop every column. A row's
 * action is always on screen, never on hover. Launching stays on the
 * campaign's own screen, a person's click.
 */
import {
  Button,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
  TextLink,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import type { Viewport } from "../../../components/layout/viewport.ts";
import { t } from "../../../messages/index.ts";
import { dateOf } from "../../sequences/components/labels.ts";
import type { CampaignSummary } from "../queries.ts";
import { STATUS, targetLine } from "./labels.ts";
import { lw } from "./messages.ts";
import "./campaigns.css";

function nameId(campaign: CampaignSummary): string {
  return `campaign-name-${campaign.id}`;
}

function Status({ campaign }: { campaign: CampaignSummary }) {
  const status = STATUS[campaign.status];
  return <StatusChip tone={status.tone}>{t(status.label)}</StatusChip>;
}

function NameLink({ campaign }: { campaign: CampaignSummary }) {
  return (
    <TextLink asChild>
      <Link id={nameId(campaign)} to="/campaigns/$id" params={{ id: campaign.id }}>
        {campaign.name}
      </Link>
    </TextLink>
  );
}

function launched(campaign: CampaignSummary): string {
  return campaign.launchedAt === null ? t("campaigns.notLaunched") : dateOf(campaign.launchedAt);
}

/** The row's one action: continue a draft in the wizard, or open the campaign. */
function RowAction({ campaign }: { campaign: CampaignSummary }) {
  if (campaign.status === "draft")
    return (
      <Button asChild size="sm">
        <Link
          to="/campaigns/new"
          search={{ draft: campaign.id }}
          aria-describedby={nameId(campaign)}
        >
          {t("campaigns.continueSetup")}
        </Link>
      </Button>
    );
  return (
    <Button asChild size="sm" variant="quiet">
      <Link to="/campaigns/$id" params={{ id: campaign.id }} aria-describedby={nameId(campaign)}>
        {lw("list.open")}
      </Link>
    </Button>
  );
}

function CampaignCards({ campaigns }: { campaigns: readonly CampaignSummary[] }) {
  return (
    <ul className="ce-campaign-cards" aria-label={lw("list.cards")}>
      {campaigns.map((campaign) => (
        <li key={campaign.id} className="ce-campaign-card">
          <div className="ce-campaign-card__head">
            <strong className="ce-campaign-card__name">
              <NameLink campaign={campaign} />
            </strong>
            <Status campaign={campaign} />
          </div>
          <span className="ui-small ce-campaign-card__sub">
            {targetLine(campaign)} · {campaign.sequence.name ?? t("campaigns.unnamed")}
          </span>
          <span className="ui-small ce-campaign-card__sub">
            {campaign.launchedAt === null
              ? lw("list.notLaunched")
              : lw("list.launched", { date: dateOf(campaign.launchedAt) })}
          </span>
          {campaign.status === "draft" ? (
            <Button asChild className="ce-campaign-card__action">
              <Link
                to="/campaigns/new"
                search={{ draft: campaign.id }}
                aria-describedby={nameId(campaign)}
              >
                {t("campaigns.continueSetup")}
              </Link>
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function CampaignTable({
  campaigns,
  every,
}: {
  campaigns: readonly CampaignSummary[];
  /** Every column (a desktop), or the key ones (a tablet). */
  every: boolean;
}) {
  return (
    <Table className="ce-campaign__table">
      <TableCaption>{t("campaigns.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("campaigns.column.name")}</TableHead>
          <TableHead>{t("campaigns.column.status")}</TableHead>
          {every ? <TableHead>{t("campaigns.column.target")}</TableHead> : null}
          {every ? <TableHead>{t("campaigns.column.sequence")}</TableHead> : null}
          <TableHead>{t("campaigns.column.launched")}</TableHead>
          <TableHead>
            <span className="sr-only">{lw("list.action")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {campaigns.map((campaign) => (
          <TableRow key={campaign.id}>
            <TableCell>
              {every ? (
                <NameLink campaign={campaign} />
              ) : (
                <TableStack
                  primary={<NameLink campaign={campaign} />}
                  secondary={targetLine(campaign)}
                />
              )}
            </TableCell>
            <TableCell>
              <Status campaign={campaign} />
            </TableCell>
            {every ? <TableCell>{targetLine(campaign)}</TableCell> : null}
            {every ? (
              <TableCell>{campaign.sequence.name ?? t("campaigns.unnamed")}</TableCell>
            ) : null}
            <TableCell>{launched(campaign)}</TableCell>
            <TableCell className="ce-campaign__action">
              <RowAction campaign={campaign} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function CampaignList({
  campaigns,
  viewport,
}: {
  campaigns: readonly CampaignSummary[];
  viewport: Viewport;
}) {
  if (viewport === "phone") return <CampaignCards campaigns={campaigns} />;
  return <CampaignTable campaigns={campaigns} every={viewport === "desktop"} />;
}
