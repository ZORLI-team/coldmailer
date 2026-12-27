/** "2 hours ago", or the date from a week on (CR-238), with the exact time and its zone on hover. */
import { formatStamp } from "../../lib/format.ts";
import { useAges } from "../../lib/ages.ts";
import { offsetOf, ownTimeZone } from "../../lib/time-zones.ts";
import { tzw } from "./messages.ts";

export function Age({ at }: { at: number }) {
  const exact = new Date(at);
  return (
    <time
      dateTime={exact.toISOString()}
      title={tzw("timeZone.exact", {
        time: formatStamp(at),
        offset: offsetOf(ownTimeZone(), exact),
      })}
    >
      {useAges().age(at)}
    </time>
  );
}
