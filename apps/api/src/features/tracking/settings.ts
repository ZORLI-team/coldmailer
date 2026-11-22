/**
 * The workspace `tracking` settings section (F-010 registry; D-011): the
 * workspace level of tracking's controls. `enabled` is the switch for the
 * whole workspace (off by default; in hosted mode it is also off unless the
 * workspace's plan turns on its `tracking` feature, F-050, AC-F050-3);
 * `opens` and `clicks` are what campaigns and
 * steps track unless they say otherwise; `untrackedLinks` are never
 * rewritten in any email; `retentionDays` is how long opens and clicks are
 * kept, at most the instance's TRACKING_RETENTION_DAYS.
 */
import {
  TRACKED_URL_MAX_CHARACTERS,
  TRACKING_RETENTION_DAYS,
  TRACKING_UNTRACKED_LINKS_MAX,
} from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { EventRuntime } from "../../events/runtime.ts";
import { PLAN_FEATURES, workerBilling } from "../../platform/billing/index.ts";
import {
  createSettings,
  defineSettingsSection,
  type SettingsCache,
} from "../../platform/settings/index.ts";

export const TRACKING_SETTINGS_SECTION = "tracking";

/** An untracked link: an http or https URL, or such a prefix ending in `*`. */
export const untrackedLinkSchema = z
  .string()
  .trim()
  .min(1)
  .max(TRACKED_URL_MAX_CHARACTERS)
  .regex(/^https?:\/\/[^\s<>"'`]+$/i, "an http or https URL, or a prefix of one ending in *");

export const untrackedLinksSchema = z.array(untrackedLinkSchema).max(TRACKING_UNTRACKED_LINKS_MAX);

export const trackingSection = defineSettingsSection({
  key: TRACKING_SETTINGS_SECTION,
  scope: "workspace",
  description:
    "Whether emails may track opens and clicks (off by default), what campaigns track unless they say otherwise, links never tracked, and how many days opens and clicks are kept.",
  schema: z.strictObject({
    enabled: z.boolean(),
    opens: z.boolean(),
    clicks: z.boolean(),
    untrackedLinks: untrackedLinksSchema,
    retentionDays: z.number().int().min(1),
  }),
  defaults: {
    enabled: false,
    opens: false,
    clicks: false,
    untrackedLinks: [],
    retentionDays: TRACKING_RETENTION_DAYS,
  },
  limits: { retentionDays: "atMost" },
});

export type TrackingSettings = z.output<typeof trackingSection.schema>;

/** Reads straight from D1 (no KV), so a changed value applies to the next email. */
const UNCACHED: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

/** The workspace's tracking settings; not `enabled` when its plan leaves tracking out. */
export async function trackingSettingsOf(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
): Promise<TrackingSettings> {
  const settings = createSettings({ runtime, cache: UNCACHED, logger });
  const value = await settings.forWorkspace(workspaceId).value(trackingSection);
  if (!value.enabled) return value;
  // When the plan cannot be read, nothing is tracked rather than nothing sent.
  const allowed = await workerBilling()
    .allows(workspaceId, PLAN_FEATURES.tracking)
    .catch((error: unknown) => {
      logger.warn("tracking plan unreadable", { code: toAppError(error).code });
      return false;
    });
  return allowed ? value : { ...value, enabled: false };
}
