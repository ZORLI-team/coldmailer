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
 * Both are registered for the settings API in `src/http/routes/index.ts`;
 * the engine reads them through its own registry, straight from D1.
 */
import { SEND_WINDOW_DAYS, SEND_WINDOW_END, SEND_WINDOW_START } from "@ce/core/constants";
import { idSchema, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { EventRuntime } from "../../events/runtime.ts";
import {
  createSettings,
  createSettingsRegistry,
  defineSettingsSection,
  type SettingsCache,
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
      message: "the window ends before it starts",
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

const SECTIONS = createSettingsRegistry().define(sendWindowSection).define(testModeSection);

/** Reads straight from D1 (no KV), so a changed value applies to the next step. */
const UNCACHED: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

export interface StepPolicy {
  readonly window: SendWindow;
  /** True when test mode is on and the mailbox is listed: the window is skipped. */
  readonly testMailbox: boolean;
}

export async function stepPolicy(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
): Promise<StepPolicy> {
  const settings = createSettings({ runtime, cache: UNCACHED, logger, sections: SECTIONS });
  const window = await settings.forWorkspace(workspaceId).value(sendWindowSection);
  const testMode = await settings.forInstance().value(testModeSection);
  return {
    window,
    testMailbox: testMode.enabled && testMode.mailboxIds.includes(mailboxId),
  };
}
