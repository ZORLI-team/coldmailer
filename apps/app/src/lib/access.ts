/**
 * Whether the person signed in holds a workspace permission (docs/permissions.md):
 * an Owner holds every one. `undefined` until the workspace's access is read,
 * so a screen does not lock its controls while it loads; the server checks
 * every change either way.
 */
import { useReadAccess } from "@ce/client";
import { useWorkspaceChosen } from "./workspace-chosen.ts";

export function useHolds(permission: string): boolean | undefined {
  const access = useReadAccess({}, { enabled: useWorkspaceChosen() });
  const held = access.data?.access;
  if (held === undefined) return undefined;
  return held.isOwner || held.permissions.includes(permission);
}

/** Changing the workspace's settings: Owners and Admins. */
export const SETTINGS_UPDATE = "settings.update";
/** Acting on members' mailboxes as an Owner or Admin. */
export const OWNERSHIP_MANAGE = "ownership.manage";
/** Working shared mailboxes' threads: taking one, and approving its drafts (CR-139). */
export const MAILBOXES_SEND_SHARED = "mailboxes.send_shared";
/** Importing companies and people, changing people, and running campaigns. */
export const CAMPAIGNS_LAUNCH = "campaigns.launch";
/** Sharing what you own with the workspace, or making it private again (F-013). */
export const RESOURCES_SHARE = "resources.share";
/** Editing personas and offers, and asking for research and first emails for a persona. */
export const OFFERS_UPDATE = "offers.update";
/** Approving drafts, and deciding on what agents bring back (CR-185). */
export const DRAFTS_APPROVE = "drafts.approve";
