import { DAYS_PER_WEEK, MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";

/**
 * The one place the app formats dates and numbers (CR-123, UI-15). One
 * locale, British English like the app's copy, so every pane of a screen
 * writes "5 Nov" the same way. Times are in the reader's own time zone.
 */
export const LOCALE = "en-GB";

const DAY = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
const DATE = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric" });
const TIME = new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit" });
const CLOCK = new Intl.DateTimeFormat(LOCALE, {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});
const MOMENT = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});
const MOMENT_YEAR = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const STAMP = new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeStyle: "short" });
const WEEKDAY = new Intl.DateTimeFormat(LOCALE, { weekday: "short" });
const AGE = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });
const COUNT = new Intl.NumberFormat(LOCALE);
const SHARE = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 1 });

type When = number | string | Date;

const dateOf = (at: When): Date => (at instanceof Date ? at : new Date(at));
/** Whether `date` falls in the reader's current year, so its year can be left out. */
const thisYear = (date: Date): boolean => date.getFullYear() === new Date().getFullYear();

/** "5 Nov", or "5 Nov 2025" outside the current year. */
export const formatDay = (at: When): string => {
  const date = dateOf(at);
  return (thisYear(date) ? DAY : DATE).format(date);
};
/** "5 Nov" in any year, for a label among days that follow one another. */
export const formatDayMonth = (at: When): string => DAY.format(dateOf(at));
/** "Thu". */
export const formatWeekday = (at: When): string => WEEKDAY.format(dateOf(at));
/** "5 Nov 2026". */
export const formatDate = (at: When): string => DATE.format(dateOf(at));
/** "09:42". */
export const formatTime = (at: When): string => TIME.format(dateOf(at));
/** "09:42:30". */
export const formatClock = (at: When): string => CLOCK.format(dateOf(at));
/** "5 Nov, 9:42", or "5 Nov 2025, 9:42" outside the current year. */
export const formatMoment = (at: When): string => {
  const date = dateOf(at);
  return (thisYear(date) ? MOMENT : MOMENT_YEAR).format(date);
};
/** "5 Nov 2026, 09:42". */
export const formatStamp = (at: When): string => STAMP.format(dateOf(at));
/** Midnight of the reader's day, as a count of days, so two days can be compared across a clock change. */
const dayNumber = (date: Date): number =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY;

/**
 * "5 minutes ago", "yesterday" or "in 2 hours" (CR-238); null once it is a
 * week or more away, when the date says more. From a day on it counts the
 * reader's own days, so "yesterday" is always the day before today.
 */
export function formatAge(at: When, now: number = Date.now()): string | null {
  const date = dateOf(at);
  const away = date.getTime() - now;
  const size = Math.abs(away);
  if (size < MS_PER_MINUTE) return AGE.format(0, "second");
  if (size < MS_PER_HOUR) return AGE.format(Math.trunc(away / MS_PER_MINUTE), "minute");
  if (size < MS_PER_DAY) return AGE.format(Math.trunc(away / MS_PER_HOUR), "hour");
  const days = dayNumber(date) - dayNumber(new Date(now));
  return Math.abs(days) < DAYS_PER_WEEK ? AGE.format(days, "day") : null;
}
/** "2 hours ago", or the date once it is a week or more away. */
export const formatAgeOrDate = (at: When, now?: number): string =>
  formatAge(at, now) ?? formatDate(at);
/** "5 Nov, 9:42 (2 hours ago)": the exact time and how long ago, or the time alone past a week. */
export function formatMomentAge(at: When, now?: number): string {
  const age = formatAge(at, now);
  return age === null ? formatMoment(at) : `${formatMoment(at)} (${age})`;
}
/** "12,000". */
export const formatCount = (value: number): string => COUNT.format(value);
/** `part` as a share of `whole`, "12.5%"; nothing to share is 0%. */
export const formatShare = (part: number, whole: number): string =>
  SHARE.format(whole === 0 ? 0 : part / whole);
