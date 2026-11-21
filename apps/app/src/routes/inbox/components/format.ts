/**
 * Times in the inbox, in the reader's own time zone: a list row shows the
 * time for today and the date otherwise; a message shows both.
 */
const LOCALE = "en-GB";

const TIME = new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
const DAY_IN_YEAR = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const MOMENT = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});
const CLOCK = new Intl.DateTimeFormat(LOCALE, {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

/** "9:42" today, "5 Nov" this year, "5 Nov 2025" before. */
export function rowTime(at: number, now: number = Date.now()): string {
  const when = new Date(at);
  const today = new Date(now);
  if (sameDay(when, today)) return TIME.format(when);
  return when.getFullYear() === today.getFullYear() ? DAY.format(when) : DAY_IN_YEAR.format(when);
}

/** "5 Nov, 09:42". */
export function messageTime(at: number): string {
  return MOMENT.format(new Date(at));
}

/** "09:42:30": when a held reply leaves. */
export function clockTime(at: number): string {
  return CLOCK.format(new Date(at));
}

/** The domain of an address: the company it most likely belongs to. */
export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}
