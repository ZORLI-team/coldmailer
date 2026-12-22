/**
 * Working hours for approval reminders (AC-F030-4): APPROVAL_REMINDER_WORKING_HOURS
 * count only time inside the working day, which is the workspace's send
 * window (its `send_window` settings section, CR-156; by default
 * SEND_WINDOW_DAYS, SEND_WINDOW_START to SEND_WINDOW_END). Members have no
 * stored time zone yet, so the day is read in UTC (CR-056).
 */
import { SEND_WINDOW_DAYS, SEND_WINDOW_END, SEND_WINDOW_START } from "@ce/core/constants";

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const MINUTES_PER_HOUR = 60;
const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
/** A week holds every kind of day, so a search past it finds no working day at all. */
const DAYS_PER_WEEK = DAY_NAMES.length;

export interface WorkingDay {
  readonly days: readonly string[];
  /** "HH:MM", the day's start and end. */
  readonly start: string;
  readonly end: string;
}

export const WORKING_DAY: WorkingDay = Object.freeze({
  days: SEND_WINDOW_DAYS,
  start: SEND_WINDOW_START,
  end: SEND_WINDOW_END,
});

function minutesOf(time: string): number {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * MINUTES_PER_HOUR + Number(minutes);
}

/** The time `hours` working hours after `from`. */
export function addWorkingHours(
  from: number,
  hours: number,
  day: WorkingDay = WORKING_DAY,
): number {
  let remaining = hours * MS_PER_HOUR;
  const opens = minutesOf(day.start) * MS_PER_MINUTE;
  const closes = minutesOf(day.end) * MS_PER_MINUTE;
  if (closes <= opens || !DAY_NAMES.some((name) => day.days.includes(name)))
    return from + remaining;
  let at = from;
  let idle = 0;
  while (idle <= DAYS_PER_WEEK) {
    const midnight = Math.floor(at / MS_PER_DAY) * MS_PER_DAY;
    const name = DAY_NAMES[new Date(midnight).getUTCDay()] ?? "sun";
    if (day.days.includes(name)) {
      const start = Math.max(at, midnight + opens);
      const end = midnight + closes;
      if (start < end) {
        if (remaining <= end - start) return start + remaining;
        remaining -= end - start;
        idle = 0;
      }
    } else idle += 1;
    at = midnight + MS_PER_DAY;
  }
  return at + remaining;
}
