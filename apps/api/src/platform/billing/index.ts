/**
 * Hosted mode (F-050): whether the instance bills (`billing` instance
 * section; self-host turns it off, AC-F050-4), BuildBase credits held and
 * settled around research, drafting and the persona agent (AC-F050-1; their
 * Workers AI tokens and Browser Run time, CR-051, CR-069, CR-072), plan
 * features for autopilot, MCP write tools and tracking (AC-F050-3), and
 * mailboxes and tracking domains counted against the plan's limits
 * (AC-F050-2). Call `workerBilling()` for each unit of work.
 *
 * Suppression scope (CR-048, T-064 step 4): the suppression list stays
 * instance-wide in hosted mode too, as in self-host: an address that
 * unsubscribed from one customer of the instance is not emailed by any
 * other from its mailboxes (CR-093 asks the owner to confirm).
 */
export { createBilling, forgetPlans, type Billing, type Charge, type Work } from "./billing.ts";
export { BILLING_ERRORS } from "./errors.ts";
export {
  creditsOf,
  creditsRefusedRunner,
  HOSTED_MODEL_PROVIDER,
  meteredBrowser,
  meteredRunner,
  newMeter,
  type Meter,
} from "./meter.ts";
export {
  BILLING_MODES,
  BILLING_SECTION_KEY,
  billingSection,
  PLAN_FEATURES,
  PLAN_LIMITS,
  type BillingMode,
  type PlanFeature,
  type PlanLimit,
} from "./mode.ts";
export { setBillingOverrides, workerBilling, type BillingOverrides } from "./worker.ts";
