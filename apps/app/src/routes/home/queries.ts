/**
 * Home's data (T-092): what the workspace already has, read from the
 * existing list routes, never stored in the browser. Each read refreshes when
 * the screen that changes it does (the same query keys). Campaigns are read
 * page by page, so a running campaign on a later page still shows Pause all
 * sending.
 */
import {
  useReadAccess,
  useApiClient,
  useGetAgentConnection,
  useListCompanies,
  useListMailboxes,
  useListOffers,
  useListPersonas,
  useListSendingDomains,
  useListSequences,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQuery } from "@tanstack/react-query";

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

/** Every campaign of the workspace, every page. */
function useAllCampaigns(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: ["listCampaigns", "every-page"],
    enabled,
    queryFn: async () => {
      const all: Schemas.CampaignSummary[] = [];
      let before: string | null = null;
      do {
        const page: Schemas.CampaignPage = await client.call("listCampaigns", {
          query: before === null ? {} : { before },
        });
        all.push(...page.items);
        before = page.next;
      } while (before !== null);
      return all;
    },
  });
}

/**
 * Whether the person sets the workspace up (its owner, or a role that may
 * change its settings) or works in it as a member (CR-123, UI-4); null until
 * known. A failed read counts as setting up, so nobody loses the steps.
 */
export function useSetsUp(): boolean | null {
  const access = useReadAccess({}, { enabled: useWorkspaceChosen() });
  if (access.isPending) return null;
  const held = access.data?.access;
  return held === undefined || held.isOwner || held.permissions.includes(SETTINGS_UPDATE);
}

/** The permission that marks someone who sets the workspace up. */
const SETTINGS_UPDATE = "settings.update";

export function useHomeReads() {
  const enabled = useWorkspaceChosen();
  return {
    mailboxes: useListMailboxes({}, { enabled }),
    domains: useListSendingDomains({}, { enabled }),
    offers: useListOffers({}, { enabled }),
    personas: useListPersonas({}, { enabled }),
    sequences: useListSequences({}, { enabled }),
    companies: useListCompanies({}, { enabled }),
    campaigns: useAllCampaigns(enabled),
  };
}

export type HomeReads = ReturnType<typeof useHomeReads>;

export function useAgentConnection() {
  return useGetAgentConnection({}, { enabled: useWorkspaceChosen() });
}
