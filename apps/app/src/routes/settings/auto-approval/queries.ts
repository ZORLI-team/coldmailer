/**
 * Settings: automatic approval's data (CR-241): the workspace's checklist
 * with what it approved, its changes, and turning it off while taking back
 * what has not been sent.
 */
import {
  useGetAutoApproval,
  useSaveAutoApproval,
  useTakeBackAutoApprovals,
  type Schemas,
} from "@ce/client";
import { RESEARCH_PROGRESS_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { useRefresh } from "../../../lib/refresh.ts";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type AutoApproval = Schemas.AutoApproval;
export type Choices = Pick<
  AutoApproval,
  "enabled" | "minScore" | "allowGuessed" | "readFirst" | "perDay"
>;

/** Read again while emails are being taken back. */
export function useAutoApproval() {
  return useGetAutoApproval(
    {},
    {
      enabled: useWorkspaceChosen(),
      refetchInterval: (query) =>
        query.state.data?.takingBack === true
          ? RESEARCH_PROGRESS_REFRESH_SECONDS * MS_PER_SECOND
          : false,
    },
  );
}

export function useAutoApprovalChanges() {
  // Refreshed on a refusal too, so a change someone else made shows (409).
  const refresh = useRefresh("getAutoApproval", "listReviewQueue", "getReviewItem");
  return {
    save: useSaveAutoApproval({ onSettled: refresh }),
    takeBack: useTakeBackAutoApprovals({ onSettled: refresh }),
  };
}
