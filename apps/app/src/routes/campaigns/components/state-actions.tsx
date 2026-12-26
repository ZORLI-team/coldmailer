/**
 * The one primary action of a campaign: launch a draft (once its checks
 * pass), pause a running one (every enrolment waits where it is,
 * AC-F042-4) or resume a paused one; beside it, archiving it (T-080). An
 * archived campaign has no action left, and who may not launch sees none.
 */
import { Button, toast } from "@ce/ui";
import { useState } from "react";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { lw } from "./messages.ts";
import type { Campaign, CampaignChanges } from "../queries.ts";
import { ArchiveCampaign } from "./archive-campaign.tsx";
import "../../../styles/screens/campaigns.css";

function PrimaryAction({
  campaign,
  changes,
  busy,
}: {
  campaign: Campaign;
  changes: CampaignChanges;
  busy: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const path = { path: { id: campaign.id } };
  // Launching starts writing to people, so it asks first, as the wizard does (CR-139).
  if (campaign.status === "draft")
    return (
      <>
        <Button
          busy={busy}
          variant="primary"
          disabled={busy || !campaign.ready}
          onClick={() => {
            setAsking(true);
          }}
        >
          {lw(CAMPAIGNS_LAUNCH)}
        </Button>
        <ConfirmDialog
          open={asking}
          onOpenChange={setAsking}
          title={lw("campaigns.launchConfirmTitle", { name: campaign.name })}
          text={lw("campaigns.launchConfirmText")}
          confirmLabel={lw(CAMPAIGNS_LAUNCH)}
          busy={busy}
          onConfirm={() => {
            changes.launch.mutate(path, {
              onSuccess: () => toast(lw("campaigns.launched", { name: campaign.name })),
              onSettled: () => {
                setAsking(false);
              },
            });
          }}
        />
      </>
    );
  if (campaign.status === "active")
    return (
      <Button
        busy={busy}
        variant="caution"
        disabled={busy}
        onClick={() => {
          changes.pause.mutate(path, {
            onSuccess: () => toast(lw("campaigns.paused", { name: campaign.name })),
          });
        }}
      >
        {lw("campaigns.pause")}
      </Button>
    );
  return (
    <Button
      busy={busy}
      variant="primary"
      disabled={busy}
      onClick={() => {
        changes.resume.mutate(path, {
          onSuccess: () => toast(lw("campaigns.resumed", { name: campaign.name })),
        });
      }}
    >
      {lw("campaigns.resume")}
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
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  if (campaign.status === "archived" || !may) return null;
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
