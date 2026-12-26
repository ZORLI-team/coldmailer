/**
 * The campaigns list in the redesign's three shapes (T-094, CR-114; boards
 * Campaigns and MobileCampaigns): on a phone stacked rows (the name, its
 * status chip, what it targets, and one action for a draft: continue
 * setting it up); on a tablet the key columns (campaign with what it
 * targets, status, launched, action); on a desktop every column. A row's
 * action is always on screen, never on hover. Launching stays on the
 * campaign's own screen, a person's click.
 */
import { RESULTS_PERIOD_DAYS_DEFAULT } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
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
import { Pick, PickAllHead, PickCell } from "../../../components/bulk/pick.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useSelection, type Selection } from "../../../lib/selection.ts";
import type { Viewport } from "../../../components/layout/viewport.ts";
import { formatCount } from "../../../lib/format.ts";
import { dateOf } from "../../sequences/components/labels.ts";
import type { CampaignSummary } from "../queries.ts";
import { CampaignBar } from "./campaign-bar.tsx";
import { STATUS, targetLine } from "./labels.ts";
import { lw } from "./messages.ts";
import "../../../styles/screens/campaigns.css";

/** The ticked campaigns; null for someone who may not change them. */
type CampaignSelection = Selection<CampaignSummary> | null;

function nameId(campaign: CampaignSummary): string {
  return `campaign-name-${campaign.id}`;
}

function Status({ campaign }: { campaign: CampaignSummary }) {
  const status = STATUS[campaign.status];
  return <StatusChip tone={status.tone}>{lw(status.label)}</StatusChip>;
}

function NameLink({ campaign }: { campaign: CampaignSummary }) {
  return (
    <TextLink asChild>
      <Link id={nameId(campaign)} to={APP_ROUTES.campaign} params={{ id: campaign.id }}>
        {campaign.name}
      </Link>
    </TextLink>
  );
}

/** What each campaign sent and got back, by its id; empty until known (CR-150). */
export type CampaignNumbers = ReadonlyMap<string, { sent: number; replied: number }>;

/** "273 sent, 22 replies in 30 days"; nothing before the launch or while unknown. */
function numbersLine(campaign: CampaignSummary, numbers: CampaignNumbers | null): string | null {
  if (campaign.launchedAt === null || numbers === null) return null;
  const { sent, replied } = numbers.get(campaign.id) ?? { sent: 0, replied: 0 };
  return lw("list.numbers", { sent, replies: replied, days: RESULTS_PERIOD_DAYS_DEFAULT });
}

function Count({
  campaign,
  numbers,
  of,
}: {
  campaign: CampaignSummary;
  numbers: CampaignNumbers | null;
  of: "sent" | "replied";
}) {
  if (campaign.launchedAt === null || numbers === null) return null;
  return formatCount(numbers.get(campaign.id)?.[of] ?? 0);
}

function launched(campaign: CampaignSummary): string {
  return campaign.launchedAt === null ? lw("campaigns.notLaunched") : dateOf(campaign.launchedAt);
}

/** The row's one action: continue a draft in the wizard, or open the campaign. */
function RowAction({ campaign }: { campaign: CampaignSummary }) {
  if (campaign.status === "draft")
    return (
      <Button asChild size="sm">
        <Link
          to={APP_ROUTES.newCampaign}
          search={{ draft: campaign.id }}
          aria-describedby={nameId(campaign)}
        >
          {lw("campaigns.continueSetup")}
        </Link>
      </Button>
    );
  return (
    <Button asChild size="sm" variant="quiet">
      <Link
        to={APP_ROUTES.campaign}
        params={{ id: campaign.id }}
        aria-describedby={nameId(campaign)}
      >
        {lw("list.open")}
      </Link>
    </Button>
  );
}

function CampaignCards({
  campaigns,
  numbers,
  selection,
}: {
  campaigns: readonly CampaignSummary[];
  numbers: CampaignNumbers | null;
  selection: CampaignSelection;
}) {
  return (
    <ul className="ce-campaign-cards" aria-label={lw("list.cards")}>
      {campaigns.map((campaign) => (
        <li key={campaign.id} className="ce-campaign-card">
          <div className="ce-campaign-card__head">
            {selection === null ? null : (
              <Pick selection={selection} row={campaign} name={campaign.name} />
            )}
            <strong className="ce-campaign-card__name">
              <NameLink campaign={campaign} />
            </strong>
            <Status campaign={campaign} />
          </div>
          <span className="ui-small ce-campaign-card__sub">
            {targetLine(campaign)} · {campaign.sequence.name ?? lw("campaigns.unnamed")}
          </span>
          <span className="ui-small ce-campaign-card__sub">
            {campaign.launchedAt === null
              ? lw("list.notLaunched")
              : lw("list.launched", { date: dateOf(campaign.launchedAt) })}
          </span>
          {numbersLine(campaign, numbers) === null ? null : (
            <span className="ui-small">{numbersLine(campaign, numbers)}</span>
          )}
          {campaign.status === "draft" ? (
            <Button asChild className="ce-campaign-card__action">
              <Link
                to={APP_ROUTES.newCampaign}
                search={{ draft: campaign.id }}
                aria-describedby={nameId(campaign)}
              >
                {lw("campaigns.continueSetup")}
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
  numbers,
  every,
  selection,
}: {
  selection: CampaignSelection;
  campaigns: readonly CampaignSummary[];
  numbers: CampaignNumbers | null;
  /** Every column (a desktop), or the key ones (a tablet). */
  every: boolean;
}) {
  return (
    <Table className="ce-campaign__table">
      <TableCaption>{lw("campaigns.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          {selection === null ? null : <PickAllHead selection={selection} />}
          <TableHead>{lw("campaigns.column.name")}</TableHead>
          <TableHead>{lw("campaigns.column.status")}</TableHead>
          {every ? <TableHead>{lw("campaigns.column.target")}</TableHead> : null}
          {every ? <TableHead>{lw("campaigns.column.sequence")}</TableHead> : null}
          <TableHead>
            {lw("campaigns.column.sent", { days: RESULTS_PERIOD_DAYS_DEFAULT })}
          </TableHead>
          <TableHead>
            {lw("campaigns.column.replies", { days: RESULTS_PERIOD_DAYS_DEFAULT })}
          </TableHead>
          <TableHead>{lw("campaigns.column.launched")}</TableHead>
          <TableHead>
            <span className="sr-only">{lw("list.action")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {campaigns.map((campaign) => (
          <TableRow
            key={campaign.id}
            aria-selected={selection?.has(campaign) === true || undefined}
          >
            {selection === null ? null : (
              <PickCell selection={selection} row={campaign} name={campaign.name} />
            )}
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
              <TableCell>{campaign.sequence.name ?? lw("campaigns.unnamed")}</TableCell>
            ) : null}
            <TableCell>
              <Count campaign={campaign} numbers={numbers} of="sent" />
            </TableCell>
            <TableCell>
              <Count campaign={campaign} numbers={numbers} of="replied" />
            </TableCell>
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
  numbers,
  viewport,
}: {
  campaigns: readonly CampaignSummary[];
  numbers: CampaignNumbers | null;
  viewport: Viewport;
}) {
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const picks = useSelection(
    campaigns,
    ({ id }) => id,
    ({ status }) => status !== "archived",
  );
  const props = { campaigns, numbers, selection: may ? picks : null };
  return (
    <>
      {viewport === "phone" ? (
        <CampaignCards {...props} />
      ) : (
        <CampaignTable {...props} every={viewport === "desktop"} />
      )}
      <CampaignBar selection={picks} />
    </>
  );
}
