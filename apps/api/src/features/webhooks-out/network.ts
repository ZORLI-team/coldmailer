/**
 * The `fetch` deliveries are posted with, and the feature's clock. The
 * Workers tests put a fake receiver and a fake clock in their place, so no
 * test reaches a real host.
 */
import type { Fetcher } from "../domains/dns/doh.ts";
import { replaceable, replaceableClock } from "../../platform/replaceable.ts";

const current = replaceable<Fetcher>((input, init) => fetch(input, init));
const clock = replaceableClock();

export const webhookFetch: Fetcher = (input, init) => current.get()(input, init);
export const webhookNow = (): number => clock.now();

/** Replaces the deliveries' `fetch`; answers the previous one. Tests only. */
export const setWebhookFetch = current.replace;

/** Replaces the webhooks' and API keys' clock; answers the previous one. Tests only. */
export const setWebhookClock = clock.replace;
