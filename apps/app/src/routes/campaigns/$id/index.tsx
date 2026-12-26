/**
 * `/campaigns/$id` (F-042, design/screens/Sequence.dc.html; T-053): one
 * campaign: the offer and persona version it targets and its state, the one
 * primary action (launch, pause or resume) beside archiving it (T-080),
 * its launch checks, its sequence's steps (written on the sequence's own
 * screen), its sending rules (pool, A/B subjects, footer) and its
 * enrolments, and its own open and click tracking (CR-145). An archived campaign says so instead of its checks, and its
 * rules are read only. A campaign made before its persona was edited says
 * so and offers the current version (CR-123, FLOW-5). A draft opens the new campaign wizard at its first
 * unfinished step (T-093). The page header (T-094, CR-114) puts the
 * actions full width under the title on a phone. What needs someone stands
 * above the tabs (CR-153), so no tab hides it. Its Contacts tab adds people
 * at any time, also while it runs (CR-175).
 */
import { Button, EmptyState, Loading, Notice, StatusChip } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useMailboxes } from "../../../lib/mailboxes.ts";
import { useHolds } from "../../../lib/access.ts";
import { BackLink, PageHeader } from "../../../components/layout/page-header.tsx";
import {
  ScreenPart,
  ScreenTabs,
  tabSearch,
  useOpenTab,
  type ScreenTab,
} from "../../../components/layout/screen-tabs.tsx";
import { lw } from "../components/messages.ts";
import { sqw } from "../../sequences/components/messages.ts";
import { dateOf } from "../../sequences/components/labels.ts";
import { StepsView } from "../../sequences/components/steps-view.tsx";
import { useSequencesStyles } from "../../../styles/screens/sequences.ts";
import { useSequence } from "../../sequences/queries.ts";
import { AddContacts } from "../components/add-contacts.tsx";
import { CampaignEnrolments, CampaignStuck } from "../components/campaign-enrolments.tsx";
import { CampaignProgress } from "../components/campaign-progress.tsx";
import { CampaignWhere } from "../components/campaign-where.tsx";
import { CampaignRules, rulesKey, type CampaignRulesProps } from "../components/campaign-rules.tsx";
import { CampaignTracking } from "../../../components/tracking/campaign-tracking.tsx";
import { STATUS, targetLine } from "../components/labels.ts";
import { LaunchChecks } from "../components/launch-checks.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { PersonaVersionNotice } from "../components/persona-version.tsx";
import { StateActions } from "../components/state-actions.tsx";
import {
  useCampaign,
  useCampaignChanges,
  type Campaign,
  type CampaignChanges,
} from "../queries.ts";

const TAB_IDS = ["progress", "emails", "contacts", "settings"] as const;
type TabId = (typeof TAB_IDS)[number];

const TABS: readonly [ScreenTab<TabId>, ...ScreenTab<TabId>[]] = [
  { id: "progress", label: lw("campaigns.tab.progress") },
  { id: "emails", label: lw("campaigns.tab.emails") },
  { id: "contacts", label: lw("campaigns.tab.contacts") },
  { id: "settings", label: lw("campaigns.tab.settings"), places: ["campaign-rules"] },
];

export const Route = createFileRoute("/campaigns/$id/")({
  validateSearch: tabSearch(TAB_IDS),
  component: CampaignScreen,
});

function Steps({ campaign }: { campaign: Campaign }) {
  const sequence = useSequence(campaign.sequence.id, undefined);
  if (sequence.isPending) return <Loading shape="row" label={lw("campaigns.loading")} />;
  if (sequence.isLoadingError) return <ApiProblem area="campaigns" error={sequence.error} />;
  return (
    <>
      <StepsView steps={sequence.data.steps} />
      <div>
        <Button asChild>
          <Link to={APP_ROUTES.sequence} params={{ id: campaign.sequence.id }}>
            {lw("campaigns.editSequence", { name: sequence.data.name })}
          </Link>
        </Button>
      </div>
    </>
  );
}

/** Its parts as tabs (CR-153): how it is doing first, then what it sends, to whom, and its rules. */
function CampaignTabs({
  campaign,
  mailboxes,
  addressOf,
  changes,
}: {
  campaign: Campaign;
  mailboxes: CampaignRulesProps["mailboxes"];
  addressOf: (mailboxId: string) => string;
  changes: CampaignChanges;
}) {
  const open = useOpenTab(TABS, Route.useSearch().tab);
  return (
    <>
      <ScreenTabs label={lw("campaigns.tabs")} tabs={TABS} open={open} />
      <ScreenPart shown={open === "progress"}>
        {campaign.launchedAt === null ? (
          <EmptyState title={lw("progress.notYet.title")} text={lw("progress.notYet.text")} />
        ) : (
          <>
            <CampaignProgress campaign={campaign} />
            <CampaignWhere campaign={campaign} />
          </>
        )}
      </ScreenPart>
      <ScreenPart shown={open === "emails"}>
        <Steps campaign={campaign} />
      </ScreenPart>
      <ScreenPart shown={open === "contacts"}>
        {campaign.status === "archived" ? null : <AddContacts campaign={campaign} />}
        <CampaignEnrolments campaign={campaign} addressOf={addressOf} />
      </ScreenPart>
      <ScreenPart shown={open === "settings"} className="ce-campaign__settings">
        <CampaignRules
          key={rulesKey(campaign)}
          campaign={campaign}
          mailboxes={mailboxes}
          update={changes.update}
        />
        <CampaignTracking campaignId={campaign.id} archived={campaign.status === "archived"} />
      </ScreenPart>
    </>
  );
}

function CampaignScreen() {
  useSequencesStyles();
  const { id } = Route.useParams();
  const campaign = useCampaign(id);
  const changes = useCampaignChanges();
  const mailboxes = useMailboxes();
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const addressOf = (mailboxId: string) =>
    mailboxes.data?.items.find((each) => each.id === mailboxId)?.address ??
    sqw("sequences.enrolments.mailboxGone");

  const back = <Link to={APP_ROUTES.campaigns}>{lw("campaigns.back")}</Link>;
  let body;
  if (campaign.isPending) body = <Loading shape="page" label={lw("campaigns.loading")} />;
  else if (campaign.isLoadingError) body = <ApiProblem area="campaigns" error={campaign.error} />;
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
        {shown.status === "draft" && may ? (
          <span>
            <Button asChild>
              <Link to={APP_ROUTES.newCampaign} search={{ draft: shown.id }}>
                {lw("campaigns.continueSetup")}
              </Link>
            </Button>
          </span>
        ) : null}
        <ApiProblem
          area="campaigns"
          error={changes.launch.error ?? changes.pause.error ?? changes.resume.error}
        />
        <PersonaVersionNotice campaign={shown} />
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
        <CampaignStuck campaign={shown} />
        <CampaignTabs
          campaign={shown}
          mailboxes={mailboxes}
          addressOf={addressOf}
          changes={changes}
        />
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
