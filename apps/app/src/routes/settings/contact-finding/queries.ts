/**
 * Settings: contact finding's data (F-039, CR-074): the workspace's
 * `contact_finding` settings section (which found addresses may be
 * enrolled) and its change, which refreshes it.
 */
import { useGetSetting, useUpdateSetting } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

/** The workspace settings section of contact finding. */
export const CONTACT_FINDING_SECTION = "contact_finding";

export interface ContactFindingRules {
  readonly acceptRisky: boolean;
  readonly allowFreeMail: boolean;
}

/** The stored section, read defensively: anything unexpected counts as off. */
export function rulesOf(value: Readonly<Record<string, unknown>>): ContactFindingRules {
  return {
    acceptRisky: value["acceptRisky"] === true,
    allowFreeMail: value["allowFreeMail"] === true,
  };
}

export function useContactFindingSetting() {
  return useGetSetting(
    { path: { section: CONTACT_FINDING_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
}

export function useSaveContactFinding() {
  const queryClient = useQueryClient();
  // Refreshed on a refusal too, so a change someone else made shows (409).
  return useUpdateSetting({
    // Review says whether an address may be written to under these rules (CR-240).
    onSettled: () =>
      Promise.all(
        ["getSetting", "getReviewItem"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}
