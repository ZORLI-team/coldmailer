/**
 * The one primary action of a campaign: launch a draft (once its checks
 * pass), pause a running one (every enrolment waits where it is,
 * AC-F042-4) or resume a paused one.
 */
import { Button, toast } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Campaign, CampaignChanges } from "../queries.ts";

export function StateActions({
  campaign,
  changes,
}: {
  campaign: Campaign;
  changes: CampaignChanges;
}) {
  const path = { path: { id: campaign.id } };
  const busy = changes.launch.isPending || changes.pause.isPending || changes.resume.isPending;
  if (campaign.status === "draft")
    return (
      <Button
        variant="primary"
        disabled={busy || !campaign.ready}
        onClick={() => {
          changes.launch.mutate(path, {
            onSuccess: () => toast(t("campaigns.launched", { name: campaign.name })),
          });
        }}
      >
        {t("campaigns.launch")}
      </Button>
    );
  if (campaign.status === "active")
    return (
      <Button
        variant="caution"
        disabled={busy}
        onClick={() => {
          changes.pause.mutate(path, {
            onSuccess: () => toast(t("campaigns.paused", { name: campaign.name })),
          });
        }}
      >
        {t("campaigns.pause")}
      </Button>
    );
  return (
    <Button
      variant="primary"
      disabled={busy}
      onClick={() => {
        changes.resume.mutate(path, {
          onSuccess: () => toast(t("campaigns.resumed", { name: campaign.name })),
        });
      }}
    >
      {t("campaigns.resume")}
    </Button>
  );
}
