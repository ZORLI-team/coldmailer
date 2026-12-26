/** Times in the inbox, from the app's one formatter (src/lib/format.ts). */
import { formatClock, formatMoment } from "../../../lib/format.ts";

/** "5 Nov, 09:42". */
export const messageTime = formatMoment;

/** "09:42:30": when a held reply leaves. */
export const clockTime = formatClock;

/** The domain of an address: the company it most likely belongs to. */
export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}
