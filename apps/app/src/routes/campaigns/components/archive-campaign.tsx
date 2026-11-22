/**
 * Archiving a campaign (T-080): a secondary action beside its primary one,
 * confirmed in a dialog because it cannot be undone. Everyone still
 * enrolled stops, the companies it holds are released for other
 * campaigns, and its results stay.
 */
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  toast,
} from "@ce/ui";
import { useState } from "react";
import { t } from "../../../messages/index.ts";
import type { Campaign, CampaignChanges } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export function ArchiveCampaign({
  campaign,
  archive,
  disabled,
}: {
  campaign: Campaign;
  archive: CampaignChanges["archive"];
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const confirm = () => {
    archive.mutate(
      { path: { id: campaign.id } },
      {
        onSuccess: () => {
          setOpen(false);
          toast(t("campaigns.archived", { name: campaign.name }));
        },
      },
    );
  };
  return (
    <>
      <Button
        disabled={disabled}
        onClick={() => {
          archive.reset();
          setOpen(true);
        }}
      >
        {t("campaigns.archive")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogBody>
            <DialogTitle>{t("campaigns.archiveDialog.title", { name: campaign.name })}</DialogTitle>
            <DialogDescription>{t("campaigns.archiveDialog.text")}</DialogDescription>
            <ApiProblem area="campaigns" error={archive.error} />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={archive.isPending}>
                {t("campaigns.archiveDialog.keep")}
              </Button>
            </DialogClose>
            <Button variant="primary" disabled={archive.isPending} onClick={confirm}>
              {t("campaigns.archive")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
