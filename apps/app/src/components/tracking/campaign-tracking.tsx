/**
 * A campaign's open and click tracking (CR-145, audit finding R1; F-046):
 * beside its sending rules, the campaign's own control over the workspace's
 * default. It was reachable only over the API and MCP
 * (`PUT /v1/tracking/controls/campaigns/{id}`), though the sequence screen
 * said it could be turned on per campaign.
 */
import { Loading, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useHolds } from "../../lib/access.ts";
import { ApiProblem } from "../problem/api-problem.tsx";
import { tw } from "./messages.ts";
import { useTrackingChanges, useTrackingControls } from "./queries.ts";
import { TrackingForm } from "./tracking-form.tsx";

export function CampaignTracking({
  campaignId,
  archived,
}: {
  campaignId: string;
  archived: boolean;
}) {
  const controls = useTrackingControls();
  const changes = useTrackingChanges();
  const mayChange = useHolds(CAMPAIGNS_LAUNCH) !== false && !archived;
  let body;
  if (controls.isPending) body = <Loading shape="row" label={tw("tracking.loading")} />;
  else if (controls.isLoadingError) body = <ApiProblem area="campaigns" error={controls.error} />;
  else {
    const control =
      controls.data.controls.find(
        (each) => each.target === "campaign" && each.campaignId === campaignId,
      ) ?? null;
    body = (
      <TrackingForm
        key={control?.updatedAt ?? 0}
        control={control}
        editable={mayChange}
        archived={archived}
        saving={changes.campaign.isPending}
        error={changes.campaign.error}
        onSave={(change, done) => {
          changes.campaign.mutate({ path: { campaignId }, body: change }, { onSuccess: done });
        }}
      />
    );
  }
  return (
    <section className="ce-sequence__rules" aria-label={tw("tracking.campaign.heading")}>
      <h2 className="ui-title">{tw("tracking.campaign.heading")}</h2>
      <p className="ui-small">{tw("tracking.campaign.why")}</p>
      <TextLink asChild>
        <Link to={APP_ROUTES.trackingDomains}>{tw("tracking.settingsLink")}</Link>
      </TextLink>
      {body}
    </section>
  );
}
