/**
 * `@ce/core/permissions`: every permission key, once (CR-207).
 * docs/permissions.md says what each allows and who holds it. The API's
 * routes declare one; the app asks for the same one before it shows a
 * control. The owner registers the workspace keys in BuildBase, so a key is
 * never renamed here.
 */

/** Reading the workspace's events and dead letters. */
export const EVENTS_READ = "events.read";
export const DEAD_LETTERS_REPLAY = "dead_letters.replay";
export const SETTINGS_READ = "settings.read";
/** Changing the workspace's settings: Owners and Admins. */
export const SETTINGS_UPDATE = "settings.update";
/** Seeing what the workspace has: every member. */
export const RESOURCES_READ = "resources.read";
/** Sharing what you own with the workspace, or making it private again (F-013). */
export const RESOURCES_SHARE = "resources.share";
export const MAILBOXES_CONNECT = "mailboxes.connect";
/** Importing companies and people, changing people, and running campaigns. */
export const CAMPAIGNS_LAUNCH = "campaigns.launch";
/** Editing personas and offers, and asking for research and first emails for a persona. */
export const OFFERS_UPDATE = "offers.update";
/** Reading the conversations of shared mailboxes. */
export const THREADS_READ_SHARED = "threads.read_shared";
/** Labelling conversations, and keeping what a company was told. */
export const THREADS_LABEL = "threads.label";
/** Approving drafts, and deciding on what agents bring back (CR-185). */
export const DRAFTS_APPROVE = "drafts.approve";
export const DRAFTS_APPROVE_SHARED = "drafts.approve_shared";
/** Acting on members' mailboxes as an Owner or Admin. */
export const OWNERSHIP_MANAGE = "ownership.manage";
/** Working shared mailboxes' threads: taking one, and approving its drafts (CR-139). */
export const MAILBOXES_SEND_SHARED = "mailboxes.send_shared";
export const DATA_EXPORT = "data.export";
/** The instance's own settings: instance admins, never a workspace role. */
export const INSTANCE_SETTINGS_READ = "instance_settings.read";
export const INSTANCE_SETTINGS_UPDATE = "instance_settings.update";

/** The keys a workspace role can hold, as registered in BuildBase. */
export const WORKSPACE_PERMISSIONS = Object.freeze([
  EVENTS_READ,
  DEAD_LETTERS_REPLAY,
  SETTINGS_READ,
  SETTINGS_UPDATE,
  RESOURCES_READ,
  RESOURCES_SHARE,
  MAILBOXES_CONNECT,
  CAMPAIGNS_LAUNCH,
  OFFERS_UPDATE,
  THREADS_READ_SHARED,
  THREADS_LABEL,
  DRAFTS_APPROVE,
  DRAFTS_APPROVE_SHARED,
  OWNERSHIP_MANAGE,
  MAILBOXES_SEND_SHARED,
  DATA_EXPORT,
] as const);

/** The keys only an instance admin holds. */
export const INSTANCE_PERMISSIONS = Object.freeze([
  INSTANCE_SETTINGS_READ,
  INSTANCE_SETTINGS_UPDATE,
] as const);
