/**
 * "Pause all sending" (T-090, CR-114; server-side since CR-123, FLOW-3): the
 * safety stop the redesign puts first in the phone's menu and at the foot of
 * the navigation. After a confirmation it turns on the workspace's
 * `sending_pause` setting: the server sends no sequence step in the
 * workspace, inside a campaign or not, and holds each enrolment where it is;
 * replies a person approves still go. While it is on, the same button
 * resumes sending, which wakes the held enrolments. Changing it needs
 * `settings.update` (Owners and Admins).
 */
import { isApiError, useGetSetting, useUpdateSetting } from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { Button, Icon, cn, toast } from "@ce/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { st } from "./messages.ts";

/** The workspace settings section of the safety stop (`apps/api/src/features/sequences/settings.ts`). */
const SECTION = "sending_pause";

function useSendingPause(enabled: boolean) {
  const queryClient = useQueryClient();
  const setting = useGetSetting({ path: { section: SECTION } }, { enabled });
  const save = useUpdateSetting({
    // Refreshed on a refusal too, so a change someone else made shows (409).
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["getSetting"] }),
  });
  const stored = setting.data?.setting;
  return {
    paused: stored?.value["paused"] === true,
    ready: stored !== undefined,
    busy: save.isPending,
    set: (paused: boolean, onSettled: () => void) => {
      if (stored === undefined) return;
      save.mutate(
        { path: { section: SECTION }, body: { value: { paused }, version: stored.version } },
        {
          onSuccess: () => {
            toast(st(paused ? "pauseAll.done" : "pauseAll.resumed"));
          },
          onError: (error) => {
            toast(st("pauseAll.failed", { reason: isApiError(error) ? error.message : "" }));
          },
          onSettled,
        },
      );
    },
  };
}

export interface PauseAllButtonProps {
  className?: string;
  /** A page's own button (Home, T-092), outside the navigation's rail styles. */
  inPage?: boolean;
}

export function PauseAllButton({ className, inPage = false }: PauseAllButtonProps) {
  const [confirming, setConfirming] = useState(false);
  const workspace = useSaaSWorkspaces().currentWorkspace;
  const pause = useSendingPause(workspace !== null);
  const resume = pause.paused;
  return (
    <>
      <Button
        variant={resume ? "secondary" : "caution"}
        className={cn(!inPage && "ce-app-pause", className)}
        disabled={!pause.ready}
        onClick={() => {
          setConfirming(true);
        }}
      >
        <Icon name={resume ? "resume" : "pauseSending"} />
        <span className={inPage ? undefined : "ce-app-pause__label"}>
          {st(resume ? "pauseAll.resume" : "pauseAll")}
        </span>
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={st(resume ? "pauseAll.resumeTitle" : "pauseAll.title")}
        text={st(resume ? "pauseAll.resumeText" : "pauseAll.text")}
        confirmLabel={st(resume ? "pauseAll.resumeConfirm" : "pauseAll.confirm")}
        caution={!resume}
        busy={pause.busy}
        onConfirm={() => {
          pause.set(!resume, () => {
            setConfirming(false);
          });
        }}
      />
    </>
  );
}
