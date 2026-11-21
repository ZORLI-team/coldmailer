/**
 * "Pause all sending" (T-090, CR-114): the safety stop the redesign puts
 * first in the phone's menu and at the foot of the navigation. After a
 * confirmation it pauses every running campaign of the workspace through the
 * existing pause route (each enrolment waits where it is, AC-F042-4); it
 * needs the same permission as pausing one campaign.
 */
import { useApiClient, isApiError, type Schemas } from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { Button, Icon, cn, toast } from "@ce/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { st } from "./messages.ts";

/** Pauses each running campaign, page by page; answers how many it paused. */
function usePauseAllSending() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["pauseAllSending"],
    mutationFn: async () => {
      const running: string[] = [];
      let before: string | null = null;
      do {
        const page: Schemas.CampaignPage = await client.call("listCampaigns", {
          query: before === null ? {} : { before },
        });
        for (const campaign of page.items)
          if (campaign.status === "active") running.push(campaign.id);
        before = page.next;
      } while (before !== null);
      for (const id of running) await client.call("pauseCampaign", { path: { id } });
      return running.length;
    },
    onSettled: () =>
      Promise.all(
        ["listCampaigns", "getCampaign", "listCampaignEnrollments"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}

export interface PauseAllButtonProps {
  className?: string;
  /** A page's own button (Home, T-092), outside the navigation's rail styles. */
  inPage?: boolean;
}

export function PauseAllButton({ className, inPage = false }: PauseAllButtonProps) {
  const [confirming, setConfirming] = useState(false);
  const workspace = useSaaSWorkspaces().currentWorkspace;
  const pause = usePauseAllSending();
  const onConfirm = () => {
    pause.mutate(undefined, {
      onSuccess: (count) => {
        toast(count === 0 ? st("pauseAll.none") : st("pauseAll.done", { count }));
      },
      onError: (error) => {
        toast(st("pauseAll.failed", { reason: isApiError(error) ? error.message : "" }));
      },
      onSettled: () => {
        setConfirming(false);
      },
    });
  };
  return (
    <>
      <Button
        variant="caution"
        className={cn(!inPage && "ce-app-pause", className)}
        disabled={workspace === null}
        onClick={() => {
          setConfirming(true);
        }}
      >
        <Icon name="pauseSending" />
        <span className={inPage ? undefined : "ce-app-pause__label"}>{st("pauseAll")}</span>
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={st("pauseAll.title")}
        text={st("pauseAll.text")}
        confirmLabel={st("pauseAll.confirm")}
        caution
        busy={pause.isPending}
        onConfirm={onConfirm}
      />
    </>
  );
}
