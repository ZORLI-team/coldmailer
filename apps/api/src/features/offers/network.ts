/**
 * The `fetch` a product page is looked at through before a task about it is
 * made: this Worker's
 * own. The Workers tests put a fake site in its place, so no test reaches a
 * real host.
 */
import { replaceable } from "../../platform/replaceable.ts";

export type PageFetch = (input: string, init: RequestInit) => Promise<Response>;

const current = replaceable<PageFetch>((input, init) => fetch(input, init));

export const offerPageFetch: PageFetch = (input, init) => current.get()(input, init);

/** Replaces that `fetch`; answers the previous one. Tests only. */
export const setOfferPageFetch = current.replace;
