/**
 * Scheduling adapters (CR-158, decision D-026): the user's own Cal.com or
 * Calendly tells us when a meeting is booked, moved or cancelled. Another
 * tool plugs in with one entry in `schedulingAdapters`.
 */
import { calcom } from "./calcom.ts";
import { calendly } from "./calendly.ts";
import type { SchedulingAdapter, SchedulingProviderId } from "./types.ts";

export {
  CALENDLY_API,
  calendlyAccount,
  subscribeCalendly,
  unsubscribeCalendly,
  type CalendlyAccount,
  type CalendlyFetch,
} from "./calendly-api.ts";
export { SCHEDULING_ERRORS } from "./errors.ts";
export {
  SCHEDULING_PROVIDERS,
  type BookingNotice,
  type Delivery,
  type DeliveryCheck,
  type SchedulingAdapter,
  type SchedulingProviderId,
} from "./types.ts";

export const schedulingAdapters: Readonly<Record<SchedulingProviderId, SchedulingAdapter>> =
  Object.freeze({ calcom, calendly });
