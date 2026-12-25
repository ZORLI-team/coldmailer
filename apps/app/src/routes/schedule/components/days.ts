/**
 * The days the schedule shows and what falls on each (CR-206), in the
 * reader's own time zone. Two weeks at a time, starting a little before
 * today, so what just left stands beside what comes next.
 */
import { SCHEDULE_DAYS_BEFORE, SCHEDULE_DAYS_SHOWN } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";
import type { TimelineDay, TimelineState } from "@ce/ui/views";
import { formatDayMonth, formatWeekday } from "../../../lib/format.ts";
import type { ScheduledEmail, ScheduledPerson } from "../queries.ts";

const WEEK = 7;
const WEEKEND: readonly number[] = [0, 6];

/** Midnight of the day `days` after the one `at` falls on. */
function midnight(at: number, days = 0): number {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

export interface ShownDay extends TimelineDay {
  readonly start: number;
}

export function daysShown(week: number, now: number): ShownDay[] {
  const today = midnight(now);
  return Array.from({ length: SCHEDULE_DAYS_SHOWN }, (_, index) => {
    const start = midnight(now, index - SCHEDULE_DAYS_BEFORE + week * WEEK);
    return {
      key: String(start),
      start,
      weekday: formatWeekday(start),
      label: formatDayMonth(start),
      today: start === today,
      weekend: WEEKEND.includes(new Date(start).getDay()),
    };
  });
}

/** Which day a moment falls on, counted from `first`; a day with a clock change is still one day. */
export function dayOf(at: number, first: number): number {
  return Math.round((midnight(at) - first) / MS_PER_DAY);
}

export const STATE: Readonly<Record<ScheduledEmail["state"], TimelineState>> = {
  sent: "done",
  due: "next",
  planned: "later",
  held: "held",
};

export interface PlacedEmail extends ScheduledEmail {
  /** Counted from the first day shown. */
  readonly day: number;
}

/** A person's emails on their days; one that is held stands on today. */
export function placed(person: ScheduledPerson, first: number, now: number): PlacedEmail[] {
  return person.emails.map((email) => ({ ...email, day: dayOf(email.at ?? now, first) }));
}

/** The people with something on the days shown, or a line that crosses them. */
export function inView(emails: readonly PlacedEmail[]): boolean {
  const days = emails.map((email) => email.day);
  return Math.min(...days) < SCHEDULE_DAYS_SHOWN && Math.max(...days) >= 0;
}

export interface DayLoad {
  readonly first: number;
  readonly followUps: number;
}

/** How many emails are still to go on each day shown. */
export function loadOf(people: readonly (readonly PlacedEmail[])[]): DayLoad[] {
  const toGo = people.flat().filter((email) => email.state !== "sent");
  return Array.from({ length: SCHEDULE_DAYS_SHOWN }, (_, day) => {
    const onDay = toGo.filter((email) => email.day === day);
    const first = onDay.filter((email) => email.step === 1).length;
    return { first, followUps: onDay.length - first };
  });
}
