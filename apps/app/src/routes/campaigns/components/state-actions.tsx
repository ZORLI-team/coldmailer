/**
 * The one primary action of a campaign: launch a draft (once its checks
 * pass), pause a running one (every enrolment waits where it is,
 * AC-F042-4) or resume a paused one; beside it, archiving it (T-080). An
 * archived campaign has no action left.
 */
import { Button, toast } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Campaign, CampaignChanges } from "../queries.ts";
import { ArchiveCampaign } from "./archive-campaign.tsx";
import "./campaigns.css";

function PrimaryAction({
  campaign,
  changes,
  busy,
}: {
  campaign: Campaign;
  changes: CampaignChanges;
  busy: boolean;
}) {
  const path = { path: { id: campaign.id } };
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

export function StateActions({
  campaign,
  changes,
}: {
  campaign: Campaign;
  changes: CampaignChanges;
}) {
  if (campaign.status === "archived") return null;
  const busy =
    changes.launch.isPending ||
    changes.pause.isPending ||
    changes.resume.isPending ||
    changes.archive.isPending;
  return (
    <div className="ce-campaign__actions">
      <ArchiveCampaign campaign={campaign} archive={changes.archive} disabled={busy} />
      <PrimaryAction campaign={campaign} changes={changes} busy={busy} />
    </div>
  );
}
