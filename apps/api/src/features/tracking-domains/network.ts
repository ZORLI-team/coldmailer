/**
 * The `fetch` Cloudflare's API is called through: this Worker's own. The
 * Workers tests put a fake Cloudflare API in its place, so no test reaches
 * a real host.
 */
import type { Fetcher } from "../domains/dns/doh.ts";
import { replaceable } from "../../platform/replaceable.ts";

const current = replaceable<Fetcher>((input, init) => fetch(input, init));

export const trackingFetch: Fetcher = (input, init) => current.get()(input, init);

/** Replaces the tracking domains' `fetch`; answers the previous one. Tests only. */
export const setTrackingFetch = current.replace;
