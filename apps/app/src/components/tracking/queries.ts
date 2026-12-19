/**
 * Open and click tracking's data (CR-145, F-046): every campaign's and
 * step's own controls, the changes, which refresh the list once they land,
 * and one sent message's opens and clicks.
 */
import {
  useGetMessageTrackingActivity,
  useListTrackingControls,
  useSetCampaignTracking,
  useSetStepTracking,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";

export type TrackingControl = Schemas.TrackingControl;
export type TrackingChange = Schemas.TrackingControlChange;

export function useTrackingControls() {
  return useListTrackingControls({}, { enabled: useWorkspaceChosen() });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["listTrackingControls"] });
}

export function useTrackingChanges() {
  const onSuccess = useRefresh();
  return {
    campaign: useSetCampaignTracking({ onSuccess }),
    step: useSetStepTracking({ onSuccess }),
  };
}

/** A sent message's opens and clicks, read only once `enabled` (its disclosure is open). */
export function useMessageActivity(messageId: string, all: boolean, enabled = true) {
  return useGetMessageTrackingActivity(
    { path: { messageId }, query: all ? { include: "all" } : {} },
    { enabled: useWorkspaceChosen() && enabled },
  );
}
