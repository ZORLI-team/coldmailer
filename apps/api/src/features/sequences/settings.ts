/**
 * The sequence engine's settings sections (F-010 registry):
 *
 * - `send_window` (workspace): the days and hours steps may leave, in each
 *   prospect's time zone (SEND_WINDOW_DAYS, SEND_WINDOW_START,
 *   SEND_WINDOW_END are its defaults);
 * - `test_mode` (instance, for staging only): steps from the listed test
 *   mailboxes skip the send window, so a person can run the real round trip
 *   (T-073) at any hour. Off by default; no real prospect is ever listed.
 *
 * - `compliance_footer` (workspace): the postal address and opt-out line
 *   every cold email ends with when it is not sent for a campaign (a
 *   campaign's own footer wins); manual enrolment needs one or the other
 *   (CR-123, FLOW-2).
 * - `sending_pause` (workspace): the safety stop, "Pause all sending": while
 *   on, no sequence step leaves; each enrolment it reaches is held
 *   (`sending_blocked`) and wakes when it is turned off (CR-123, FLOW-3).
 *   Replies a person approves still go.
 *
 * All are registered for the settings API in `src/http/routes/index.ts`;
 * the engine reads them through its own registry, straight from D1.
 */
import {
  CAMPAIGN_TEXT_MAX_CHARACTERS,
  SEND_WINDOW_DAYS,
  SEND_WINDOW_END,
  SEND_WINDOW_START,
} from "@ce/core/constants";
import { idSchema, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { CampaignFooter } from "@ce/db";
import { z } from "zod";
import type { EventRuntime } from "../../events/runtime.ts";
import {
  createSettings,
  createSettingsRegistry,
  defineSettingsSection,
  uncachedSettings,
} from "../../platform/settings/index.ts";
import type { SendWindow } from "./window.ts";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "a time as HH:MM");

export const sendWindowSection = defineSettingsSection({
  key: "send_window",
  scope: "workspace",
  description:
    "When sequence steps may leave: the days and the hours of the send window, in each prospect's time zone.",
  schema: z
    .strictObject({
      days: z.array(z.enum(DAYS)).min(1),
      start: clockTime,
      end: clockTime,
    })
    .refine((value) => value.start < value.end, {
      error: "the window ends before it starts",
      path: ["end"],
    }),
  defaults: {
    days: z.array(z.enum(DAYS)).parse(SEND_WINDOW_DAYS),
    start: SEND_WINDOW_START,
    end: SEND_WINDOW_END,
  },
});

export const testModeSection = defineSettingsSection({
  key: "test_mode",
  scope: "instance",
  description:
    "Staging only: sequence steps sent from the listed test mailboxes skip the send window. Never list a mailbox that writes to real prospects.",
  schema: z.strictObject({
    enabled: z.boolean(),
    mailboxIds: z.array(idSchema("mbx")),
  }),
  defaults: { enabled: false, mailboxIds: [] },
});

/** A footer line: as long as a campaign's footer lines may be. */
const footerLine = z.string().trim().max(CAMPAIGN_TEXT_MAX_CHARACTERS);

export const complianceFooterSection = defineSettingsSection({
  key: "compliance_footer",
  scope: "workspace",
  description:
    "The postal address and opt-out line cold email ends with when it is not sent for a campaign; a campaign's own footer is used for its emails.",
  schema: z.strictObject({ postalAddress: footerLine, optOutLine: footerLine }),
  defaults: { postalAddress: "", optOutLine: "" },
});

export const sendingPauseSection = defineSettingsSection({
  key: "sending_pause",
  scope: "workspace",
  description:
    "Pause all sending: while paused, no sequence step is sent in this workspace; approved replies still go.",
  schema: z.strictObject({ paused: z.boolean() }),
  defaults: { paused: false },
});

const SECTIONS = createSettingsRegistry()
  .define(sendWindowSection)
  .define(testModeSection)
  .define(complianceFooterSection)
  .define(sendingPauseSection);

/** The sections the settings API serves for the engine (registered in `src/http/routes/index.ts`). */
export const SEQUENCE_SETTINGS_SECTIONS = Object.freeze([
  sendWindowSection,
  complianceFooterSection,
  sendingPauseSection,
  testModeSection,
]);

export interface StepPolicy {
  readonly window: SendWindow;
  /** True when test mode is on and the mailbox is listed: the window is skipped. */
  readonly testMailbox: boolean;
  /** The workspace's compliance footer, or null when either line is empty. */
  readonly footer: CampaignFooter | null;
  /** True while the workspace has paused all sending (CR-123, FLOW-3). */
  readonly paused: boolean;
}

/** A footer with both lines, or null. */
export function completeFooter(value: CampaignFooter): CampaignFooter | null {
  return value.postalAddress.trim() !== "" && value.optOutLine.trim() !== "" ? value : null;
}

/** The workspace's compliance footer when both lines are set, read straight from D1. */
export async function workspaceFooter(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
): Promise<CampaignFooter | null> {
  const settings = createSettings({ runtime, cache: uncachedSettings, logger, sections: SECTIONS });
  return completeFooter(await settings.forWorkspace(workspaceId).value(complianceFooterSection));
}

/** Whether the workspace has paused all sending, read straight from D1. */
export async function sendingPaused(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
): Promise<boolean> {
  const settings = createSettings({ runtime, cache: uncachedSettings, logger, sections: SECTIONS });
  return (await settings.forWorkspace(workspaceId).value(sendingPauseSection)).paused;
}

/** The workspace's send window, read straight from D1. */
export async function sendWindowOf(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
): Promise<SendWindow> {
  const settings = createSettings({ runtime, cache: uncachedSettings, logger, sections: SECTIONS });
  return await settings.forWorkspace(workspaceId).value(sendWindowSection);
}

export async function stepPolicy(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
): Promise<StepPolicy> {
  const settings = createSettings({ runtime, cache: uncachedSettings, logger, sections: SECTIONS });
  const window = await settings.forWorkspace(workspaceId).value(sendWindowSection);
  const testMode = await settings.forInstance().value(testModeSection);
  const footer = await settings.forWorkspace(workspaceId).value(complianceFooterSection);
  const pause = await settings.forWorkspace(workspaceId).value(sendingPauseSection);
  return {
    window,
    testMailbox: testMode.enabled && testMode.mailboxIds.includes(mailboxId),
    footer: completeFooter(footer),
    paused: pause.paused,
  };
}
