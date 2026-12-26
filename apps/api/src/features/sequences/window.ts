/**
 * The send window (AC-F032-1): a step leaves only between the window's start
 * and end, on its days, in the prospect's time zone (SEND_WINDOW_START,
 * SEND_WINDOW_END, SEND_WINDOW_DAYS, or the workspace's `send_window`
 * settings). Pure functions over epoch milliseconds; time zones are IANA
 * names, read with the runtime's Intl data.
 */
import { MINUTES_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";

const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
/** A week holds every day once, and one more for a window that closed today. */
const DAYS_SEARCHED = DAY_NAMES.length + 1;

export interface SendWindow {
  /** Days the window is open, as `mon` to `sun`. */
  readonly days: readonly string[];
  /** "HH:MM", local time. */
  readonly start: string;
  readonly end: string;
}

interface LocalTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Whether `timeZone` is an IANA time zone this runtime knows. */
export function isTimeZone(timeZone: string): boolean {
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

function localTimeOf(time: number, timeZone: string): LocalTime {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(time))
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  return {
    year: parts["year"] ?? 0,
    month: parts["month"] ?? 1,
    day: parts["day"] ?? 1,
    hour: parts["hour"] ?? 0,
    minute: parts["minute"] ?? 0,
    second: parts["second"] ?? 0,
  };
}

/** How far the zone's wall clock is ahead of UTC at `time`, in ms. */
function offsetAt(time: number, timeZone: string): number {
  const local = localTimeOf(time, timeZone);
  const wall = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
  return wall - (time - (time % 1000));
}

function minutesOf(time: string): number {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * MINUTES_PER_HOUR + Number(minutes);
}

/** The epoch time of a local date's wall-clock minute in the zone. */
function zonedTime(year: number, month: number, day: number, minutes: number, timeZone: string) {
  const guess = Date.UTC(year, month - 1, day) + minutes * MS_PER_MINUTE;
  const first = guess - offsetAt(guess, timeZone);
  const second = guess - offsetAt(first, timeZone);
  return second;
}

/** When a local date (`YYYY-MM-DD`) begins in the zone: its midnight there, not in UTC. */
export function startOfLocalDay(day: string, timeZone: string): number {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return zonedTime(year, month, date, 0, timeZone);
}

/**
 * The earliest time at or after `from` inside the window in `timeZone`, or
 * null when the window never opens (no days, or an end not after its start).
 */
export function nextWindowOpening(
  from: number,
  timeZone: string,
  window: SendWindow,
): number | null {
  const opens = minutesOf(window.start);
  const closes = minutesOf(window.end);
  if (closes <= opens) return null;
  const today = localTimeOf(from, timeZone);
  for (let offset = 0; offset < DAYS_SEARCHED; offset += 1) {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    const name = DAY_NAMES[date.getUTCDay()] ?? "sun";
    if (!window.days.includes(name)) continue;
    const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
    const start = zonedTime(year, month, day, opens, timeZone);
    const end = zonedTime(year, month, day, closes, timeZone);
    if (from < end) return Math.max(from, start);
  }
  return null;
}
