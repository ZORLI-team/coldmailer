/**
 * Whether this instance bills (AC-F050-4): the instance settings section
 * `billing`, set by an instance admin with `PUT /v1/settings/billing/instance`
 * (D-024: a setting entered in the app, not a variable). `self_host`, the
 * default, turns billing off: no credits are held, every plan feature is on
 * and the instance's own limits (MAILBOXES_MAX, TRACKING_DOMAINS_MAX) apply.
 * `hosted` reserves and settles BuildBase credits around Browser Run, gates
 * features by the workspace's plan and counts mailboxes and tracking domains
 * against its limits. No code changes either way.
 */
import { z } from "zod";
import { defineSettingsSection } from "../settings/index.ts";

export const BILLING_SECTION_KEY = "billing";
export const BILLING_MODES = ["self_host", "hosted"] as const;
export type BillingMode = (typeof BILLING_MODES)[number];

export const billingSection = defineSettingsSection({
  key: BILLING_SECTION_KEY,
  scope: "instance",
  description:
    "Whether this instance bills its workspaces: self_host (the default) turns billing off; hosted holds BuildBase credits for reading company sites and gates features and counts by each workspace's plan.",
  schema: z.strictObject({ mode: z.enum(BILLING_MODES) }),
  defaults: { mode: "self_host" },
});

/** What plans turn on or off (BuildBase feature slugs, AC-F050-3). */
export const PLAN_FEATURES = Object.freeze({
  autopilot: "autopilot",
  mcpWrites: "mcp_writes",
  tracking: "tracking",
} as const);
export type PlanFeature = (typeof PLAN_FEATURES)[keyof typeof PLAN_FEATURES];

/** What plans count (BuildBase limit slugs, AC-F050-2). */
export const PLAN_LIMITS = Object.freeze({
  mailboxes: "mailboxes",
  trackingDomains: "tracking_domains",
} as const);
export type PlanLimit = (typeof PLAN_LIMITS)[keyof typeof PLAN_LIMITS];
