/**
 * Deliverability (CR-169): the refusals, soft bounces and spam reports that
 * come back about the workspace's email, what they set off, and how each
 * sending domain is doing.
 */
export { deliveryByDomain, noDelivery, type DomainDelivery } from "./by-domain.ts";
export { complaintHandler, DELIVERABILITY_HANDLERS, problemRecorder } from "./handlers.ts";
export { isFinalRefusal, isRefusal, problemOf, SENDER_LIMIT_STATUS } from "./problem.ts";
export { isKept, otherSoftBounces, problemKeyOf } from "./store.ts";
