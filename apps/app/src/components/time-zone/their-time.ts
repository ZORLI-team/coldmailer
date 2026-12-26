/**
 * When something happens for the reader and for the person it goes to
 * (CR-238): emails leave in the recipient's working hours, so "20:30" alone
 * looks wrong to someone five hours ahead. Theirs is said only when their
 * clock differs, with the day when that differs too.
 */
import { formatMoment } from "../../lib/format.ts";
import { clockIn, ownTimeZone } from "../../lib/time-zones.ts";
import { tzw } from "./messages.ts";

/** "27 Dec, 15:30 (10:00 for them)". */
export function momentForBoth(at: number, zone: string | null): string {
  const time = formatMoment(at);
  const mine = clockIn(ownTimeZone(), at);
  const theirs = zone === null ? null : clockIn(zone, at);
  if (theirs === null || mine === null) return time;
  if (theirs.day !== mine.day)
    return tzw("timeZone.both", { time, theirs: `${theirs.day}, ${theirs.time}` });
  return theirs.time === mine.time ? time : tzw("timeZone.both", { time, theirs: theirs.time });
}
