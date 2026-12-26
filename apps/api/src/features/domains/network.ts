/**
 * The `fetch` the domain checks (DNS-over-HTTPS) and Cloudflare DNS writes
 * go out through: this Worker's own. The Workers tests put a fake resolver
 * and a fake Cloudflare API in its place, so no test reaches a real host.
 */
import type { Fetcher } from "./dns/doh.ts";
import { replaceable } from "../../platform/replaceable.ts";

const current = replaceable<Fetcher>((input, init) => fetch(input, init));

export const domainsFetch: Fetcher = (input, init) => current.get()(input, init);

/** Replaces the domains' `fetch`; answers the previous one. Tests only. */
export const setDomainsFetch = current.replace;
