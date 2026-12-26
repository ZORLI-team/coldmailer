/**
 * `/campaigns` (F-042; T-053): the workspace's campaigns, each with its
 * state, the offer and persona version it targets and its sequence, the way
 * to start a new one, and the do-not-contact list. In the redesign's three
 * shapes (T-094, CR-114; boards Campaigns and MobileCampaigns): stacked rows
 * on a phone, the key columns on a tablet, every column on a desktop
 * (`campaign-list.tsx`). With none yet, it offers both ways: the wizard and
 * the prompt for an agent. On a phone, while any campaign sends, the safety
 * stop sits under the list.
 */
import { Button, Loading, TextLink } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useHolds } from "../../lib/access.ts";
import { TwoWays } from "../../components/guide/two-ways.tsx";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { PauseAllButton } from "../../components/layout/pause-all.tsx";
import { useViewport } from "../../components/layout/viewport.ts";
import { useSequencesStyles } from "../../styles/screens/sequences.ts";
import { CampaignList } from "./components/campaign-list.tsx";
import { useCampaignsStyles } from "../../styles/screens/campaigns.ts";
import { lw } from "./components/messages.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { ct } from "./new/components/messages.ts";
import { useResults } from "../results/queries.ts";
import { useCampaigns, type CampaignSummary } from "./queries.ts";

export const Route = createFileRoute("/campaigns/")({
  component: CampaignsScreen,
});

/** "2 campaigns are sending" with Pause all sending, on a phone while any sends. */
function SendingRow({ campaigns }: { campaigns: readonly CampaignSummary[] }) {
  const sending = campaigns.filter((campaign) => campaign.status === "active").length;
  if (sending === 0) return null;
  return (
    <div className="ce-campaign-sending">
      <span>
        {sending === 1 ? lw("list.sending.one") : lw("list.sending.many", { count: sending })}
      </span>
      <PauseAllButton inPage />
    </div>
  );
}

function CampaignsScreen() {
  useSequencesStyles();
  useCampaignsStyles();
  const campaigns = useCampaigns();
  const results = useResults({});
  const numbers =
    results.data === undefined
      ? null
      : new Map(results.data.byCampaign.map((each) => [each.key, each]));
  const viewport = useViewport();
  const newCampaign =
    useHolds(CAMPAIGNS_LAUNCH) === false ? null : (
      <Button asChild variant="primary">
        <Link to={APP_ROUTES.newCampaign}>{lw("campaigns.new")}</Link>
      </Button>
    );
  let body;
  if (campaigns.isPending) body = <Loading shape="list" label={lw("campaigns.loading")} />;
  else if (campaigns.isLoadingError) body = <ApiProblem area="campaigns" error={campaigns.error} />;
  else if (campaigns.data.items.length === 0)
    body = (
      <TwoWays
        title={lw("campaigns.emptyTitle")}
        text={lw("empty.text")}
        action={newCampaign}
        prompt={ct("prompt.draft")}
      />
    );
  else
    body = (
      <>
        <CampaignList campaigns={campaigns.data.items} numbers={numbers} viewport={viewport} />
        {viewport === "phone" ? <SendingRow campaigns={campaigns.data.items} /> : null}
      </>
    );
  return (
    <div className="ce-app-page ce-campaigns">
      <PageHeader title={lw("campaigns.title")} text={lw("campaigns.text")} actions={newCampaign} />
      {body}
      <ul className="ce-sequence__list ui-small">
        <li>
          <TextLink asChild standalone size="small">
            <Link to={APP_ROUTES.doNotContact}>{lw("campaigns.dnc.link")}</Link>
          </TextLink>
        </li>
        <li>
          <TextLink asChild standalone size="small">
            <Link to={APP_ROUTES.sequences}>{lw("campaigns.sequencesLink")}</Link>
          </TextLink>
        </li>
      </ul>
    </div>
  );
}
