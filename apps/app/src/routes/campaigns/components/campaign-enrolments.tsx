/**
 * A campaign's enrolments (its sequence's): each approved contact with its
 * state and why, the steps sent, the pool mailbox it sends from and when it
 * last sent; while the campaign is a draft or paused they wait where they
 * are (AC-F042-4). An enrolment whose next step is stuck in sending needs a
 * look, and is settled above the tabs. Each running contact says when the
 * next email goes, and "Show more" reaches every contact (CR-204). On a phone each enrolment is a stacked row
 * (CR-118), as the redesign does for tables below 834 px.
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
  TableStack,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { sqw } from "../../sequences/components/messages.ts";
import { dateOf, stateOf } from "../../sequences/components/labels.ts";
import { formatCount } from "../../../lib/format.ts";
import { useCampaignEnrolments, useContactCounts, type Campaign } from "../queries.ts";
import { lw } from "./messages.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { NextPageButton } from "../../../components/next-page-button.tsx";
import { stateText } from "../../sequences/components/state-text.ts";
import { useWaitingLine } from "../../../components/waiting/waiting.ts";
import "../../../styles/screens/campaigns.css";
import { StuckSends } from "./stuck-send.tsx";

/** The sends of this campaign that need a look, above its tabs (CR-153). */
export function CampaignStuck({ campaign }: { campaign: Campaign }) {
  const { data } = useContactCounts(campaign.id);
  return data === undefined ? null : <StuckSends keys={data.stuck} />;
}

export function CampaignEnrolments({
  campaign,
  addressOf,
}: {
  campaign: Campaign;
  addressOf: (mailboxId: string) => string;
}) {
  const enrolments = useCampaignEnrolments(campaign.id);
  const counts = useContactCounts(campaign.id).data?.items;
  const total = counts?.reduce((sum, { count }) => sum + count, 0);
  const waitingLine = useWaitingLine();
  let body;
  if (enrolments.isPending)
    body = <Loading shape="list" label={lw("campaigns.enrolments.loading")} />;
  else if (enrolments.data === undefined)
    body = <ApiProblem area="campaigns" error={enrolments.error} />;
  else if (enrolments.items.length === 0)
    body = (
      <EmptyState
        title={lw("campaigns.enrolments.emptyTitle")}
        text={lw("campaigns.enrolments.emptyText")}
        action={
          <Button asChild variant="secondary">
            <Link to={APP_ROUTES.review}>{lw("enrolments.review")}</Link>
          </Button>
        }
      />
    );
  else {
    const held = campaign.status === "draft" || campaign.status === "paused";
    body = (
      <Table className="ce-campaign__table ce-campaign__table--stack">
        <TableCaption>{lw("campaigns.enrolments.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{sqw("sequences.enrolments.column.contact")}</TableHead>
            <TableHead>{sqw("sequences.enrolments.column.status")}</TableHead>
            <TableHead>{sqw("sequences.enrolments.column.steps")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {enrolments.items.map((enrolment) => {
            const state = stateOf(enrolment);
            const live = enrolment.status === "active" || enrolment.status === "paused";
            return (
              <TableRow key={enrolment.id}>
                <TableCell>
                  <TableStack
                    primary={enrolment.name ?? enrolment.email}
                    secondary={enrolment.name === null ? undefined : enrolment.email}
                  />
                </TableCell>
                <TableCell>
                  <TableStack
                    primary={
                      enrolment.needsALook ? (
                        <StatusChip tone="caution">{lw("campaigns.stuck.chip")}</StatusChip>
                      ) : (
                        <StatusChip tone={state.tone}>{sqw(state.label)}</StatusChip>
                      )
                    }
                    secondary={
                      held && live
                        ? lw(
                            campaign.status === "draft"
                              ? "campaigns.enrolments.waitsLaunch"
                              : "campaigns.enrolments.waitsResume",
                          )
                        : stateText(enrolment, waitingLine)
                    }
                  />
                </TableCell>
                <TableCell>
                  <TableStack
                    primary={sqw("sequences.enrolments.sent", { sent: enrolment.stepsSent })}
                    secondary={
                      enrolment.lastSentAt === null
                        ? lw("campaigns.enrolments.fromNone", {
                            mailbox: addressOf(enrolment.mailboxId),
                          })
                        : lw("campaigns.enrolments.from", {
                            mailbox: addressOf(enrolment.mailboxId),
                            last: dateOf(enrolment.lastSentAt),
                          })
                    }
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  }
  return (
    <section className="ce-sequence__steps" aria-label={lw("campaigns.enrolments.heading")}>
      <h2 className="ui-title">{lw("campaigns.enrolments.heading")}</h2>
      {body}
      <NextPageButton pages={enrolments} area="campaigns">
        {lw("enrolments.more")}
      </NextPageButton>
      {total === undefined || !enrolments.hasNextPage ? null : (
        <p className="ui-small">
          {lw("enrolments.shown", {
            shown: formatCount(enrolments.items.length),
            total: formatCount(total),
          })}
        </p>
      )}
    </section>
  );
}
