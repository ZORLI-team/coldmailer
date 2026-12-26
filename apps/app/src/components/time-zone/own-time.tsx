/** Whose clock a screen's times and days follow (CR-238), said where it could be taken for another. */
import { MS_PER_DAY } from "@ce/core/time";
import { formatTime } from "../../lib/format.ts";
import { useNow } from "../../lib/now.ts";
import { offsetOf, ownTimeZone, timeIn, timeZoneName } from "../../lib/time-zones.ts";
import { tzw } from "./messages.ts";

function own(now: number) {
  const zone = ownTimeZone();
  return { zone: timeZoneName(zone), offset: offsetOf(zone, new Date(now)) };
}

/** "Times are in your time zone: Kolkata, India (GMT+5:30)." */
export function OwnTimeNote() {
  return <>{tzw("timeZone.own", own(useNow()))}</>;
}

/** The time now and the zone the app shows times in, for the person's own menu. */
export function OwnTime() {
  const now = useNow();
  return <>{tzw("timeZone.ownNow", { time: formatTime(now), ...own(now) })}</>;
}

/** "09:42, London, United Kingdom": the clock of whoever reads the answer. */
export function TheirTime({ zone }: { zone: string }) {
  const time = timeIn(zone, new Date(useNow()));
  const place = timeZoneName(zone);
  return <>{time === null ? place : tzw("timeZone.their", { time, zone: place })}</>;
}

/** When a counted day starts for the reader: daily limits and results count days in UTC. */
export function CountedDayNote() {
  const start = Math.floor(useNow() / MS_PER_DAY) * MS_PER_DAY;
  if (new Date(start).getHours() === 0 && new Date(start).getMinutes() === 0) return null;
  return <p className="ui-small">{tzw("timeZone.day", { time: formatTime(start) })}</p>;
}
