/**
 * Home's data (T-092): what the workspace already has, read from the
 * existing list routes, never stored in the browser. Each read refreshes when
 * the screen that changes it does (the same query keys). Campaigns are read
 * page by page, so a running campaign on a later page still shows Pause all
 * sending; with the read the Campaigns screen uses, so both keep one shape
 * under the one key (CR-161).
 */
import {
  useReadAccess,
  useGetAgentConnection,
  useGetCalibration,
  useListCompanies,
  useListMailboxes,
  useListOffers,
  useListPersonas,
  useListSendingDomains,
  useListSequences,
  useListTaskAgents,
} from "@ce/client";
import { MAILBOXES_CONNECT, SETTINGS_UPDATE } from "@ce/core/permissions";
import { useEveryCampaign } from "../../lib/every-page.ts";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";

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

/** Whether the person may connect a mailbox; a failed read counts as yes. */
export function useConnectsMailboxes(): boolean {
  const access = useReadAccess({}, { enabled: useWorkspaceChosen() });
  const held = access.data?.access;
  return held === undefined || held.isOwner || held.permissions.includes(MAILBOXES_CONNECT);
}

/**
 * The first persona's calibration (CR-126); answered as null at once when
 * there is no persona, so Home does not wait for a read it never makes, and
 * as failed when the personas could not be read (CR-225).
 */
function useFirstCalibration(
  enabled: boolean,
  personas: Pick<ReturnType<typeof useListPersonas>, "data" | "error">,
) {
  const id = personas.data?.items[0]?.id;
  const read = useGetCalibration(
    { path: { id: id ?? "" } },
    { enabled: enabled && id !== undefined },
  );
  if (id !== undefined) return read;
  if (personas.data !== undefined)
    return { isPending: false, isError: false, data: null, error: null };
  if (personas.error !== null)
    return { isPending: false, isError: true, data: undefined, error: personas.error };
  return read;
}

export function useHomeReads() {
  const enabled = useWorkspaceChosen();
  const personas = useListPersonas({}, { enabled });
  return {
    agents: useListTaskAgents({}, { enabled }),
    mailboxes: useListMailboxes({}, { enabled }),
    domains: useListSendingDomains({}, { enabled }),
    offers: useListOffers({}, { enabled }),
    personas,
    sequences: useListSequences({}, { enabled }),
    companies: useListCompanies({}, { enabled }),
    calibration: useFirstCalibration(enabled, personas),
    campaigns: useEveryCampaign(enabled),
  };
}

export type HomeReads = ReturnType<typeof useHomeReads>;

export function useAgentConnection() {
  return useGetAgentConnection({}, { enabled: useWorkspaceChosen() });
}
