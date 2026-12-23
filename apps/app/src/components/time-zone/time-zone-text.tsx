/** A stored time zone in words, "London, United Kingdom", with the time there now (CR-174). */
import { timeIn, timeZoneName } from "../../lib/time-zones.ts";
import { tzw } from "./messages.ts";

export function TimeZoneText({ zone, className }: { zone: string; className?: string }) {
  const time = timeIn(zone, new Date());
  return (
    <>
      {timeZoneName(zone)}
      {time === null ? null : <span className={className}>{tzw("timeZone.now", { time })}</span>}
    </>
  );
}
