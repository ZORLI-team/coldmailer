/**
 * Workspace changes an agent may ask for but only a person may make (CR-125,
 * CR-139): each answers why when `args` (the tool's arguments: `section` and
 * `body` for a setting, `type` and `body.scope` for sharing) would lift a
 * safeguard.
 */
import { BOUNCE_PAUSE_MIN, BOUNCE_PAUSE_RATE } from "@ce/core/constants";
import type { ToolArgs } from "./decision-kinds.ts";

/** The workspace's safety stop (`features/sequences/settings.ts`). */
export const SENDING_PAUSE_SECTION = "sending_pause";

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? (value as ToolArgs)[key] : undefined;
}

/** The new value of the setting `args` saves. */
function settingValue(args: ToolArgs): unknown {
  return field(args["body"], "value");
}

/**
 * Pausing all sending is an agent's to do; turning it off restarts email, so
 * any value of the section but `paused: true` is a person's (CR-125).
 */
export function resumesSending(args: ToolArgs): string | undefined {
  if (args["section"] !== SENDING_PAUSE_SECTION) return undefined;
  return field(settingValue(args), "paused") === true
    ? undefined
    : "Turning Pause all sending off restarts email";
}

function blank(value: unknown): boolean {
  return typeof value !== "string" || value.trim() === "";
}

/** A bounce limit above the product's own; the value now is not known here, so a person saves any such value. */
function above(value: unknown, most: number): boolean {
  return typeof value === "number" && value > most;
}

/** Why each guarded section's change is a person's, given its new value. */
const GUARDED: Readonly<Record<string, (value: unknown) => string | undefined>> = {
  // The main domain keeps everyday email out of cold campaigns.
  sending_domains: () => "The main domain protects everyday email",
  compliance_footer: (value) =>
    blank(field(value, "postalAddress")) || blank(field(value, "optOutLine"))
      ? "Cold email must end with a postal address and an opt-out line"
      : undefined,
  // As one mailbox's own limits (`saveBounceLimits`, CR-183).
  sending: (value) =>
    above(field(value, "bouncePauseRate"), BOUNCE_PAUSE_RATE) ||
    above(field(value, "bouncePauseMin"), BOUNCE_PAUSE_MIN)
      ? "Looser bounce limits let a mailbox that bounces go on sending"
      : undefined,
  private_mailboxes: (value) =>
    field(value, "adminsCanReadContent") === false
      ? undefined
      : "Letting admins read private mailboxes is a person's call",
};

/** Whether `update_workspace_setting` with `args` lifts a safeguard. */
export function settingNeedsPerson(args: ToolArgs): string | undefined {
  const section = args["section"];
  if (section === SENDING_PAUSE_SECTION) return resumesSending(args);
  if (typeof section !== "string") return undefined;
  return GUARDED[section]?.(settingValue(args));
}

/** Sharing a private mailbox with every member opens its email to them: the owner's own call. */
export function sharesItem(args: ToolArgs): string | undefined {
  if (args["type"] !== "mailbox") return undefined;
  return field(args["body"], "scope") === "personal"
    ? undefined
    : "Sharing a mailbox opens its email to every member";
}
