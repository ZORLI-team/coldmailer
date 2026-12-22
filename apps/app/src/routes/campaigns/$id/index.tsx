/**
 * `/campaigns/$id` (F-042, design/screens/Sequence.dc.html; T-053): one
 * campaign: the offer and persona version it targets and its state, the one
 * primary action (launch, pause or resume) beside archiving it (T-080),
 * its launch checks, its sequence's steps (written on the sequence's own
 * screen), its sending rules (pool, A/B subjects, footer, model) and its
 * enrolments, and its own open and click tracking (CR-145). An archived campaign says so instead of its checks, and its
 * rules are read only. A campaign made before its persona was edited says
 * so and offers the current version (CR-123, FLOW-5). A draft opens the new campaign wizard at its first
 * unfinished step (T-093). The page header (T-094, CR-114) puts the
 * actions full width under the title on a phone.
 */
import { Button, Loading, Notice, StatusChip } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BackLink, PageHeader } from "../../../components/layout/page-header.tsx";
import { lw } from "../components/messages.ts";
import { sqw } from "../../sequences/components/messages.ts";
import { dateOf } from "../../sequences/components/labels.ts";
import { StepsView } from "../../sequences/components/steps-view.tsx";
import { useSequencesStyles } from "../../../styles/screens/sequences.ts";
import { useSendingMailboxes, useSequence } from "../../sequences/queries.ts";
import { CampaignEnrolments } from "../components/campaign-enrolments.tsx";
import { CampaignProgress } from "../components/campaign-progress.tsx";
import { CampaignRules } from "../components/campaign-rules.tsx";
import { CampaignTracking } from "../../../components/tracking/campaign-tracking.tsx";
import { STATUS, targetLine } from "../components/labels.ts";
import { LaunchChecks } from "../components/launch-checks.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { PersonaVersionNotice } from "../components/persona-version.tsx";
import { StateActions } from "../components/state-actions.tsx";
import { useCampaign, useCampaignChanges, type Campaign } from "../queries.ts";

export const Route = createFileRoute("/campaigns/$id/")({
  component: CampaignScreen,
});

function Steps({ campaign }: { campaign: Campaign }) {
  const sequence = useSequence(campaign.sequence.id, undefined);
  if (sequence.isPending) return <Loading shape="row" label={lw("campaigns.loading")} />;
  if (sequence.isError) return <ApiProblem area="campaigns" error={sequence.error} />;
  return (
    <>
      <StepsView steps={sequence.data.steps} />
      <div>
        <Button asChild>
          <Link to="/sequences/$id" params={{ id: campaign.sequence.id }}>
            {lw("campaigns.editSequence", { name: sequence.data.name })}
          </Link>
        </Button>
      </div>
    </>
  );
}

function CampaignScreen() {
  useSequencesStyles();
  const { id } = Route.useParams();
  const campaign = useCampaign(id);
  const changes = useCampaignChanges();
  const mailboxes = useSendingMailboxes();
  const known = (mailboxes.data?.items ?? []).map((each) => ({
    id: each.id,
    address: each.address,
    visibility: each.visibility,
  }));
  const addressOf = (mailboxId: string) =>
    known.find((each) => each.id === mailboxId)?.address ?? sqw("sequences.enrolments.mailboxGone");

  const back = <Link to="/campaigns">{lw("campaigns.back")}</Link>;
  let body;
  if (campaign.isPending) body = <Loading shape="page" label={lw("campaigns.loading")} />;
  else if (campaign.isError) body = <ApiProblem area="campaigns" error={campaign.error} />;
  else {
    const shown = campaign.data;
    const status = STATUS[shown.status];
    body = (
      <>
        <PageHeader
          back={back}
          title={shown.name}
          text={
            <>
              {targetLine(shown)} <StatusChip tone={status.tone}>{lw(status.label)}</StatusChip>
            </>
          }
          actions={
            shown.status === "archived" ? undefined : (
              <StateActions campaign={shown} changes={changes} />
            )
          }
        />
        {shown.status === "draft" ? (
          <span>
            <Button asChild>
              <Link to="/campaigns/new" search={{ draft: shown.id }}>
                {lw("campaigns.continueSetup")}
              </Link>
            </Button>
          </span>
        ) : null}
        <ApiProblem
          area="campaigns"
          error={changes.launch.error ?? changes.pause.error ?? changes.resume.error}
        />
        <PersonaVersionNotice campaign={shown} update={changes.update} />
        {shown.status === "archived" ? (
          <Notice
            title={lw("campaigns.archivedNotice.title", {
              date: shown.archivedAt === null ? "" : dateOf(shown.archivedAt),
            })}
          >
            {lw("campaigns.archivedNotice.text")}
          </Notice>
        ) : (
          <LaunchChecks campaign={shown} addressOf={addressOf} />
        )}
        {shown.launchedAt === null ? null : <CampaignProgress campaign={shown} />}
        <div className="ce-sequence__layout">
          <div className="ce-sequence__main">
            <Steps campaign={shown} />
          </div>
          <aside className="ce-sequence__aside" aria-label={lw("campaigns.aside")}>
            <CampaignRules
              key={shown.updatedAt}
              campaign={shown}
              mailboxes={known}
              update={changes.update}
            />
            <CampaignTracking campaignId={shown.id} archived={shown.status === "archived"} />
          </aside>
        </div>
        <CampaignEnrolments campaign={shown} addressOf={addressOf} />
      </>
    );
  }
  return (
    <div className="ce-app-page ce-sequence">
      {campaign.isSuccess ? null : <BackLink>{back}</BackLink>}
      {body}
    </div>
  );
}
