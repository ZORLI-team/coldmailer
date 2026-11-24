/**
 * Times in the inbox, from the app's one formatter (src/lib/format.ts): a
 * list row shows the time for today and the date otherwise; a message
 * shows both.
 */
import {
  formatClock,
  formatDate,
  formatDay,
  formatMoment,
  formatTime,
} from "../../../lib/format.ts";

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

/** "9:42" today, "5 Nov" this year, "5 Nov 2025" before. */
export function rowTime(at: number, now: number = Date.now()): string {
  const when = new Date(at);
  const today = new Date(now);
  if (sameDay(when, today)) return formatTime(when);
  return when.getFullYear() === today.getFullYear() ? formatDay(when) : formatDate(when);
}

/** "5 Nov, 09:42". */
export const messageTime = formatMoment;

/** "09:42:30": when a held reply leaves. */
export const clockTime = formatClock;

/** The domain of an address: the company it most likely belongs to. */
export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}
