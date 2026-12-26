/**
 * The `fetch` contact finding reaches outside through: DNS-over-HTTPS for
 * the MX check. It is this Worker's own; the Workers tests put a fake
 * resolver in its place, so no test reaches a real host.
 */
import { replaceable } from "../../platform/replaceable.ts";

const current = replaceable<typeof fetch>((input, init) => fetch(input, init));

export const contactsFetch: typeof fetch = (input, init) => current.get()(input, init);

/** Replaces the contacts `fetch`; answers the previous one. Tests only. */
export const setContactsFetch = current.replace;
