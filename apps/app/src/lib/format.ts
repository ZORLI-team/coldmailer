/**
 * The one place the app formats dates and numbers (CR-123, UI-15). One
 * locale, British English like the app's copy, so every pane of a screen
 * writes "5 Nov" the same way. Times are in the reader's own time zone,
 * except the UTC dates a provider gives (formatDateUtc).
 */
export const LOCALE = "en-GB";

const DAY = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
const DATE = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric" });
const DATE_UTC = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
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
/** "5 Nov 2026". */
export const formatDate = (at: When): string => DATE.format(dateOf(at));
/** "5 Nov 2026" for a date given in UTC, such as a secret's expiry. */
export const formatDateUtc = (at: When): string => DATE_UTC.format(dateOf(at));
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
/** "12,000". */
export const formatCount = (value: number): string => COUNT.format(value);
/** `part` as a share of `whole`, "12.5%"; nothing to share is 0%. */
export const formatShare = (part: number, whole: number): string =>
  SHARE.format(whole === 0 ? 0 : part / whole);
